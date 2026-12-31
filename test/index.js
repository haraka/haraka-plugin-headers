import assert from 'node:assert/strict'
import { describe, it, beforeEach } from 'node:test'

import { Address } from '@haraka/email-address'
import * as constants from '@haraka/constants'
import * as tlds from '@haraka/tld'
import { makeConnection, makePlugin } from '@haraka/test-fixtures'

let plugin, connection

beforeEach(() => {
  plugin = makePlugin('haraka-plugin-headers')

  connection = makeConnection({ withTxn: true })
})

describe('haraka-plugin-headers', () => {
  it('loads', () => {
    assert.ok(plugin)
  })
})

describe('load_headers_ini', () => {
  it('loads headers.ini from config/headers.ini', () => {
    plugin.load_headers_ini()
    assert.ok(plugin.cfg)
  })

  it('initializes enabled boolean', () => {
    plugin.load_headers_ini()
    assert.equal(plugin.cfg.check.duplicate_singular, true)
  })

  it('rejects RFC violations by default', () => {
    plugin.load_headers_ini()
    assert.deepEqual(
      { ...plugin.cfg.reject },
      {
        duplicate_singular: true,
        missing_required: false,
        invalid_return_path: true,
        unparseable_date: true,
        invalid_date: false,
        delivered_to: true,
        from_phish: false,
        broken_mime: true,
      },
    )
  })
})

describe('user_agent', () => {
  it('none', (t, done) => {
    plugin.cfg.check.user_agent = true
    plugin.user_agent(() => {
      const r = connection.transaction.results.get(plugin)
      assert.equal(/UA/.test(r.fail), true)
      assert.equal(/UA/.test(r.pass), false)
      done()
    }, connection)
  })

  it('thunderbird', (t, done) => {
    plugin.cfg.check.user_agent = true
    connection.transaction.header.add_end('User-Agent', 'Thunderbird')
    plugin.user_agent(() => {
      const r = connection.transaction.results.get(plugin)
      assert.equal(true, /UA/.test(r.pass))
      assert.equal(false, /UA/.test(r.fail))
      done()
    }, connection)
  })

  it('X-mailer', (t, done) => {
    plugin.cfg.check.user_agent = true
    connection.transaction.header.add_end('X-Mailer', 'Apple Mail')
    plugin.user_agent(() => {
      const r = connection.transaction.results.get(plugin)
      assert.equal(true, /UA/.test(r.pass))
      assert.equal(false, /UA/.test(r.fail))
      done()
    }, connection)
  })
})

describe('direct_to_mx', () => {
  it('auth user', (t, done) => {
    connection.notes.auth_user = 'test@example.com'
    plugin.cfg.check.direct_to_mx = true
    plugin.direct_to_mx(() => {
      const r = connection.transaction.results.get(plugin)
      assert.equal(true, /^direct-to-mx/.test(r.skip))
      assert.equal(false, /^direct-to-mx/.test(r.pass))
      assert.equal(false, /^direct-to-mx/.test(r.fail))
      done()
    }, connection)
  })

  it('received 0', (t, done) => {
    plugin.cfg.check.direct_to_mx = true
    plugin.direct_to_mx(() => {
      const r = connection.transaction.results.get(plugin)
      assert.equal(true, /^direct-to-mx/.test(r.fail))
      assert.equal(false, /^direct-to-mx/.test(r.pass))
      assert.equal(false, /^direct-to-mx/.test(r.skip))
      done()
    }, connection)
  })
  it('received 1', (t, done) => {
    plugin.cfg.check.direct_to_mx = true
    connection.transaction.header.add_end('Received', 'blah')
    plugin.direct_to_mx(() => {
      const r = connection.transaction.results.get(plugin)
      assert.equal(true, /^direct-to-mx/.test(r.fail))
      done()
    }, connection)
  })
  it('received 2', (t, done) => {
    plugin.cfg.check.direct_to_mx = true
    connection.transaction.header.add_end('Received', 'blah1')
    connection.transaction.header.add_end('Received', 'blah2')
    plugin.direct_to_mx(() => {
      const r = connection.transaction.results.get(plugin)
      assert.equal(true, /^direct-to-mx/.test(r.pass))
      assert.equal(false, /^direct-to-mx/.test(r.fail))
      assert.equal(false, /^direct-to-mx/.test(r.skip))
      done()
    }, connection)
  })
})

