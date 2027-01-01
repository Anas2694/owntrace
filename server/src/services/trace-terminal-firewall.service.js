import AppError from '../utils/app-error.js'
import { logEvent } from '../utils/logger.js'
import { INNER_HEADER, innerSecret } from './trace-caller.service.js'

export const METHOD = 'GET'
export const TIMEOUT_MS = 8000
export const MAX_BODY_CHARS = 1_000_000
export const MAX_ANSWER_CHARS = 12_000
const MAX_CALLS_PER_TURN = 12
const MAX_CHARS_PER_TURN = 40_000
const BASE = 'http://trace.invalid'
const ID = '[a-f0-9]{24}'

const routes = [
  [new RegExp(`^/api/accounts(?:/summary|/${ID})?$`), 'accounts', 'accounts'],
  [/^\/api\/account-actions(?:\/summary)?$/, 'actions', 'privacy-inbox'],
  [/^\/api\/subscriptions$/, 'subscriptions', 'subscriptions'],
  [new RegExp(`^/api/orders(?:/status|/${ID})?$`), 'orders', 'orders'],
  [/^\/api\/search$/, 'search', 'dashboard'],
  [/^\/api\/privacy-health$/, 'health', 'privacy-health'],
  [/^\/api\/(?:breaches|exposures)$/, 'security', 'breaches'],
  [/^\/api\/top-k\/groups$/, 'mail', 'top-k'],
  [/^\/api\/(?:google|microsoft)\/(?:connection|sync)$/, 'status', 'connect'],
]
const word = (value) => /^[\w-]{1,40}$/.test(value)
const queryRules = {
  page: (value) => /^\d{1,5}$/.test(value) && Number(value) >= 1 && Number(value) <= 10000,
  limit: (value) => /^\d{1,2}$/.test(value) && Number(value) >= 1 && Number(value) <= 50,
  search: (value) => value.length <= 80 && !/[\u0000-\u001f]/.test(value),
  status: word, category: word, kind: word, type: word,
  breachPage: (value) => /^\d{1,5}$/.test(value) && Number(value) >= 1, breachLimit: (value) => /^\d{1,2}$/.test(value) && Number(value) >= 1 && Number(value) <= 50,
  signalPage: (value) => /^\d{1,5}$/.test(value) && Number(value) >= 1, signalLimit: (value) => /^\d{1,2}$/.test(value) && Number(value) >= 1 && Number(value) <= 50,
}
const sensitiveKey = /token|secret|passw|cookie|authoriz|api[-_]?key|credential|encrypt|cipher|session|csrf|jwt|hash|salt|signature/i
const sensitiveValue = /eyJ[\w-]{8,}\.[\w-]{8,}\.[\w-]{8,}|\bBearer\s+[\w.~+/=-]{16,}|\b[a-f0-9]{40,}\b|\bAKIA[0-9A-Z]{16}\b|\bsk-[\w-]{20,}/i
const outboundHeaders = new Set(['cookie', 'accept', INNER_HEADER])

let sink = logEvent
export const setTerminalAuditSink = (next) => { sink = next ?? logEvent }

const refuse = (reason, caller, extra = {}) => {
  if (caller) sink('warn', 'trace_terminal', { verdict: 'deny', reason, userId: caller.userId ?? null, ...extra })
  return new AppError('Invalid TRACE api_get path.', 400, 'INVALID_TRACE_TOOL')
}

export function inspectPath(input, caller) {
  if (typeof input !== 'string' || input.length > 200 || /[\\#\u0000-\u001f]/.test(input)) throw refuse('malformed', caller)
  let url
  try { url = new URL(input, BASE) } catch { throw refuse('unparseable', caller) }
  if (url.origin !== BASE || url.username || url.password) throw refuse('foreign_origin', caller)
  const route = routes.find(([pattern]) => pattern.test(url.pathname))
  if (!route) throw refuse('path_not_allowed', caller, { path: url.pathname.slice(0, 80) })
  const query = new URLSearchParams()
  for (const [key, value] of [...url.searchParams].sort(([left], [right]) => (left < right ? -1 : left > right ? 1 : 0))) {
    if (query.has(key) || !queryRules[key]?.(value)) throw refuse('query_not_allowed', caller, { path: url.pathname, key: key.slice(0, 20) })
    query.set(key, value)
  }
  const text = query.toString()
  return { family: route[1], page: route[2], route: url.pathname, path: text ? `${url.pathname}?${text}` : url.pathname }
}

const FORBIDDEN_TEXT = /[;|<>$`"'\\(){}!\u0000-\u001f]/
const ALLOWED_FLAGS = new Set(['-s', '-S', '-sS', '--silent'])
const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]'])

export function parseCurl(commandLine, caller) {
  const text = String(commandLine ?? '').trim()
  if (text.length > 240 || FORBIDDEN_TEXT.test(text)) throw refuse('forbidden_characters', caller)
  const words = text.split(/\s+/).filter(Boolean)
  if (words[0] === 'curl') words.shift()
  const flags = words.filter((word) => word.startsWith('-'))
  const addresses = words.filter((word) => !word.startsWith('-'))
  if (flags.some((flag) => !ALLOWED_FLAGS.has(flag)) || addresses.length !== 1) throw refuse('curl_flags_or_address', caller)
  let address
  try { address = new URL(addresses[0], BASE) } catch { throw refuse('unparseable', caller) }
  const isLocal = address.origin === BASE || (address.protocol === 'http:' && LOCAL_HOSTS.has(address.hostname))
  if (!isLocal || address.username || address.password) throw refuse('not_local', caller)
  return inspectPath(`${address.pathname}${address.search}`, caller)
}

export function chargeCall(caller) {
  if (caller.spent.calls >= MAX_CALLS_PER_TURN) throw refuse('call_budget', caller)
  caller.spent.calls += 1
}

export function chargeChars(caller, count) {
  caller.spent.chars += count
  if (caller.spent.chars > MAX_CHARS_PER_TURN) throw refuse('size_budget', caller)
}

export function buildHeaders(cookie) {
  if (/[\r\n]/.test(cookie)) throw new AppError('Blocked outbound header.', 500, 'TRACE_API_UNAVAILABLE')
  const headers = { cookie, accept: 'application/json', [INNER_HEADER]: innerSecret() }
  if (Object.keys(headers).some((name) => !outboundHeaders.has(name))) throw new AppError('Blocked outbound header.', 500, 'TRACE_API_UNAVAILABLE')
  return headers
}

export function screenResponse(status, contentType) {
  if ([400, 404, 422].includes(status)) return 'recoverable'
  if (status < 200 || status > 299) return status === 401 ? 'unauthenticated' : 'unavailable'
  return contentType?.includes('application/json') ? 'ok' : 'unavailable'
}

export function scrub(value, depth = 0) {
  if (depth > 12) return undefined
  if (Array.isArray(value)) return value.map((item) => scrub(item, depth + 1))
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.entries(value).filter(([key]) => !sensitiveKey.test(key)).map(([key, item]) => [key, scrub(item, depth + 1)]))
  }
  return typeof value === 'string' && sensitiveValue.test(value) ? '[redacted]' : value
}

export function audit(caller, target, outcome) {
  sink('info', 'trace_terminal', { verdict: 'allow', userId: caller?.userId ?? null, method: METHOD, route: target.route, queryKeys: Object.keys(Object.fromEntries(new URLSearchParams(target.path.split('?')[1] || ''))), ...outcome })
}
