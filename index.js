// validate message headers and some fields
import { parseHeader } from '@haraka/email-address'
import * as tlds from '@haraka/tld'
import * as utils from '@haraka/utils'

/**
 * @typedef {object} PhishTarget
 * @property {string} brand
 * @property {string[]} domains organizational domains the brand sends from
 * @property {RegExp} pattern
 */

const RFC5322_SINGULAR = [
  'Date',
  'From',
  'Sender',
  'Reply-To',
  'To',
  'Cc',
  'Bcc',
  'Message-Id',
  'In-Reply-To',
  'References',
  'Subject',
]

const CHECKS = [
  'duplicate_singular',
  'missing_required',
  'invalid_return_path',
  'invalid_date',
  'user_agent',
  'direct_to_mx',
  'from_match',
  'delivered_to',
  'mailing_list',
  'from_phish',
  'broken_mime',
]

const MLMS = {
  'Mailing-List': [
    { mlm: 'ezmlm', match: /ezmlm/i },
    { mlm: 'yahoogroups', match: /yahoogroups/i },
    { mlm: 'googlegroups', match: /googlegroups/i },
  ],
  Sender: [{ mlm: 'majordomo', start: 'owner-' }],
  'X-Mailman-Version': [{ mlm: 'mailman' }],
  'X-Majordomo-Version': [{ mlm: 'majordomo' }],
  'X-Google-Loop': [{ mlm: 'googlegroups' }],
}

function domain_suffix_match(host, domain) {
  if (!host || !domain) return false
  const h = String(host).toLowerCase()
  const d = String(domain).toLowerCase()
  return h === d || h.endsWith(`.${d}`)
}

function header_list(setting, fallback) {
  if (setting === undefined) return fallback
  return String(setting)
    .split(',')
    .map((name) => name.trim())
    .filter(Boolean)
}

function as_list(value) {
  if (value === undefined || value === null) return []
  return Array.isArray(value) ? value : [value]
}

// Unquoted commas in display names violate RFC 5322 but are common in
// legitimate mail, e.g. "Doe, John <j@example.com>". Leniency is only a
// fallback: it merges a valid list such as "a@evil.example, PayPal
// <x@paypal.com>" into one paypal.com mailbox, and a phrase containing
// '@' means it swallowed an address that strict parsing would have kept.
function parse_from(hdr) {
  try {
    return parseHeader(hdr)
  } catch (err) {
    const addrs = parseHeader(hdr, { allowCommaInDisplayName: true })
    if (addrs.some((a) => a.phrase?.includes('@'))) throw err
    return addrs
  }
}

// RFC 2047 §6.2: parse a header before decoding its encoded-words, which may
// hold specials such as ':' that aren't legal unquoted.
// RFC 5322 doesn't allow a group in From, and a Group has no address
function first_mailbox(raw_hdr) {
  const addr = parse_from(raw_hdr)[0]
  return addr?.address ? addr : undefined
}

// Until the TLD lists load, every organizational domain is null. Haraka
// catches a throw from a hook only while the hook runs synchronously, so a
// throw after the await must be caught here or it stops the process.
async function after_tlds_load(plugin, next, connection, name, check) {
  if (!connection.transaction) return next()
  try {
    await tlds.ready
  } catch (err) {
    connection.transaction?.results.add(plugin, { err: `TLD lists failed to load: ${err.message}` })
    return next()
  }
  if (!connection.transaction) return next()

  try {
    check.call(plugin, next, connection)
  } catch (err) {
    connection.transaction?.results.add(plugin, { err: `${name}: ${err.message}` })
    next()
  }
}

export function register() {
  this.load_headers_ini()

  for (const check of CHECKS) {
    if (this.cfg.check[check]) this.register_hook('data_post', check)
  }

  if (this.cfg.check.broken_mime && this.cfg.reject.broken_mime) {
    this.register_hook('data', 'parse_body')
  }
}

// MIME defects are found while the body is parsed
export function parse_body(next, connection) {
  if (connection.transaction) connection.transaction.parse_body = true
  next()
}