describe('from_match', () => {
  it('match bare', (t, done) => {
    plugin.cfg.check.from_match = true
    connection.transaction.mail_from = new Address('<test@example.com>')
    connection.transaction.header.add_end('From', 'test@example.com')
    plugin.from_match(() => {
      const r = connection.transaction.results.get(plugin)
      assert.notEqual(-1, r.pass.indexOf('from_match'))
      done()
    }, connection)
  })
  it('match typical', (t, done) => {
    plugin.cfg.check.from_match = true
    connection.transaction.mail_from = new Address('<test@example.com>')
    connection.transaction.header.add_end('From', '"Test User" <test@example.com>')
    plugin.from_match(() => {
      const r = connection.transaction.results.get(plugin)
      assert.notEqual(-1, r.pass.indexOf('from_match'))
      done()
    }, connection)
  })
  it('match unquoted', (t, done) => {
    plugin.cfg.check.from_match = true
    connection.transaction.mail_from = new Address('<test@example.com>')
    connection.transaction.header.add_end('From', 'Test User <test@example.com>')
    plugin.from_match(() => {
      const r = connection.transaction.results.get(plugin)
      assert.notEqual(-1, r.pass.indexOf('from_match'))
      done()
    }, connection)
  })

  it('matches with an unquoted comma in the display name', (t, done) => {
    connection.transaction.mail_from = new Address('<test@example.com>')
    connection.transaction.header.add_end('From', 'User, Test <test@example.com>')
    plugin.from_match(() => {
      const r = connection.transaction.results.get(plugin)
      assert.deepEqual(r.pass, ['from_match'])
      done()
    }, connection)
  })

  it('mismatch', (t, done) => {
    plugin.cfg.check.from_match = true
    connection.transaction.mail_from = new Address('<test@example.com>')
    connection.transaction.header.add_end('From', 'test@example.net')
    plugin.from_match(() => {
      const r = connection.transaction.results.get(plugin)
      assert.equal(true, /^from_match/.test(r.fail))
      done()
    }, connection)
  })
})

describe('mailing_list', () => {
  it('ezmlm true', (t, done) => {
    plugin.cfg.check.mailing_list = true
    connection.transaction.header.add_end('Mailing-List', 'blah blah: run by ezmlm')
    plugin.mailing_list(() => {
      const r = connection.transaction.results.get(plugin)
      assert.equal(true, /ezmlm/.test(r.pass))
      assert.equal(0, r.fail.length)
      done()
    }, connection)
  })
  it('ezmlm false', (t, done) => {
    plugin.cfg.check.mailing_list = true
    connection.transaction.header.add_end('Mailing-List', 'blah blah random header tokens')
    plugin.mailing_list(() => {
      const r = connection.transaction.results.get(plugin)
      assert.equal(r.pass.length, 0)
      assert.equal(true, /not/.test(r.msg))
      done()
    }, connection)
  })
  it('yahoogroups', (t, done) => {
    plugin.cfg.check.mailing_list = true
    connection.transaction.header.add_end('Mailing-List', 'blah blah such-and-such@yahoogroups.com email list')
    plugin.mailing_list(() => {
      const r = connection.transaction.results.get(plugin)
      assert.equal(true, /yahoogroups/.test(r.pass))
      done()
    }, connection)
  })
  it('majordomo', (t, done) => {
    plugin.cfg.check.mailing_list = true
    connection.transaction.header.add_end('Sender', 'owner-blah-blah whatcha')
    plugin.mailing_list(() => {
      const r = connection.transaction.results.get(plugin)
      assert.equal(true, /majordomo/.test(r.pass))
      done()
    }, connection)
  })
  it('mailman', (t, done) => {
    connection.transaction.header.add_end('X-Mailman-Version', 'owner-blah-blah whatcha')
    plugin.cfg.check.mailing_list = true
    plugin.mailing_list(() => {
      const r = connection.transaction.results.get(plugin)
      assert.equal(true, /mailman/.test(r.pass))
      done()
    }, connection)
  })
  it('majordomo v', (t, done) => {
    plugin.cfg.check.mailing_list = true
    connection.transaction.header.add_end('X-Majordomo-Version', 'owner-blah-blah whatcha')
    plugin.mailing_list(() => {
      const r = connection.transaction.results.get(plugin)
      assert.equal(true, /majordomo/.test(r.pass))
      done()
    }, connection)
  })
  it('google groups', (t, done) => {
    plugin.cfg.check.mailing_list = true
    connection.transaction.header.add_end('X-Google-Loop', 'blah-blah whatcha')
    plugin.mailing_list(() => {
      const r = connection.transaction.results.get(plugin)
      assert.equal(true, /googlegroups/.test(r.pass))
      done()
    }, connection)
  })
})

describe('delivered_to', () => {
  it('disabled', (t, done) => {
    plugin.cfg.check.delivered_to = false
    plugin.delivered_to(function (res, msg) {
      assert.equal(undefined, res)
      assert.equal(undefined, msg)
      done()
    }, connection)
  })

  it('header not present', (t, done) => {
    plugin.cfg.check.delivered_to = true
    plugin.delivered_to(function (res, msg) {
      assert.equal(undefined, res)
      assert.equal(undefined, msg)
      done()
    }, connection)
  })

  it('no recipient match', (t, done) => {
    plugin.cfg.check.delivered_to = true
    connection.transaction.header.add_end('Delivered-To', 'user@example.com')
    plugin.delivered_to(function (res, msg) {
      assert.equal(undefined, res)
      assert.equal(undefined, msg)
      done()
    }, connection)
  })

  it('recipient match', (t, done) => {
    plugin.cfg.check.delivered_to = true
    connection.transaction.header.add_end('Delivered-To', 'user@example.com')
    connection.transaction.rcpt_to.push(new Address('user@example.com'))
    plugin.delivered_to(function (res, msg) {
      assert.equal(DENY, res)
      assert.equal('Invalid Delivered-To header content', msg)
      done()
    }, connection)
  })

  it('recipient match, reject disabled', (t, done) => {
    plugin.cfg.check.delivered_to = true
    plugin.cfg.reject.delivered_to = false
    connection.transaction.header.add_end('Delivered-To', 'user@example.com')
    connection.transaction.rcpt_to.push(new Address('user@example.com'))
    plugin.delivered_to(function (res, msg) {
      assert.equal(undefined, res)
      assert.equal(undefined, msg)
      done()
    }, connection)
  })
})

