import { AsyncLocalStorage } from 'node:async_hooks'
import { createHash, randomBytes, timingSafeEqual } from 'node:crypto'

const store = new AsyncLocalStorage()
const sharedToken = process.env.TRACE_SERVICE_TOKEN?.trim()
const secret = sharedToken && sharedToken.length >= 32 ? createHash('sha256').update(`${sharedToken}:trace-inner`).digest('hex') : randomBytes(32).toString('hex')
const privateAddress = /^(?:::ffff:)?(?:127\.|10\.|192\.168\.|172\.(?:1[6-9]|2\d|3[01])\.)|^::1$/

export const INNER_HEADER = 'x-trace-inner'
export const innerSecret = () => secret
export const runAsCaller = (cookie, work, userId = null) => store.run({ cookie, userId, cache: new Map(), spent: { calls: 0, chars: 0 } }, work)
export const callerState = () => store.getStore()

export function isInnerCall(request) {
  const given = request.get(INNER_HEADER)
  if (!given || given.length !== secret.length || !privateAddress.test(request.socket?.remoteAddress || '')) return false
  return timingSafeEqual(Buffer.from(given), Buffer.from(secret))
}
