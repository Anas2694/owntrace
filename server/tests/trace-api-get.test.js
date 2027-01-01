import http from 'node:http'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'

const state = { port: 0 }
vi.mock('../src/config/runtime.js', () => ({ getRuntimeConfig: () => ({ port: state.port }) }))

const { apiGet, compact, parseApiGetPath } = await import('../src/services/trace-api-get.service.js')
const { INNER_HEADER, innerSecret, isInnerCall, runAsCaller } = await import('../src/services/trace-caller.service.js')

const seen = []
let server
const handlers = new Map()

beforeAll(async () => {
  server = http.createServer((request, response) => {
    seen.push({ url: request.url, headers: request.headers })
    const handler = handlers.get(request.url.split('?')[0]) || ((_req, res) => { res.statusCode = 404; res.end('{}') })
    handler(request, response)
  })
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  state.port = server.address().port
})
afterAll(() => new Promise((resolve) => server.close(resolve)))

const json = (body, status = 200) => (_request, response) => { response.statusCode = status; response.setHeader('content-type', 'application/json'); response.end(JSON.stringify(body)) }
const asUser = (work) => runAsCaller('owntrace_session=abc', work)

describe('parseApiGetPath', () => {
  it('accepts allow-listed paths and normalises the query order', () => {
    expect(parseApiGetPath('/api/accounts?search=netflix&page=2')).toMatchObject({ family: 'accounts', path: '/api/accounts?page=2&search=netflix' })
    expect(parseApiGetPath('/api/accounts/summary').family).toBe('accounts')
    expect(parseApiGetPath('/api/orders/status').family).toBe('orders')
    expect(parseApiGetPath('/api/privacy-health').page).toBe('privacy-health')
    expect(parseApiGetPath('/api/breaches').family).toBe('security')
    expect(parseApiGetPath('/api/top-k/groups?category=jobs&kind=applications').family).toBe('mail')
    expect(parseApiGetPath('/api/google/sync').page).toBe('connect')
  })
  it.each([
    '/api/auth/session', '/api/trace/conversations', '/api/accounts/../auth/session', '/api/accounts/%2e%2e/auth',
    '//evil.example/api/accounts', 'http://evil.example/api/accounts', '/api/accounts/abc', '/api/breaches/check', '/api/google/oauth/start', '/api/google/oauth/callback', '/api/privacy-requests', '/api/notifications', '/api/top-k', '/api/top-k/consent', '/api/microsoft/subscriptions',
    '/api/accounts?page=0', '/api/accounts?page=1&page=2', '/api/accounts?limit=500', '/api/accounts?token=x',
    '/api/accounts#x', '/api/accounts\\..\\x', '/api/accounts\n', `/api/accounts?search=${'a'.repeat(81)}`, 42, null, undefined,
  ])('rejects %s', (input) => {
    expect(() => parseApiGetPath(input)).toThrow(expect.objectContaining({ code: 'INVALID_TRACE_TOOL' }))
  })
})

describe('compact', () => {
  it('drops nulls and blanks but keeps empty arrays, zeros and false', () => {
    expect(compact({ a: null, b: '', c: [], d: 0, e: false, __v: 1, f: { g: null } })).toEqual({ c: [], d: 0, e: false, f: {} })
  })
  it('keeps totals while capping arrays and long text', () => {
    const out = compact({ accounts: Array.from({ length: 20 }, (_, i) => ({ id: i, note: 'x'.repeat(500) })), pagination: { total: 20 } })
    expect(out.accounts).toHaveLength(9)
    expect(out.accounts.at(-1)).toMatchObject({ omitted: 12 })
    expect(out.accounts[0].note.length).toBe(241)
    expect(out.pagination.total).toBe(20)
  })
})