describe('has_auth_match', () => {
  it('detects an absense of auth data', (t, done) => {
    assert.equal(plugin.has_auth_match('test.com', connection), false)
    done()
  })

  it('detects a passed SPF auth', (t, done) => {
    connection.transaction.results.add({ name: 'spf' }, { scope: 'mfrom', result: 'Pass', domain: 'test.com' })
    assert.equal(plugin.has_auth_match('test.com', connection), true)
    done()
  })

  it('detects a passed DKIM auth (notes)', (t, done) => {
    connection.transaction.notes.dkim_results = [{ result: 'pass', domain: 'test.com' }]
    assert.equal(plugin.has_auth_match('test.com', connection), true)
    done()
  })

  it('detects a passed DKIM auth (results)', (t, done) => {
    connection.transaction.results.add({ name: 'dkim' }, { pass: 'test.com' })
    assert.equal(plugin.has_auth_match('test.com', connection), true)
    done()
  })
})

describe('from_phish', () => {
  it('passes mfrom match', (t, done) => {
    connection.transaction.mail_from = new Address('<test@example.com>')
    connection.transaction.header.add_end('From', '"Test User" <test@example.com>')
    plugin.from_phish(() => {
      const r = connection.transaction.results.get(plugin)
      assert.equal(true, r.pass.includes('from_phish'))
      done()
    }, connection)
  })

  it('fails when amazon is in the From display name and not envelope sender', (t, done) => {
    connection.transaction.mail_from = new Address('<test@example.com>')
    connection.transaction.header.add_end('From', 'Amazon <test@ayodongbanyak08.com>')
    plugin.from_phish(() => {
      const r = connection.transaction.results.get(plugin)
      assert.equal(r.fail.length, 1)
      done()
    }, connection)
  })

  it('fails a brand with an unquoted comma in the display name', (t, done) => {
    connection.transaction.header.add_end('From', 'PayPal, Security Team <alert@example.net>')
    plugin.from_phish(() => {
      const r = connection.transaction.results.get(plugin)
      assert.deepEqual(r.fail, ['from_phish(paypal)'])
      assert.deepEqual(r.err, [])
      done()
    }, connection)
  })

  for (const from of [
    'attacker@example.net, PayPal <service@paypal.com>',
    'attacker@example.net, PayPal, Inc <service@paypal.com>',
  ]) {
    it(`fails a brand on a trusted domain after an untrusted address: ${from}`, async () => {
      // before the PSL loads, every domain is null and any brand fails regardless of parsing
      await tlds.ready
      connection.transaction.header.add_end('From', from)
      await new Promise((resolve) => plugin.from_phish(resolve, connection))
      const r = connection.transaction.results.get(plugin)
      assert.deepEqual(r.fail, ['from_phish(paypal)'])
      assert.match(r.msg[0], /domain is '(example\.net|unparseable)'/)
      assert.deepEqual(r.err, [])
    })
  }

  it('fails a brand when the From address is unparseable', (t, done) => {
    connection.transaction.header.add_end('From', 'PayPal, alert@example.net')
    plugin.from_phish(() => {
      const r = connection.transaction.results.get(plugin)
      assert.deepEqual(r.fail, ['from_phish(paypal)'])
      assert.deepEqual(r.err, [])
      done()
    }, connection)
  })

  it('fails unparseable when no brand matches', (t, done) => {
    connection.transaction.header.add_end('From', 'garbage')
    plugin.from_phish(() => {
      const r = connection.transaction.results.get(plugin)
      assert.deepEqual(r.fail, ['from_phish(unparseable)'])
      assert.deepEqual(r.err, [])
      done()
    }, connection)
  })

  it('passes an unquoted comma in a legitimate display name', (t, done) => {
    connection.transaction.header.add_end('From', 'Project Site - 1, résumé quotidien <notifications@example.com>')
    plugin.from_phish(() => {
      const r = connection.transaction.results.get(plugin)
      assert.deepEqual(r.pass, ['from_phish'])
      assert.deepEqual(r.err, [])
      done()
    }, connection)
  })

  it('passes dkim match', (t, done) => {
    connection.transaction.mail_from = new Address(
      '<01010173e2d51ce9-fda858da-b513-412f-b03b-6db12012417e-000000@us-west-2.amazonses.com>',
    )
    connection.transaction.header.add_end('From', 'Amazon Business <no-reply@business.amazon.com>')
    connection.transaction.results.add({ name: 'dkim' }, { pass: ['business.amazon.com', 'amazonses.com'] })
    plugin.from_phish(() => {
      const r = connection.transaction.results.get(plugin)
      assert.deepEqual(r.fail, [])
      assert.deepEqual(r.pass, ['from_phish'])
      done()
    }, connection)
  })

  const testCases = [
    {
      description: 'allows messages when no commonly abused names configured',
      from: 'Costco Support <spam@spammer.com>',
      expectedCode: undefined,
      setup: function (connection, plugin) {
        plugin.phish_targets = []
      },
    },
    {
      description: 'rejects when costco in header from but domain is not costco.com',
      from: 'Costco Support <spam@spammer.com>',
      expectedCode: constants.DENY,
      assertMsg: (msg) => {
        assert.ok(msg.includes('impersonate'))
      },
    },
    {
      description: 'rejects lookalike patterns like c0stc0 in header from',
      from: 'C0stc0 Support <spam@spammer.com>',
      expectedCode: constants.DENY,
      assertMsg: (msg) => {
        assert.ok(msg.includes('impersonate'))
      },
    },
    {
      description: 'allows when costco in header domain is costco.com',
      from: 'Costco Support <noreply@costco.com>',
      expectedCode: undefined,
    },
    {
      description: 'allows when costco in header domain is subdomain of costco.com',
      from: 'Costco Support <noreply@mail.costco.com>',
      expectedCode: undefined,
    },
    {
      description: 'allows messages without abused names',
      from: 'John Doe <john@example.com>',
      expectedCode: undefined,
    },
    {
      description: 'is case-insensitive when checking abused names',
      from: 'COSTCO Support <spam@spammer.com>',
      expectedCode: constants.DENY,
    },
    {
      description: 'rejects paypal abuse',
      from: 'PayPal Security <noreply@phishing.com>',
      expectedCode: constants.DENY,
      assertMsg: (msg) => {
        assert.ok(msg.includes('paypal.com'))
      },
    },
    {
      description: 'avoids false positives with substring matches',
      from: 'John Doe <purchase@example.com>',
      expectedCode: undefined,
      comment: '"purchase" contains "chase" but should not be flagged',
    },
    {
      description: 'avoids false positives with domain names',
      from: 'Support <support@tamazon.com>',
      expectedCode: undefined,
      comment: '"tamazon.com" contains "amazon" but should not be flagged in domain',
    },
    {
      description: 'handles complex email address formats',
      from: '"Costco Support Team" <spam@spammer.com>',
      expectedCode: constants.DENY,
      assertMsg: (msg) => {
        assert.ok(msg.includes('costco.com'))
      },
      comment: 'Test with quoted display name',
    },
  ]

  for (const testCase of testCases) {
    it(testCase.description, async () => {
      await tlds.ready
      if (!plugin.cfg) plugin.cfg = {}
      if (!plugin.cfg.reject) plugin.cfg.reject = {}
      plugin.cfg.reject.from_phish = true

      if (testCase.setup) testCase.setup(connection, plugin)

      connection.transaction.header.add('From', testCase.from)

      // assert outside the callback: from_phish's try/catch would swallow a throw from inside it
      const [code, msg] = await new Promise((resolve) => plugin.from_phish((...args) => resolve(args), connection))
      assert.equal(code, testCase.expectedCode)
      if (testCase.assertMsg) testCase.assertMsg(msg)
    })
  }
})

