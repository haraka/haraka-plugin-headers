# Changelog

The format is based on [Keep a Changelog](https://keepachangelog.com/).

### Unreleased

### [2.2.0] - 2026-12-31

- change: reject ambiguous MIME by default
- fix(from_match, from_phish): parse From before decoding it
- deps: bump versions

### [2.1.0] - 2026-12-19

- feat: broken_mime check, reject ambiguous MIME
- feat(from_phish): a brand may list several domains (#23)
- feat: separate reject switch for unparseable Date
- change: reject RFC violations by default
- change: use the ambiguous_params defect name
- doc(broken_mime): ambiguous parameters are non-strict RFC 2045
- doc(broken_mime): what makes parameters ambiguous
- doc(broken_mime): ambiguous_params replaces unclosed_quote
- doc(broken_mime): list repeated Content-Disposition

### [2.0.0] - 2026-12-06

- change: convert to ESM, require Node 24+
- change: exports map; no deep imports
- feat: .d.ts generated from JSDoc
- dep: use the @haraka/* libraries
- fix: skip checks when the txn is gone
- fix: wait for the TLD lists to load
- fix: a group in From is unparseable
- fix: trim spaces in required and singular
- fix(direct_to_mx): no Received reports none
- fix(user_agent): drop CRLF from the result
- change(delivered_to): now matches, and rejects
- fix(from_match): null sender fails as null
- fix(from_phish): auth needs domain or subdomain
- fix(from_phish): use the txn's SPF mfrom pass
- fix(from_phish): normalize look-alike brands
- fix(from_phish): ignore phish_targets case
- fix: any FCrDNS name can match
- fix(mailing_list): sanitize logged headers
- doc: use paypal in the phish_targets example

### [1.2.1] - 2026-10-07

- fix(phish): check brands in unparseable From #19
- change: allow some commas in display names #19
- use haraka-utils sanitize()/regexp_escape() #16
- test: refactored against test-fixtures 1.7.0 #15

### [1.2.0] - 2026-05-20

- dep(address-rfc2822) -> @haraka/email-address

### [1.1.3] - 2026-05-20

- revert a 1.2.0 change that snuck by, fixes #12
- fix(phish): escape all dots in domains (was only first)
- fix(phish): verify parse(hdr_from)[0] before dereferencing
- fix: sanitize hdr_from and Date before logging
- fix(date): don't silently pass unparsable dates
- fix(helo): from_match() never matched the HELO host suffix correctly

### [1.1.2] - 2026-05-15

- test: convert runner to node:test
- test: remove unnecessary done callbacks (#8)

### [1.1.0] - 2026-02-06

- feat(from_phish): rewrote, strengthened and expanded
  - previous version searched From for a domain match (eg: paypal.com), which let spammers put all sorts of registered trademarks and well-known names in the From header, so long as they ommitted the TLD.
  - previous version permitted an ENV FROM match, so phishers were welcome to use From: COSTCO <orders@costco.phisher.com> so long as they used the string 'costco.com' anywhere in the Envelope From address.
  - this version searches for Well Known names in the entire From address. If any are found, the From domain must match the well-known entities domain name
  - combined with DMARC authentication (against the From header domain), this should greatly reduce messages that spam the name and user portions of the From header.
  - adds FCrDNS as a form of domain authentication
- deps(all): bumped to latest

### [1.0.6] - 2025-01-30

- deps(eslint): upgrade to v9
- style(prettier): moved config into package.json

### [1.0.5] - 2024-12-10

- deps: bumped versions to latest
- populate [files] in package.json.
- dep: eslint-plugin-haraka -> @haraka/eslint-config
- lint: remove duplicate / stale rules from .eslintrc
- doc: mv Changes.md CHANGELOG.md
- doc(CONTRIBUTORS): added

### [1.0.4] - 2023-12-12

- ci: publish updates, shared test actions
- doc(README): formatting

### [1.0.3] - 2022-06-05

- feat: instead of early exits, skip registering
- feat: add phish test
- feat(from_phish): check against SPF, DKIM, and ENV FROM
- ci: depends on shared haraka GHA workflows
- ci(codeclimate): relax some checks
- doc: fixes for config name

### 1.0.2 - 2020-08-22

- additional test
- updated test to newer JS standards
- don't call tests that aren't enabled in config (performance)

### 1.0.0 - 2020-07-28

- repackaged from Haraka
- added from_phish

[1.0.0]: https://github.com/haraka/haraka-plugin-headers/releases/tag/v1.0.0
[1.0.3]: https://github.com/haraka/haraka-plugin-headers/releases/tag/1.0.3
[1.0.4]: https://github.com/haraka/haraka-plugin-headers/releases/tag/v1.0.4
[1.0.5]: https://github.com/haraka/haraka-plugin-headers/releases/tag/v1.0.5
[1.0.6]: https://github.com/haraka/haraka-plugin-headers/releases/tag/v1.0.6
[1.1.0]: https://github.com/haraka/haraka-plugin-headers/releases/tag/v1.1.0
[1.1.2]: https://github.com/haraka/haraka-plugin-headers/releases/tag/v1.1.2
[1.1.3]: https://github.com/haraka/haraka-plugin-headers/releases/tag/v1.1.3
[1.2.0]: https://github.com/haraka/haraka-plugin-headers/releases/tag/v1.2.0
[1.2.1]: https://github.com/haraka/haraka-plugin-headers/releases/tag/v1.2.1
[2.0.0]: https://github.com/haraka/haraka-plugin-headers/releases/tag/v2.0.0
[2.1.0]: https://github.com/haraka/haraka-plugin-headers/releases/tag/v2.1.0
[2.2.0]: https://github.com/haraka/haraka-plugin-headers/releases/tag/v2.2.0
