import http from 'node:http'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'

const state = { port: 0 }
vi.mock('../src/config/runtime.js', () => ({ getRuntimeConfig: () => ({ port: state.port }) }))

const { parseSteps, terminal } = await import('../src/services/trace-terminal.service.js')
const { runAsCaller } = await import('../src/services/trace-caller.service.js')

const seen = []
const bodies = new Map()
let server
beforeAll(async () => {
  server = http.createServer((request, response) => {
    seen.push({ method: request.method, url: request.url, agent: request.headers['user-agent'] })
    const body = bodies.get(request.url.split('?')[0])
    response.statusCode = body ? 200 : 404
    response.setHeader('content-type', 'application/json')
    response.end(JSON.stringify(body || {}))
  })
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  state.port = server.address().port
})
afterAll(() => new Promise((resolve) => server.close(resolve)))

const signal = new AbortController().signal
const withSession = (work) => runAsCaller('owntrace_session=abc', async () => {
  const session = terminal.open('user-1')
  try { return await work(session) } finally { terminal.close(session) }
}, 'user-1')
const run = (session, cmd, arg = '') => terminal.run(session, { cmd, arg }, signal)

describe('parseSteps', () => {
  it('accepts steps, fenced JSON and trims args', () => {
    expect(parseSteps('{"steps":[{"cmd":"curl","arg":" /api/accounts "}]}', 6)).toEqual({ ok: true, steps: [{ cmd: 'curl', arg: '/api/accounts' }] })
    expect(parseSteps('```json\n{"steps":[{"cmd":"pages","arg":""}]}\n```', 6).ok).toBe(true)
  })
  it.each(['not json', '{}', '{"steps":[]}', '{"steps":[{"cmd":"rm","arg":"-rf /"}]}', '{"steps":[{"cmd":"curl","arg":5}]}', '{"steps":[{"cmd":"curl","arg":"x"}],"extra":1}', `{"steps":[{"cmd":"curl","arg":"${'a'.repeat(201)}"}]}`, null, '[]'])('rejects %s', (input) => {
    expect(parseSteps(input, 6).ok).toBe(false)
  })
  it('caps the number of steps per round', () => {
    expect(parseSteps(JSON.stringify({ steps: Array.from({ length: 7 }, () => ({ cmd: 'pages', arg: '' })) }), 6).ok).toBe(false)
  })
})

