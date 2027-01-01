import http from 'node:http'
import request from 'supertest'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'

const state = { port: 0 }
vi.mock('../src/config/runtime.js', async (original) => {
  const actual = await original()
  return { ...actual, getRuntimeConfig: () => ({ ...actual.getRuntimeConfig(), port: state.port }) }
})

const { default: app } = await import('../src/app.js')
const { default: Account } = await import('../src/models/account.model.js')
const { default: User } = await import('../src/models/user.model.js')
const { apiGet } = await import('../src/services/trace-api-get.service.js')
const { runAsCaller } = await import('../src/services/trace-caller.service.js')

let server
beforeAll(async () => {
  server = http.createServer(app)
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  state.port = server.address().port
})
afterAll(() => new Promise((resolve) => { server.closeAllConnections?.(); server.close(resolve) }))

async function register(email, serviceName) {
  const agent = request.agent(app)
  const result = await agent.post('/api/auth/register').send({ email, password: 'inner call password strong', name: 'Inner' }).expect(201)
  const id = result.body.user.id
  await User.updateOne({ _id: id }, { onboardingStatus: 'COMPLETED' })
  const cookie = result.headers['set-cookie'].map((item) => item.split(';')[0]).join('; ')
  await Account.create({ userId: id, serviceName, serviceDomain: `${serviceName.toLowerCase()}.example`, primaryDomain: `${serviceName.toLowerCase()}.example`, serviceKey: serviceName.toLowerCase(), ownershipEvidenceCount: 1, lastEvaluatedAt: new Date(), confidenceLevel: 'CONFIRMED', confidenceScore: 90, dormantReason: 'Recent.', dormantStatus: 'ACTIVE', evidenceClasses: ['ACCOUNT_VERIFICATION'], evidenceCount: 1, firstSeenAt: new Date(), lastSeenAt: new Date(), source: 'GMAIL', providers: ['GMAIL'] })
  return { id, cookie }
}

describe('api_get through the real app', () => {
  it('returns each caller only their own records, using their own session cookie', async () => {
    const a = await register('inner-a@example.com', 'Alpha')
    const b = await register('inner-b@example.com', 'Bravo')
    const mine = await runAsCaller(a.cookie, () => apiGet('/api/accounts'))
    const theirs = await runAsCaller(b.cookie, () => apiGet('/api/accounts'))
    expect(JSON.stringify(mine.data)).toContain('Alpha')
    expect(JSON.stringify(mine.data)).not.toContain('Bravo')
    expect(JSON.stringify(theirs.data)).toContain('Bravo')
    expect(JSON.stringify(theirs.data)).not.toContain('Alpha')
  })
  it('fails when the session is invalid or revoked', async () => {
    await expect(runAsCaller('owntrace_session=garbage', () => apiGet('/api/accounts'))).rejects.toMatchObject({ code: 'TRACE_API_UNAVAILABLE', statusCode: 401 })
  })
  it('cannot reach routes outside the allow-list even with a valid session', async () => {
    const a = await register('inner-c@example.com', 'Charlie')
    await expect(runAsCaller(a.cookie, () => apiGet('/api/auth/session'))).rejects.toMatchObject({ code: 'INVALID_TRACE_TOOL' })
  })
})