describe('apiGet', () => {
  it('forwards only the caller cookie plus the inner secret, never anything from the model', async () => {
    handlers.set('/api/accounts', json({ accounts: [{ id: '1' }], pagination: { total: 1 } }))
    seen.length = 0
    const result = await asUser(() => apiGet('/api/accounts?search=x'))
    expect(result.data.pagination.total).toBe(1)
    expect(seen).toHaveLength(1)
    expect(seen[0].headers.cookie).toBe('owntrace_session=abc')
    expect(seen[0].headers[INNER_HEADER]).toBe(innerSecret())
    expect(seen[0].headers.authorization).toBeUndefined()
  })
  it('shares one request between identical parallel calls and reuses it within the turn', async () => {
    handlers.set('/api/subscriptions', json({ subscriptions: [] }))
    seen.length = 0
    await asUser(async () => {
      await Promise.all([apiGet('/api/subscriptions?page=1&limit=12'), apiGet('/api/subscriptions?limit=12&page=1')])
      await apiGet('/api/subscriptions?page=1&limit=12')
    })
    expect(seen).toHaveLength(1)
  })
  it('does not share cache between two turns or two users', async () => {
    handlers.set('/api/privacy-health', json({ score: 80 }))
    seen.length = 0
    await runAsCaller('owntrace_session=one', () => apiGet('/api/privacy-health'))
    await runAsCaller('owntrace_session=two', () => apiGet('/api/privacy-health'))
    expect(seen.map((item) => item.headers.cookie)).toEqual(['owntrace_session=one', 'owntrace_session=two'])
  })
  it('does not cache failures', async () => {
    let calls = 0
    handlers.set('/api/orders/status', (_request, response) => { calls += 1; json(calls === 1 ? {} : { ok: true }, calls === 1 ? 500 : 200)(_request, response) })
    await asUser(async () => {
      await expect(apiGet('/api/orders/status')).rejects.toMatchObject({ code: 'TRACE_API_UNAVAILABLE' })
      await expect(apiGet('/api/orders/status')).resolves.toMatchObject({ data: { ok: true } })
    })
  })
  it('separates recoverable 4xx from unavailable', async () => {
    handlers.set('/api/accounts/summary', json({}, 401))
    await expect(asUser(() => apiGet('/api/accounts/summary'))).rejects.toMatchObject({ code: 'TRACE_API_UNAVAILABLE', statusCode: 401 })
    handlers.set('/api/account-actions', json({}, 422))
    await expect(asUser(() => apiGet('/api/account-actions'))).rejects.toMatchObject({ code: 'INVALID_TRACE_TOOL' })
    handlers.set('/api/accounts/aaaaaaaaaaaaaaaaaaaaaaaa', json({}, 404))
    await expect(asUser(() => apiGet('/api/accounts/aaaaaaaaaaaaaaaaaaaaaaaa'))).rejects.toMatchObject({ code: 'INVALID_TRACE_TOOL' })
  })
  it('refuses redirects, non-JSON bodies and oversized answers', async () => {
    handlers.set('/api/accounts', (_request, response) => { response.statusCode = 302; response.setHeader('location', 'http://evil.example/'); response.end() })
    await expect(asUser(() => apiGet('/api/accounts'))).rejects.toMatchObject({ code: 'TRACE_API_UNAVAILABLE' })
    handlers.set('/api/privacy-health', (_request, response) => { response.setHeader('content-type', 'text/html'); response.end('<p>x</p>') })
    await expect(asUser(() => apiGet('/api/privacy-health'))).rejects.toMatchObject({ code: 'TRACE_API_UNAVAILABLE' })
    handlers.set('/api/subscriptions', json({ items: Array.from({ length: 8 }, () => Object.fromEntries(Array.from({ length: 60 }, (_, i) => [`k${i}`, 'v'.repeat(200)]))) }))
    await expect(asUser(() => apiGet('/api/subscriptions'))).rejects.toMatchObject({ code: 'INVALID_TRACE_TOOL' })
  })
  it('fails closed when there is no caller or the server is unreachable', async () => {
    await expect(apiGet('/api/accounts')).rejects.toMatchObject({ code: 'TRACE_API_UNAVAILABLE' })
    const closed = state.port
    state.port = 1
    await expect(asUser(() => apiGet('/api/accounts'))).rejects.toMatchObject({ code: 'TRACE_API_UNAVAILABLE' })
    state.port = closed
  })
})

describe('isInnerCall', () => {
  const fake = (header, address = '127.0.0.1') => ({ get: () => header, socket: { remoteAddress: address } })
  it('accepts the secret from loopback only', () => {
    expect(isInnerCall(fake(innerSecret()))).toBe(true)
    expect(isInnerCall(fake(innerSecret(), '::ffff:127.0.0.1'))).toBe(true)
    expect(isInnerCall(fake(innerSecret(), '203.0.113.9'))).toBe(false)
    expect(isInnerCall(fake('x'.repeat(64)))).toBe(false)
    expect(isInnerCall(fake(undefined))).toBe(false)
  })
})

const { parseCurl, scrub, setTerminalAuditSink } = await import('../src/services/trace-terminal-firewall.service.js')