describe('terminal', () => {
  it('refuses to open without a caller', () => {
    expect(() => terminal.open('user-1')).toThrow(expect.objectContaining({ code: 'TRACE_API_UNAVAILABLE' }))
  })
  it('sends one plain GET request', async () => {
    bodies.set('/api/privacy-health', { score: 90 })
    seen.length = 0
    await withSession(async (session) => { await run(session, 'curl', 'http://localhost/api/privacy-health') })
    expect(seen[0].method).toBe('GET')
  })
  it('runs get against the server itself and records facts, sources and grounding', async () => {
    bodies.set('/api/accounts', { accounts: [{ id: 'a1', serviceName: 'Alpha' }], pagination: { total: 1, page: 1, pages: 1 } })
    seen.length = 0
    await withSession(async (session) => {
      const result = await run(session, 'curl', 'http://localhost/api/accounts?search=alpha')
      expect(JSON.parse(result.output).pagination.total).toBe(1)
      expect(session.gets).toBe(1)
      expect(session.facts[0]).toMatchObject({ tool: 'get', query: '/api/accounts?search=alpha' })
      expect(session.facts[0].resultSummary[0]).toMatchObject({ resource: 'accounts', totalRecords: 1 })
      expect(session.grounding[0]).toMatchObject({ tool: 'get' })
      expect(session.sources[0].action).toEqual({ type: 'navigate_to_page', page: 'accounts' })
    })
    expect(seen.map(({ method, url }) => ({ method, url }))).toEqual([{ method: 'GET', url: '/api/accounts?search=alpha' }])
  })
  it('turns a blocked or unknown path into a recoverable message, never a request', async () => {
    seen.length = 0
    await withSession(async (session) => {
      await expect(run(session, 'curl', 'http://localhost/api/auth/session')).rejects.toMatchObject({ code: 'INVALID_TRACE_TOOL', statusCode: 400 })
      await expect(run(session, 'curl', 'http://localhost/api/accounts/aaaaaaaaaaaaaaaaaaaaaaaa')).rejects.toMatchObject({ code: 'INVALID_TRACE_TOOL' })
    })
    expect(seen.filter((item) => item.url.startsWith('/api/auth'))).toEqual([])
  })
  it('exposes page structure for the autopilot', async () => {
    await withSession(async (session) => {
      expect((await run(session, 'pages')).output).toContain('accounts:')
      expect(JSON.parse((await run(session, 'page', 'subscriptions')).output)).toMatchObject({ page: 'subscriptions', data: ['/api/subscriptions'] })
      await expect(run(session, 'page', 'nope')).rejects.toMatchObject({ code: 'INVALID_TRACE_TOOL' })
    })
  })
  it('will not answer before reading data, unless the turn declares itself general', async () => {
    await withSession(async (session) => {
      await expect(run(session, 'answer')).rejects.toMatchObject({ code: 'INVALID_TRACE_TOOL' })
      await run(session, 'general')
      await expect(run(session, 'answer')).resolves.toMatchObject({ finish: 'answer' })
    })
    bodies.set('/api/privacy-health', { score: 80 })
    await withSession(async (session) => {
      await run(session, 'curl', 'http://localhost/api/privacy-health')
      await expect(run(session, 'answer')).resolves.toMatchObject({ finish: 'answer' })
    })
  })
  it('only renders when saved-mail results exist, and keeps the mail query', async () => {
    bodies.set('/api/top-k/groups', { insights: [], counts: { messages: 0 }, pagination: { total: 0 } })
    await withSession(async (session) => {
      await expect(run(session, 'render')).rejects.toMatchObject({ code: 'INVALID_TRACE_TOOL' })
      await run(session, 'curl', 'http://localhost/api/top-k/groups?category=jobs&kind=applications&search=acme')
      expect(session.mailResults[0].query).toEqual({ category: 'jobs', kind: 'applications', status: '', search: 'acme', page: 1 })
      expect(session.grounding[0].tool).toBe('query_mail_insights')
      await expect(run(session, 'render')).resolves.toMatchObject({ finish: 'render' })
    })
  })
  it('show opens and highlights the first match, or says there is nothing to show', async () => {
    bodies.set('/api/subscriptions', { subscriptions: [{ id: 'aaaaaaaaaaaaaaaaaaaaaaaa', serviceName: 'Duolingo' }], pagination: { total: 1 } })
    bodies.set('/api/accounts', { accounts: [], pagination: { total: 0 } })
    bodies.set('/api/top-k/groups', { insights: [{ id: 'i1', company: { name: 'IBM' } }], pagination: { total: 3 }, counts: {} })
    seen.length = 0
    await withSession(async (session) => {
      expect(await run(session, 'show', 'accounts nonesuch')).toEqual({ output: 'nothing to show: no accounts matching "nonesuch"', finish: 'answer' })
      expect(session.actions).toEqual([])
      expect(await run(session, 'show', 'jobs IBM')).toEqual({ output: 'showing 3 jobs matching "IBM"', finish: 'answer' })
      expect(session.mailResults[0].query.search).toBe('IBM')
      await expect(run(session, 'show', 'sandwiches')).rejects.toMatchObject({ code: 'INVALID_TRACE_TOOL' })
      expect(session.gets).toBe(2)
    })
    expect(seen.map((item) => item.url)).toContain('/api/accounts?limit=1&search=nonesuch')
  })
  it('validates open and calc arguments', async () => {
    await withSession(async (session) => {
      await expect(run(session, 'open', 'rm -rf')).rejects.toMatchObject({ code: 'INVALID_TRACE_TOOL' })
      await expect(run(session, 'open', 'account nothex')).rejects.toBeTruthy()
      await expect(run(session, 'calc', 'sum 1 two')).rejects.toMatchObject({ code: 'INVALID_TRACE_TOOL' })
      await expect(run(session, 'calc', 'divide 1 0')).rejects.toBeTruthy()
      expect(JSON.parse((await run(session, 'calc', 'sum 1 2 3')).output).result).toBe(6)
      expect((await run(session, 'open', 'accounts')).output).toBe('opened')
      expect(session.actions).toEqual([{ type: 'navigate_to_page', page: 'accounts' }])
    })
  })
  it('runs one session\'s commands in order even when queued together', async () => {
    bodies.set('/api/accounts', { accounts: [], pagination: { total: 0 } })
    bodies.set('/api/subscriptions', { subscriptions: [], pagination: { total: 0 } })
    seen.length = 0
    await withSession(async (session) => {
      await Promise.all([run(session, 'curl', 'http://localhost/api/accounts'), run(session, 'curl', 'http://localhost/api/subscriptions'), run(session, 'curl', 'http://localhost/api/accounts?page=2')])
    })
    expect(seen.map((item) => item.url)).toEqual(['/api/accounts', '/api/subscriptions', '/api/accounts?page=2'])
  })
  it('keeps sessions isolated and counts open ones on the single terminal', async () => {
    const before = terminal.sessions
    await withSession(async (first) => withSession(async (second) => {
      expect(terminal.sessions).toBe(before + 2)
      first.gets = 5
      expect(second.gets).toBe(0)
    }))
    expect(terminal.sessions).toBe(before)
  })
})