describe('duplicate_singular', () => {
  it('passes when singular headers are unique', (t, done) => {
    connection.transaction.add_header('Subject', 'hi')
    plugin.duplicate_singular((code) => {
      assert.equal(code, undefined)
      assert.ok(connection.transaction.results.get(plugin).pass.includes('duplicate'))
      done()
    }, connection)
  })

  it('records a failure for a duplicated singular header', (t, done) => {
    connection.transaction.add_header('Subject', 'one')
    connection.transaction.add_header('Subject', 'two')
    plugin.cfg.reject.duplicate_singular = false
    plugin.duplicate_singular((code) => {
      assert.equal(code, undefined)
      assert.ok(connection.transaction.results.get(plugin).fail.includes('duplicate:Subject'))
      done()
    }, connection)
  })

  it('DENYs a duplicated singular header when configured', (t, done) => {
    connection.transaction.add_header('From', 'a@b.com')
    connection.transaction.add_header('From', 'c@d.com')
    plugin.cfg.reject.duplicate_singular = true
    plugin.duplicate_singular((code, msg) => {
      assert.equal(code, constants.DENY)
      assert.match(msg, /Only one From header/)
      done()
    }, connection)
  })
})

describe('missing_required', () => {
  it('passes when required headers are present', (t, done) => {
    connection.transaction.add_header('Date', new Date().toUTCString())
    connection.transaction.add_header('From', 'a@b.com')
    plugin.missing_required((code) => {
      assert.equal(code, undefined)
      assert.ok(connection.transaction.results.get(plugin).pass.includes('missing'))
      done()
    }, connection)
  })

  it('DENYs when a required header is missing and reject is on', (t, done) => {
    connection.transaction.add_header('From', 'a@b.com') // no Date
    plugin.cfg.reject.missing_required = true
    plugin.missing_required((code, msg) => {
      assert.equal(code, constants.DENY)
      assert.match(msg, /Required header 'Date' missing/)
      done()
    }, connection)
  })

  it('only records a failure when reject is off', (t, done) => {
    connection.transaction.add_header('From', 'a@b.com') // no Date
    plugin.cfg.reject.missing_required = false
    plugin.missing_required((code) => {
      assert.equal(code, undefined)
      assert.ok(connection.transaction.results.get(plugin).fail.includes('missing:Date'))
      done()
    }, connection)
  })
})