export function load_headers_ini() {
  this.cfg = this.config.get(
    'headers.ini',
    {
      booleans: [
        '+check.duplicate_singular',
        '+check.missing_required',
        '+check.invalid_return_path',
        '+check.invalid_date',
        '+check.user_agent',
        '+check.direct_to_mx',
        '+check.from_match',
        '+check.delivered_to',
        '+check.mailing_list',
        '+check.from_phish',
        '+check.broken_mime',

        '+reject.duplicate_singular',
        '-reject.missing_required',
        '+reject.invalid_return_path',
        '+reject.unparseable_date',
        '-reject.invalid_date',
        '+reject.delivered_to',
        '-reject.from_phish',
        '+reject.broken_mime',
      ],
    },
    () => {
      this.load_headers_ini()
    },
  )

  /** @type {PhishTarget[]} */
  this.phish_targets = []

  if (this.cfg.phish_domains !== undefined) {
    this.logerror('deprecated setting, update headers.ini per the README')

    for (const domain in this.cfg.phish_domains) {
      this.phish_targets.push({
        brand: domain.split('.').slice(0, -1).join('.'),
        domains: [domain.toLowerCase()],
        pattern: new RegExp(utils.regexp_escape(normalize_lookalikes(domain)), 'i'),
      })
    }
  }

  if (this.cfg.phish_targets) {
    for (const [brand, domains] of Object.entries(this.cfg.phish_targets)) {
      // From is normalized before matching, so the brand must be too. Word
      // boundaries, so "chase" doesn't match "purchase".
      const escaped_name = utils.regexp_escape(normalize_lookalikes(brand))
      this.phish_targets.push({
        brand: brand.toLowerCase(),
        // a brand may send from several domains: citibank=citibank.com,citi.com
        domains: String(domains)
          .toLowerCase()
          .split(/[\s,]+/)
          .filter(Boolean),
        pattern: new RegExp(`\\b${escaped_name}\\b`, 'i'),
      })
    }
  }
}

export function duplicate_singular(next, connection) {
  const txn = connection.transaction
  if (!txn) return next()

  // RFC 5322 Section 3.6, Headers that MUST be unique if present
  const failures = []
  for (const name of header_list(this.cfg.main.singular, RFC5322_SINGULAR)) {
    if (txn.header.get_all(name).length <= 1) continue

    txn.results.add(this, { fail: `duplicate:${name}` })
    failures.push(name)
  }

  if (failures.length) {
    if (this.cfg.reject.duplicate_singular) {
      return next(DENY, `Only one ${failures[0]} header allowed. See RFC 5322, Section 3.6`)
    }
    return next()
  }

  txn.results.add(this, { pass: 'duplicate' })
  next()
}

export function missing_required(next, connection) {
  const txn = connection.transaction
  if (!txn) return next()

  // RFC 5322 Section 3.6, Headers that MUST be present
  const failures = []
  for (const name of header_list(this.cfg.main.required, ['Date', 'From'])) {
    if (txn.header.get_all(name).length) continue

    txn.results.add(this, { fail: `missing:${name}` })
    failures.push(name)
  }

  if (failures.length) {
    if (this.cfg.reject.missing_required) {
      return next(DENY, `Required header '${failures[0]}' missing`)
    }
    return next()
  }

  txn.results.add(this, { pass: 'missing' })
  next()
}

export function invalid_return_path(next, connection) {
  const txn = connection.transaction
  if (!txn) return next()

  // RFC 5321#section-4.4 Trace Information
  //   A message-originating SMTP system SHOULD NOT send a message that
  //   already contains a Return-path header field.
  if (txn.header.get('Return-Path')) {
    if (connection.relaying) {
      txn.results.add(this, { fail: 'Return-Path', emit: true })
      if (this.cfg.reject.invalid_return_path) {
        return next(DENY, 'outgoing mail must not have a Return-Path header (RFC 5321)')
      }
      return next()
    }

    // RFC 5321 allows an inbound Return-Path in rare cases, but stripping it
    // is almost always right.
    txn.remove_header('Return-Path')
  }

  txn.results.add(this, { pass: 'Return-Path' })
  next()
}

export function invalid_date(next, connection) {
  const txn = connection.transaction
  if (!txn) return next()

  const raw_date = txn.header.get_all('Date')[0]
  if (raw_date === undefined) return next()

  connection.logdebug(this, `message date: ${utils.sanitize(raw_date, { replacement: '?' })}`)
  const msg_date = Date.parse(raw_date)

  if (Number.isNaN(msg_date)) {
    txn.results.add(this, { fail: 'invalid_date(unparseable)' })
    if (this.cfg.reject.unparseable_date) {
      return next(DENY, 'The Date header could not be parsed')
    }
    return next()
  }

  const day_ms = 24 * 60 * 60 * 1000
  const date_future_days = this.cfg.main.date_future_days ?? 2
  if (date_future_days > 0 && msg_date > Date.now() + date_future_days * day_ms) {
    txn.results.add(this, { fail: 'invalid_date(future)' })
    if (this.cfg.reject.invalid_date) {
      return next(DENY, 'The Date header is too far in the future')
    }
    return next()
  }

  const date_past_days = this.cfg.main.date_past_days ?? 15
  const too_old = Date.now() - date_past_days * day_ms
  if (date_past_days > 0 && msg_date < too_old) {
    connection.loginfo(this, `date is older than: ${new Date(too_old)}`)
    txn.results.add(this, { fail: 'invalid_date(past)' })
    if (this.cfg.reject.invalid_date) {
      return next(DENY, 'The Date header is too old')
    }
    return next()
  }

  txn.results.add(this, { pass: 'invalid_date' })
  next()
}

