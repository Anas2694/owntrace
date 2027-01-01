import { readFileSync } from 'node:fs'
import { afterEach, describe, expect, it, vi } from 'vitest'
import edgeOnly from '../src/middleware/edge-only.middleware.js'
import { INNER_HEADER, innerSecret } from '../src/services/trace-caller.service.js'

const base64 = (buffer) => Buffer.from(buffer).toString('base64')
async function identity() {
  const pair = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits'])
  return { shown: base64(await crypto.subtle.exportKey('raw', pair.publicKey)), hidden: base64(await crypto.subtle.exportKey('pkcs8', pair.privateKey)) }
}
const [origin, edge, stranger] = await Promise.all([identity(), identity(), identity()])
const source = readFileSync(new URL('../../edge/owntrace-worker.js', import.meta.url), 'utf8').replace('export default', 'return')
async function proofFrom(env) {
  let proof
  const worker = new Function('fetch', source)(async (request) => { proof = request.headers.get('x-edge-proof'); return new Response('') })
  await worker.fetch(new Request('https://site.test/api/accounts'), { ORIGIN: 'origin.test', ...env })
  return proof
}
async function answer(headers, remoteAddress = '127.0.0.1') {
  const next = vi.fn()
  await edgeOnly({ path: '/api/accounts', get: (name) => headers[name], socket: { remoteAddress } }, {}, next)
  return next.mock.calls[0][0]?.code ?? 'served'
}
function onLambda() {
  vi.stubEnv('AWS_LAMBDA_FUNCTION_NAME', 'owntrace-web')
  vi.stubEnv('ORIGIN_PRIVATE', origin.hidden)
  vi.stubEnv('EDGE_PUBLIC', edge.shown)
}
afterEach(() => vi.unstubAllEnvs())

describe('only the OwnTrace Worker is served', () => {
  it('serves the Worker', async () => {
    onLambda()
    expect(await answer({ 'x-edge-proof': await proofFrom({ EDGE_PRIVATE: edge.hidden, ORIGIN_PUBLIC: origin.shown }) })).toBe('served')
  })
  it('refuses no proof, a broken proof and a stranger', async () => {
    onLambda()
    expect(await answer({})).toBe('EDGE_REQUIRED')
    expect(await answer({ 'x-edge-proof': 'a.b' })).toBe('EDGE_REQUIRED')
    expect(await answer({ 'x-edge-proof': await proofFrom({ EDGE_PRIVATE: stranger.hidden, ORIGIN_PUBLIC: origin.shown }) })).toBe('EDGE_REQUIRED')
  })
  it('refuses everyone when the server has no identity', async () => {
    onLambda()
    const proof = await proofFrom({ EDGE_PRIVATE: edge.hidden, ORIGIN_PUBLIC: origin.shown })
    vi.stubEnv('ORIGIN_PRIVATE', '')
    expect(await answer({ 'x-edge-proof': proof })).toBe('EDGE_REQUIRED')
  })
  it('serves the calls TRACE makes to its own server, and only from inside', async () => {
    onLambda()
    expect(await answer({ [INNER_HEADER]: innerSecret() })).toBe('served')
    expect(await answer({ [INNER_HEADER]: innerSecret() }, '8.8.8.8')).toBe('EDGE_REQUIRED')
  })
})