describe('invalid_return_path', () => {
  it('passes when no Return-Path is present', (t, done) => {
    plugin.invalid_return_path((code) => {
      assert.equal(code, undefined)
      assert.ok(connection.transaction.results.get(plugin).pass.includes('Return-Path'))
      done()
    }, connection)
  })

  it('strips Return-Path on inbound mail', (t, done) => {
    connection.transaction.add_header('Return-Path', '<a@b.com>')
    connection.relaying = false
    plugin.invalid_return_path((code) => {
      assert.equal(code, undefined)
      assert.equal(connection.transaction.header.get('Return-Path'), '')
      done()
    }, connection)
  })

  it('DENYs outbound mail carrying a Return-Path when configured', (t, done) => {
    connection.transaction.add_header('Return-Path', '<a@b.com>')
    connection.relaying = true
    plugin.cfg.reject.invalid_return_path = true
    plugin.invalid_return_path((code, msg) => {
      assert.equal(code, constants.DENY)
      assert.match(msg, /must not have a Return-Path/)
      done()
    }, connection)
  })

  it('only flags outbound Return-Path when reject is off', (t, done) => {
    connection.transaction.add_header('Return-Path', '<a@b.com>')
    connection.relaying = true
    plugin.cfg.reject.invalid_return_path = false
    plugin.invalid_return_path((code) => {
      assert.equal(code, undefined)
      assert.ok(connection.transaction.results.get(plugin).fail.includes('Return-Path'))
      done()
    }, connection)
  })
})

describe('invalid_date', () => {
  const daysFromNow = (n) => new Date(Date.now() + n * 24 * 3600 * 1000).toUTCString()

  it('passes with no Date header', (t, done) => {
    plugin.invalid_date((code) => {
      assert.equal(code, undefined)
      done()
    }, connection)
  })

  it('passes a sane Date', (t, done) => {
    connection.transaction.add_header('Date', new Date().toUTCString())
    plugin.invalid_date((code) => {
      assert.equal(code, undefined)
      assert.ok(connection.transaction.results.get(plugin).pass.includes('invalid_date'))
      done()
    }, connection)
  })

  it('DENYs a Date too far in the future', (t, done) => {
    connection.transaction.add_header('Date', daysFromNow(30))
    plugin.cfg.reject.invalid_date = true
    plugin.invalid_date((code, msg) => {
      assert.equal(code, constants.DENY)
      assert.match(msg, /too far in the future/)
      done()
    }, connection)
  })

  it('DENYs a Date too far in the past', (t, done) => {
    connection.transaction.add_header('Date', daysFromNow(-60))
    plugin.cfg.reject.invalid_date = true
    plugin.invalid_date((code, msg) => {
      assert.equal(code, constants.DENY)
      assert.match(msg, /too old/)
      done()
    }, connection)
  })

  it('only flags a bad Date when reject is off', (t, done) => {
    connection.transaction.add_header('Date', daysFromNow(30))
    plugin.cfg.reject.invalid_date = false
    plugin.invalid_date((code) => {
      assert.equal(code, undefined)
      assert.ok(connection.transaction.results.get(plugin).fail.includes('invalid_date(future)'))
      done()
    }, connection)
  })

  it('only flags an old Date when reject is off', (t, done) => {
    connection.transaction.add_header('Date', daysFromNow(-60))
    plugin.cfg.reject.invalid_date = false
    plugin.invalid_date((code) => {
      assert.equal(code, undefined)
      assert.ok(connection.transaction.results.get(plugin).fail.includes('invalid_date(past)'))
      done()
    }, connection)
  })

  it('flags an unparseable Date as fail rather than passing', (t, done) => {
    connection.transaction.add_header('Date', 'not a real date')
    plugin.cfg.reject.unparseable_date = false
    plugin.invalid_date((code) => {
      assert.equal(code, undefined)
      const r = connection.transaction.results.get(plugin)
      assert.ok(r.fail.includes('invalid_date(unparseable)'))
      assert.equal(r.pass.includes('invalid_date'), false)
      done()
    }, connection)
  })

  it('DENYs an unparseable Date when reject is on', (t, done) => {
    connection.transaction.add_header('Date', 'not a real date')
    plugin.cfg.reject.unparseable_date = true
    plugin.invalid_date((code, msg) => {
      assert.equal(code, constants.DENY)
      assert.match(msg, /could not be parsed/)
      done()
    }, connection)
  })

  it('reject.invalid_date does not reject an unparseable Date', (t, done) => {
    connection.transaction.add_header('Date', 'not a real date')
    plugin.cfg.reject.invalid_date = true
    plugin.cfg.reject.unparseable_date = false
    plugin.invalid_date((code) => {
      assert.equal(code, undefined)
      done()
    }, connection)
  })
})

describe('normalize_lookalikes', () => {
  it('maps homoglyph digits/symbols back to letters', () => {
    assert.equal(plugin.normalize_lookalikes('4M4Z0N'), 'amazon')
    assert.equal(plugin.normalize_lookalikes('PayPa|'), 'paypal')
    assert.equal(plugin.normalize_lookalikes('g$5'), 'gss')
  })
})