export function user_agent(next, connection) {
  const txn = connection.transaction
  if (!txn) return next()

  // User-Agent: Thunderbird, Squirrelmail, Roundcube, Mutt, MacOutlook,
  //             Kmail, IMP
  // X-Mailer: Apple Mail, swaks, Outlook (12-14), Yahoo Webmail,
  //           Cold Fusion, Zimbra, Evolution
  // X-Yahoo-Newman-Property: Yahoo
  // X-MS-Has-Attach: Outlook 15
  const headers = ['user-agent', 'x-mailer', 'x-mua', 'x-yahoo-newman-property', 'x-ms-has-attach']

  let found_ua = false
  for (const name of headers) {
    const header = txn.header.get(name).trim()
    if (!header) continue
    found_ua = true
    txn.results.add(this, { pass: `UA(${header.substring(0, 12)})` })
  }
  if (found_ua) return next()

  txn.results.add(this, { fail: 'UA' })
  next()
}

export function direct_to_mx(next, connection) {
  const txn = connection.transaction
  if (!txn) return next()

  // Legit messages normally have at least 2 hops (Received headers)
  //     MUA -> sending MTA -> Receiving MTA (Haraka?)
  if (connection.notes.auth_user) {
    // authenticated, so we're likely the first MTA
    txn.results.add(this, { skip: 'direct-to-mx(auth)' })
    return next()
  }

  const c = txn.header.get_all('received').length
  if (c === 0) {
    txn.results.add(this, { fail: 'direct-to-mx(none)' })
    return next()
  }

  if (c < 2) {
    txn.results.add(this, { fail: `direct-to-mx(too few Received(${c}))` })
    return next()
  }

  txn.results.add(this, { pass: `direct-to-mx(${c})` })
  next()
}

// A header From that doesn't match the envelope FROM is common in ham (~10%)
// but much more likely in spam, so it's useful for heuristics.
export function from_match(next, connection) {
  return after_tlds_load(this, next, connection, 'from_match', match_from)
}

function match_from(next, connection) {
  const txn = connection.transaction

  const env_addr = txn.mail_from
  if (!env_addr || env_addr.isNull()) {
    txn.results.add(this, { fail: 'from_match(null)' })
    return next()
  }

  const hdr_from = txn.header.get('From')
  if (!hdr_from) {
    txn.results.add(this, { fail: 'from_match(missing)' })
    return next()
  }

  let hdr_addr
  try {
    hdr_addr = first_mailbox(hdr_from)
  } catch (e) {
    connection.logwarn(
      this,
      `parsing "${utils.sanitize(hdr_from.trim(), { replacement: '?' })}" with @haraka/email-address returned error: ${e.message}`,
    )
    txn.results.add(this, { fail: 'from_match(rfc_violation)' })
    return next()
  }

  if (!hdr_addr) {
    connection.loginfo(this, `address at fault is: ${utils.sanitize(hdr_from, { replacement: '?' })}`)
    txn.results.add(this, { fail: 'from_match(unparsable)' })
    return next()
  }

  if (env_addr.address.toLowerCase() === hdr_addr.address.toLowerCase()) {
    txn.results.add(this, { pass: 'from_match' })
    return next()
  }

  const env_dom = tlds.get_organizational_domain(env_addr.host)
  const msg_dom = tlds.get_organizational_domain(hdr_addr.host)
  if (env_dom && msg_dom && env_dom.toLowerCase() === msg_dom.toLowerCase()) {
    const extra = ['domain']
    const fcrdns = as_list(connection.results.get('fcrdns')?.fcrdns)
    if (fcrdns.some((host) => domain_suffix_match(host, msg_dom))) extra.push('fcrdns')

    if (domain_suffix_match(connection.results.get('helo.checks')?.helo_host, msg_dom)) extra.push('helo')

    txn.results.add(this, { pass: `from_match(${extra.join(',')})` })
    return next()
  }

  txn.results.add(this, { emit: true, fail: `from_match(${env_dom} / ${msg_dom})` })
  next()
}

export function delivered_to(next, connection) {
  const txn = connection.transaction
  if (!txn) return next()

  const del_to = new Set(txn.header.get_all('Delivered-To').map((v) => v.trim().toLowerCase()))
  if (del_to.size === 0) return next()

  for (const rcpt of txn.rcpt_to) {
    if (!del_to.has(rcpt.address.toLowerCase())) continue
    txn.results.add(this, { emit: true, fail: 'delivered_to' })
    if (this.cfg.reject.delivered_to) return next(DENY, 'Invalid Delivered-To header content')
  }

  next()
}

