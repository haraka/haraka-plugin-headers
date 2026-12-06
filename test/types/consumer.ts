import * as headers from 'haraka-plugin-headers'

const normalized: string = headers.normalize_lookalikes('PayPa|')
const authed: boolean = headers.has_auth_match('example.com', {})
const fcrdns: boolean = headers.has_fcrdns_match('example.com', {})

const hooks: Array<(...args: any[]) => unknown> = [
  headers.register,
  headers.duplicate_singular,
  headers.missing_required,
  headers.invalid_return_path,
  headers.invalid_date,
  headers.user_agent,
  headers.direct_to_mx,
  headers.from_match,
  headers.delivered_to,
  headers.mailing_list,
  headers.from_phish,
]

// @ts-expect-error text is a string
headers.normalize_lookalikes(42)

export { normalized, authed, fcrdns, hooks }