describe('has_fcrdns_match', () => {
  it('false without fcrdns results', () => {
    assert.equal(plugin.has_fcrdns_match('example.com', connection), false)
  })

  it('true when fcrdns org-domain matches the sender', async () => {
    await tlds.ready
    connection.results.add({ name: 'fcrdns' }, { fcrdns: 'mail.example.com' })
    assert.equal(plugin.has_fcrdns_match('example.com', connection), true)
  })

  it('false when fcrdns org-domain differs', async () => {
    await tlds.ready
    connection.results.add({ name: 'fcrdns' }, { fcrdns: 'mail.other.com' })
    assert.equal(plugin.has_fcrdns_match('example.com', connection), false)
  })
})

describe('from_match edge cases', () => {
  it('fails when there is no envelope sender', (t, done) => {
    connection.transaction.header.add_end('From', 'a@b.com')
    plugin.from_match(() => {
      assert.ok(connection.transaction.results.get(plugin).fail.includes('from_match(null)'))
      done()
    }, connection)
  })

  it('fails when the From header is missing', (t, done) => {
    connection.transaction.mail_from = new Address('<test@example.com>')
    plugin.from_match(() => {
      assert.ok(connection.transaction.results.get(plugin).fail.includes('from_match(missing)'))
      done()
    }, connection)
  })

  it('passes on an organizational-domain match', async () => {
    await tlds.ready
    connection.transaction.mail_from = new Address('<bounce@example.com>')
    connection.transaction.header.add_end('From', 'news@mail.example.com')
    await new Promise((resolve) =>
      plugin.from_match(() => {
        const pass = connection.transaction.results.get(plugin).pass
        assert.ok(pass.some((p) => p.startsWith('from_match(domain')))
        resolve()
      }, connection),
    )
  })

  it('credits helo when helo_host has the from-domain as a suffix', async () => {
    await tlds.ready
    connection.transaction.mail_from = new Address('<bounce@example.com>')
    connection.transaction.header.add_end('From', 'news@mail.example.com')
    connection.results.add({ name: 'helo.checks' }, { helo_host: 'mta.example.com' })
    await new Promise((resolve) =>
      plugin.from_match(() => {
        const pass = connection.transaction.results.get(plugin).pass
        assert.ok(
          pass.some((p) => p.includes('helo')),
          `helo not credited; got ${JSON.stringify(pass)}`,
        )
        resolve()
      }, connection),
    )
  })

  it('does not credit helo when helo_host literally contains "msg_dom"', async () => {
    await tlds.ready
    connection.transaction.mail_from = new Address('<bounce@example.com>')
    connection.transaction.header.add_end('From', 'news@mail.example.com')
    connection.results.add({ name: 'helo.checks' }, { helo_host: 'mta.msg_dom' })
    await new Promise((resolve) =>
      plugin.from_match(() => {
        const pass = connection.transaction.results.get(plugin).pass
        assert.ok(!pass.some((p) => p.includes('helo')), `helo wrongly credited; got ${JSON.stringify(pass)}`)
        resolve()
      }, connection),
    )
  })

  it('credits fcrdns when fcrdns has the from-domain as a suffix', async () => {
    await tlds.ready
    connection.transaction.mail_from = new Address('<bounce@example.com>')
    connection.transaction.header.add_end('From', 'news@mail.example.com')
    connection.results.add({ name: 'fcrdns' }, { fcrdns: 'mta.example.com' })
    await new Promise((resolve) =>
      plugin.from_match(() => {
        const pass = connection.transaction.results.get(plugin).pass
        assert.ok(
          pass.some((p) => p.includes('fcrdns')),
          `fcrdns not credited; got ${JSON.stringify(pass)}`,
        )
        resolve()
      }, connection),
    )
  })
})

describe('has_auth_match', () => {
  it('escapes domain dots so multi-dot domains match literally', () => {
    // Without full escaping, 'example.co.uk' as a regex would match 'exampleXco.uk'.
    connection.transaction.results.add({ name: 'spf' }, { scope: 'mfrom', result: 'Pass', domain: 'exampleXcoXuk' })
    assert.equal(plugin.has_auth_match('example.co.uk', connection), false)
  })
})