export function mailing_list(next, connection) {
  const txn = connection.transaction
  if (!txn) return next()

  let found_mlm = false

  for (const [name, mlms] of Object.entries(MLMS)) {
    const header = txn.header.get(name)
    if (!header) continue

    for (const { mlm, match, start } of mlms) {
      if (start && !header.startsWith(start)) {
        connection.logdebug(this, `mlm start miss: ${name}: ${utils.sanitize(header, { replacement: '?' })}`)
        continue
      }
      if (match && !match.test(header)) {
        connection.logdebug(this, `mlm match miss: ${name}: ${utils.sanitize(header, { replacement: '?' })}`)
        continue
      }
      txn.results.add(this, { pass: `MLM(${mlm})` })
      found_mlm = true
    }
  }
  if (found_mlm) return next()

  txn.results.add(this, { msg: 'not MLM' })
  next()
}

export function from_phish(next, connection) {
  return after_tlds_load(this, next, connection, 'from_phish', check_phish)
}

function check_phish(next, connection) {
  const txn = connection.transaction
  const hdr_from = txn.header.get_decoded('from')
  if (!hdr_from) {
    txn.results.add(this, { skip: 'from_phish(missing)' })
    return next()
  }

  let hdr_from_addr
  try {
    hdr_from_addr = first_mailbox(txn.header.get('from'))
  } catch {
    // the brand patterns don't need the address, so an unparseable From must still be checked
  }
  const hdr_from_domain = hdr_from_addr
    ? tlds.get_organizational_domain(hdr_from_addr.address.split('@').at(-1))
    : 'unparseable'

  const normalized = this.normalize_lookalikes(hdr_from)
  for (const pt of this.phish_targets) {
    if (!pt.pattern.test(normalized)) continue
    if (pt.domains.includes(hdr_from_domain)) continue
    if (pt.domains.some((domain) => this.has_auth_match(domain, connection))) continue

    txn.results.add(this, {
      fail: `from_phish(${pt.brand})`,
      msg: `'${pt.brand}' found when domain is '${hdr_from_domain}' instead of '${pt.domains.join("' or '")}'`,
    })

    if (this.cfg.reject.from_phish) {
      return next(DENY, `Phishing message appears to impersonate ${pt.domains[0]}`)
    }
    return next()
  }

  if (!hdr_from_addr) {
    txn.results.add(this, { fail: 'from_phish(unparseable)' })
    return next()
  }

  txn.results.add(this, { pass: 'from_phish' })
  next()
}

/**
 * @param {string} domain
 * @param {any} conn
 * @returns {boolean} SPF, DKIM, or FCrDNS authenticated domain or one of its subdomains
 */
export function has_auth_match(domain, conn) {
  const matches = (host) => domain_suffix_match(host, domain)

  // spf's connection-scoped pass list also holds HELO and earlier transactions' passes
  const spf = conn.transaction.results.get('spf')
  if (spf?.scope === 'mfrom' && spf.result === 'Pass' && matches(spf.domain)) return true

  if (as_list(conn.transaction.results.get('dkim')?.pass).some(matches)) return true

  const dkim_note = as_list(conn.transaction.notes.dkim_results)
  if (dkim_note.some((r) => r.result === 'pass' && matches(r.domain))) return true

  return this.has_fcrdns_match(domain, conn)
}

/**
 * @param {string} text
 * @returns {string} text in lower case, with look-alike digits and symbols
 *   replaced by the letters they imitate
 */
export function normalize_lookalikes(text) {
  return text
    .toLowerCase()
    .replace(/0/g, 'o')
    .replace(/1/g, 'i')
    .replace(/3/g, 'e')
    .replace(/4/g, 'a')
    .replace(/5/g, 's')
    .replace(/7/g, 't')
    .replace(/8/g, 'b')
    .replace(/\)/g, 'g')
    .replace(/\|/g, 'l')
    .replace(/\$/g, 's')
}

/**
 * @param {string} sender_od the sender's organizational domain
 * @param {any} connection
 * @returns {boolean} an FCrDNS host has organizational domain sender_od
 */
export function has_fcrdns_match(sender_od, connection) {
  const fcrdns = as_list(connection.results.get('fcrdns')?.fcrdns)
  return fcrdns.some((host) => tlds.get_organizational_domain(host) === sender_od)
}

export function broken_mime(next, connection) {
  const txn = connection.transaction
  if (!txn) return next()

  if (!txn.parse_body) {
    txn.results.add(this, { skip: 'broken_mime(body not parsed)' })
    return next()
  }

  const defects = txn.results.get('mime')?.fail ?? []
  if (!defects.length) {
    txn.results.add(this, { pass: 'broken_mime' })
    return next()
  }

  txn.results.add(this, { fail: `broken_mime(${defects.join(',')})` })
  if (this.cfg.reject.broken_mime) return next(DENY, 'Ambiguous MIME structure')
  next()
}