describe('terminal firewall', () => {
  it('scrubs credential-like keys and values before the model sees them', () => {
    const jwt = 'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjM0NTY3ODkwIn0.abcdefghijklmnopqrstuvwxyz'
    expect(scrub({ id: 'a1', serviceName: 'Netflix', accessToken: 'x', nested: { refreshToken: 'y', messageIdHash: 'z', total: 0 }, note: jwt, line: 'Bearer abcdefghijklmnop12345678', fine: 'user@example.com', list: [{ csrfToken: 'q', keep: true }] }))
      .toEqual({ id: 'a1', serviceName: 'Netflix', nested: { total: 0 }, note: '[redacted]', line: '[redacted]', fine: 'user@example.com', list: [{ keep: true }] })
  })
  it('sends only GET with exactly the cookie, accept and inner header', async () => {
    handlers.set('/api/accounts', json({ accounts: [] }))
    seen.length = 0
    const methods = []
    server.once('request', (incoming) => methods.push(incoming.method))
    await asUser(() => apiGet('/api/accounts?page=3'))
    expect(methods).toEqual(['GET'])
    const names = Object.keys(seen[0].headers).filter((name) => !['host', 'connection', 'user-agent', 'accept-language', 'sec-fetch-mode', 'accept-encoding'].includes(name)).sort()
    expect(names).toEqual(['accept', 'cookie', INNER_HEADER].sort())
  })
  it('redacts secrets inside a live response', async () => {
    handlers.set('/api/accounts', json({ accounts: [{ id: '1', serviceName: 'Alpha', accessToken: 'leak', encryptedRefreshToken: 'leak2' }], pagination: { total: 1 } }))
    const result = await asUser(() => apiGet('/api/accounts?page=4'))
    expect(JSON.stringify(result.data)).not.toContain('leak')
    expect(result.data.accounts[0]).toEqual({ id: '1', serviceName: 'Alpha' })
  })
  it('allows 12 distinct upstream calls per turn, ignores cache hits, then refuses', async () => {
    handlers.set('/api/accounts', json({ accounts: [] }))
    seen.length = 0
    await asUser(async () => {
      for (let page = 1; page <= 12; page += 1) await apiGet(`/api/accounts?page=${page}`)
      await apiGet('/api/accounts?page=1')
      await expect(apiGet('/api/accounts?page=13')).rejects.toMatchObject({ code: 'INVALID_TRACE_TOOL' })
    })
    expect(seen).toHaveLength(12)
  })
  it('audits allow and deny without cookies, secrets, query values or response content', async () => {
    const events = []
    setTerminalAuditSink((level, event, details) => events.push({ level, event, ...details }))
    handlers.set('/api/accounts', json({ accounts: [{ id: 'secret-row' }] }))
    await runAsCaller('owntrace_session=topsecret', async () => {
      await apiGet('/api/accounts?search=my-private-term')
      await expect(apiGet('/api/auth/session')).rejects.toBeTruthy()
      await expect(apiGet('/api/accounts?token=abc')).rejects.toBeTruthy()
    }, 'user-1')
    setTerminalAuditSink(null)
    expect(events.map((item) => [item.verdict, item.reason ?? item.outcome])).toEqual([['allow', 'ok'], ['deny', 'path_not_allowed'], ['deny', 'query_not_allowed']])
    expect(events.every((item) => item.userId === 'user-1')).toBe(true)
    const text = JSON.stringify(events)
    for (const forbidden of ['topsecret', 'my-private-term', 'secret-row', 'abc']) expect(text).not.toContain(forbidden)
    expect(events[0]).toMatchObject({ method: 'GET', route: '/api/accounts', queryKeys: ['search'], status: 200 })
  })
  it('stays silent on the coverage pre-check, which has no caller', () => {
    const events = []
    setTerminalAuditSink((...args) => events.push(args))
    expect(() => parseApiGetPath('/api/auth/session')).toThrow()
    setTerminalAuditSink(null)
    expect(events).toEqual([])
  })
})

describe('curl command firewall', () => {
  it.each([
    ['curl http://localhost:5000/api/accounts?search=spot', '/api/accounts?search=spot'],
    ['curl -s http://127.0.0.1/api/subscriptions?limit=1', '/api/subscriptions?limit=1'],
    ['curl -sS http://[::1]:3000/api/privacy-health', '/api/privacy-health'],
    ['http://localhost/api/breaches', '/api/breaches'],
    ['/api/orders', '/api/orders'],
  ])('accepts %s', (line, path) => {
    expect(parseCurl(line, null).path).toBe(path)
  })

  it.each([
    'curl -X POST http://localhost/api/accounts',
    'curl --request DELETE http://localhost/api/accounts',
    'curl -H "x-user: other" http://localhost/api/accounts',
    'curl -o out.txt http://localhost/api/accounts',
    'curl -L http://localhost/api/accounts',
    'curl -d a=b http://localhost/api/accounts',
    'curl http://localhost/api/accounts; rm -rf /',
    'curl http://localhost/api/accounts | sh',
    'curl http://localhost/api/accounts && curl http://localhost/api/orders',
    'curl http://localhost/api/accounts$(whoami)',
    'curl http://localhost/api/accounts`id`',
    'curl http://localhost/api/accounts > file',
    'curl https://localhost/api/accounts',
    'curl http://evil.example/api/accounts',
    'curl http://localhost@evil.example/api/accounts',
    'curl http://localhost/api/auth/session',
    'curl http://localhost/api/accounts http://localhost/api/orders',
    'curl',
    'wget http://localhost/api/accounts',
    'curl file:///etc/passwd',
  ])('refuses %s', (line) => {
    expect(() => parseCurl(line, null)).toThrow(expect.objectContaining({ code: 'INVALID_TRACE_TOOL' }))
  })
})