describe('edge cases', () => {
  const run = (hook) => new Promise((resolve) => plugin[hook]((...args) => resolve(args), connection))

  for (const hook of [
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
  ]) {
    it(`${hook} skips when the transaction is gone`, async () => {
      connection.transaction = null
      assert.deepEqual(await run(hook), [])
    })
  }

  it('missing_required trims spaces in the header list', async () => {
    plugin.cfg.main.required = 'From, Date'
    connection.transaction.add_header('From', 'a@b.com')
    connection.transaction.add_header('Date', new Date().toUTCString())
    await run('missing_required')
    assert.deepEqual(connection.transaction.results.get(plugin).fail, [])
  })

  it('duplicate_singular trims spaces in the header list', async () => {
    plugin.cfg.main.singular = 'From, Subject'
    connection.transaction.add_header('Subject', 'one')
    connection.transaction.add_header('Subject', 'two')
    await run('duplicate_singular')
    assert.deepEqual(connection.transaction.results.get(plugin).fail, ['duplicate:Subject'])
  })

  it('direct_to_mx reports no Received headers as none', async () => {
    await run('direct_to_mx')
    assert.deepEqual(connection.transaction.results.get(plugin).fail, ['direct-to-mx(none)'])
  })

  it('user_agent leaves the line ending out of the result', async () => {
    connection.transaction.header.parse(['User-Agent: Mutt\r\n'])
    await run('user_agent')
    assert.deepEqual(connection.transaction.results.get(plugin).pass, ['UA(Mutt)'])
  })

  it('delivered_to matches a parsed header, ignoring case', async () => {
    connection.transaction.header.parse(['Delivered-To: User@Example.COM\r\n'])
    connection.transaction.rcpt_to.push(new Address('<user@example.com>'))
    const [code] = await run('delivered_to')
    assert.equal(code, constants.DENY)
  })

  it('delivered_to checks every Delivered-To header', async () => {
    connection.transaction.header.parse(['Delivered-To: other@example.com\r\n', 'Delivered-To: user@example.com\r\n'])
    connection.transaction.rcpt_to.push(new Address('<user@example.com>'))
    const [code] = await run('delivered_to')
    assert.equal(code, constants.DENY)
  })

  it('from_match fails the null sender', async () => {
    connection.transaction.mail_from = new Address('<>')
    connection.transaction.header.add_end('From', 'a@example.com')
    await run('from_match')
    assert.deepEqual(connection.transaction.results.get(plugin).fail, ['from_match(null)'])
  })

  it('from_match fails a group in From', async () => {
    connection.transaction.mail_from = new Address('<a@example.com>')
    connection.transaction.header.add_end('From', 'Friends: a@example.com;')
    await run('from_match')
    assert.deepEqual(connection.transaction.results.get(plugin).fail, ['from_match(unparsable)'])
  })

  describe('specials inside an encoded-word', () => {
    const encoded_from = (name, addr) => `From: =?UTF-8?B?${Buffer.from(name).toString('base64')}?=\r\n <${addr}>\r\n`

    for (const name of ['foo:bar', 'Doe, John', 'a <b', 'x@paypal.com <x@paypal.com>']) {
      it(`from_match parses the address after ${name}`, async () => {
        connection.transaction.mail_from = new Address('<user@example.com>')
        connection.transaction.header.parse([encoded_from(name, 'user@example.com')])
        await run('from_match')
        const r = connection.transaction.results.get(plugin)
        assert.deepEqual(r.fail, [])
        assert.deepEqual(r.pass, ['from_match'])
      })
    }

    it('from_phish passes a brand sending from its own domain', async () => {
      connection.transaction.header.parse([encoded_from('PayPal: Receipt', 'service@paypal.com')])
      await run('from_phish')
      const r = connection.transaction.results.get(plugin)
      assert.deepEqual(r.fail, [])
      assert.deepEqual(r.pass, ['from_phish'])
    })

    it('from_phish still sees a brand in the decoded name', async () => {
      connection.transaction.header.parse([encoded_from('PayPal: Receipt', 'x@example.net')])
      await run('from_phish')
      assert.deepEqual(connection.transaction.results.get(plugin).fail, ['from_phish(paypal)'])
    })
  })

  it('from_phish treats a group in From as unparseable', async () => {
    connection.transaction.header.add_end('From', 'PayPal: a@example.net;')
    await run('from_phish')
    const r = connection.transaction.results.get(plugin)
    assert.deepEqual(r.fail, ['from_phish(paypal)'])
    assert.deepEqual(r.err, [])
  })

  it("from_phish honors this transaction's SPF pass", async () => {
    connection.transaction.header.add_end('From', 'PayPal <service@mail.example.net>')
    connection.transaction.results.add({ name: 'spf' }, { scope: 'mfrom', result: 'Pass', domain: 'bounce.paypal.com' })
    await run('from_phish')
    assert.deepEqual(connection.transaction.results.get(plugin).fail, [])
  })

  it("from_phish ignores the connection's SPF passes (HELO, earlier transactions)", async () => {
    connection.transaction.header.add_end('From', 'PayPal <service@mail.example.net>')
    connection.results.add({ name: 'spf' }, { pass: 'paypal.com' })
    await run('from_phish')
    assert.deepEqual(connection.transaction.results.get(plugin).fail, ['from_phish(paypal)'])
  })

  it('from_phish matches a brand written with look-alikes', async () => {
    plugin.cfg.phish_targets = { '3m': '3m.com' }
    plugin.config.get = () => plugin.cfg
    plugin.load_headers_ini()
    connection.transaction.header.add_end('From', '3M Billing <x@example.net>')
    await run('from_phish')
    assert.deepEqual(connection.transaction.results.get(plugin).fail, ['from_phish(3m)'])
  })

  for (const hook of ['from_match', 'from_phish']) {
    it(`${hook} records an error instead of throwing after the TLD wait`, async () => {
      connection.transaction.header.add_end('From', 'PayPal <service@example.net>')
      connection.transaction.mail_from = { isNull: () => false, address: () => 'legacy@example.com' }
      const boom = () => {
        throw new Error('boom')
      }
      Object.assign(connection.transaction.header, { get: boom, get_decoded: boom })
      assert.deepEqual(await run(hook), [])
      assert.deepEqual(connection.transaction.results.get(plugin).err, [`${hook}: boom`])
    })
  }

  it('has_fcrdns_match checks every FCrDNS name', async () => {
    await tlds.ready
    connection.results.add({ name: 'fcrdns' }, { fcrdns: ['generic-1.isp.example', 'mx.example.com'] })
    assert.equal(plugin.has_fcrdns_match('example.com', connection), true)
  })

  describe('from_phish with a brand on several domains', () => {
    const load = () => {
      plugin.cfg.phish_targets = { citibank: 'citibank.com, Citi.com' }
      plugin.config.get = () => plugin.cfg
      plugin.load_headers_ini()
    }

    it('parses a comma separated list', () => {
      load()
      assert.deepEqual(plugin.phish_targets[0].domains, ['citibank.com', 'citi.com'])
    })

    it('passes a From on the second domain', async () => {
      await tlds.ready
      load()
      connection.transaction.header.add_end('From', 'Citibank <citicards@info6.citi.com>')
      await run('from_phish')
      assert.deepEqual(connection.transaction.results.get(plugin).pass, ['from_phish'])
    })

    it('passes SPF for the second domain', async () => {
      await tlds.ready
      load()
      connection.transaction.header.add_end('From', 'Citibank <alerts@example.net>')
      connection.transaction.results.add(
        { name: 'spf' },
        { scope: 'mfrom', result: 'Pass', domain: 'bounce.info15.citi.com' },
      )
      await run('from_phish')
      assert.deepEqual(connection.transaction.results.get(plugin).pass, ['from_phish'])
    })

    it('fails a domain not in the list, naming them all', async () => {
      await tlds.ready
      load()
      connection.transaction.header.add_end('From', 'Citibank <alerts@example.net>')
      await run('from_phish')
      const r = connection.transaction.results.get(plugin)
      assert.deepEqual(r.fail, ['from_phish(citibank)'])
      assert.match(r.msg[0], /instead of 'citibank\.com' or 'citi\.com'/)
    })
  })

  it('from_phish accepts a mixed-case domain in phish_targets', async () => {
    plugin.cfg.phish_targets = { paypal: 'PayPal.com' }
    plugin.config.get = () => plugin.cfg
    plugin.load_headers_ini()
    connection.transaction.header.add_end('From', 'PayPal <service@paypal.com>')
    await run('from_phish')
    assert.deepEqual(connection.transaction.results.get(plugin).pass, ['from_phish'])
  })

  for (const host of ['paypal.com.evil.example', 'notpaypal.com', 'paypalXcom']) {
    it(`has_auth_match rejects ${host} for paypal.com`, () => {
      connection.transaction.results.add({ name: 'spf' }, { scope: 'mfrom', result: 'Pass', domain: host })
      connection.transaction.results.add({ name: 'dkim' }, { pass: host })
      connection.transaction.notes.dkim_results = [{ result: 'pass', domain: host }]
      assert.equal(plugin.has_auth_match('paypal.com', connection), false)
    })
  }

  it('has_auth_match accepts a subdomain', () => {
    connection.transaction.notes.dkim_results = [{ result: 'pass', domain: 'e.PayPal.com' }]
    assert.equal(plugin.has_auth_match('paypal.com', connection), true)
  })
})

describe('broken_mime', () => {
  const run = () =>
    new Promise((resolve) => {
      plugin.broken_mime((res, msg) => resolve({ res, msg }), connection)
    })

  it('skips when the body was not parsed', async () => {
    assert.deepEqual(await run(), { res: undefined, msg: undefined })
    assert.deepEqual(connection.transaction.results.get(plugin).skip, ['broken_mime(body not parsed)'])
  })

  it('passes a message without defects', async () => {
    connection.transaction.parse_body = true
    assert.deepEqual(await run(), { res: undefined, msg: undefined })
    assert.deepEqual(connection.transaction.results.get(plugin).pass, ['broken_mime'])
  })

  it('fails on a defect, reject disabled', async () => {
    connection.transaction.parse_body = true
    plugin.cfg.reject.broken_mime = false
    connection.transaction.results.add({ name: 'mime' }, { fail: 'no_boundary' })
    assert.deepEqual(await run(), { res: undefined, msg: undefined })
    assert.deepEqual(connection.transaction.results.get(plugin).fail, ['broken_mime(no_boundary)'])
  })

  it('rejects on a defect', async () => {
    connection.transaction.parse_body = true
    plugin.cfg.reject.broken_mime = true
    connection.transaction.results.add({ name: 'mime' }, { fail: 'ambiguous_params(content-type)' })
    assert.deepEqual(await run(), { res: DENY, msg: 'Ambiguous MIME structure' })
  })
})

describe('parse_body', () => {
  it('turns on body parsing', (t, done) => {
    plugin.parse_body(() => {
      assert.equal(connection.transaction.parse_body, true)
      done()
    }, connection)
  })

  it('is registered only when broken_mime rejects', () => {
    const dataHooks = (check, reject) => {
      const p = makePlugin('haraka-plugin-headers')
      p.load_headers_ini = function () {
        this.cfg = { main: {}, check: { broken_mime: check }, reject: { broken_mime: reject } }
      }
      // makePlugin registered with the shipped defaults
      p.hooks = {}
      p.register()
      return p.hooks.data ?? []
    }
    assert.deepEqual(dataHooks(true, false), [])
    assert.deepEqual(dataHooks(true, true), ['parse_body'])
    assert.deepEqual(dataHooks(false, true), [])
  })
})
