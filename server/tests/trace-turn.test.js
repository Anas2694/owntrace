import http from 'node:http'
import request from 'supertest'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

const state = { port: 0 }
vi.mock('../src/config/runtime.js', async (original) => {
  const actual = await original()
  return { ...actual, getRuntimeConfig: () => ({ ...actual.getRuntimeConfig(), port: state.port }) }
})
const { default: app } = await import('../src/app.js')
const { default: Account } = await import('../src/models/account.model.js')
const { default: User } = await import('../src/models/user.model.js')

const realFetch = globalThis.fetch
let server
beforeAll(async () => {
  server = http.createServer(app)
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  state.port = server.address().port
})
afterAll(() => new Promise((resolve) => { server.closeAllConnections(); server.close(resolve) }))
beforeEach(() => { vi.stubEnv('TRACE_PROVIDER', 'inception'); vi.stubEnv('INCEPTION_API_KEY', 'test-key') })
afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs() })

const isInner = (url) => String(url).startsWith('http://127.0.0.1')
const steps = (...list) => JSON.stringify({ steps: list.map(([cmd, arg = '']) => ({ cmd, arg })) })
function script(replies, inner = realFetch) {
  const sent = []
  vi.stubGlobal('fetch', async (url, options) => {
    if (isInner(url)) return inner(url, options)
    sent.push(options.body)
    return new Response(JSON.stringify({ choices: [{ message: { role: 'assistant', content: replies[Math.min(sent.length, replies.length) - 1] } }] }))
  })
  return sent
}
async function person(email, serviceName) {
  const agent = request.agent(app)
  const { body } = await agent.post('/api/auth/register').send({ name: 'Turn tester', email, password: 'a secure turn password' }).expect(201)
  const id = body.user.id
  await User.updateOne({ _id: id }, { onboardingStatus: 'COMPLETED' })
  await agent.put('/api/trace/consent').send({ enabled: true }).expect(200)
  const account = await Account.create({ userId: id, serviceKey: serviceName, serviceName, primaryDomain: `${serviceName}.com`, confidenceScore: 80, confidenceLevel: 'LIKELY', evidenceCount: 1, ownershipEvidenceCount: 1, firstSeenAt: new Date(), lastSeenAt: new Date(), lastEvaluatedAt: new Date(), dormantReason: 'Recent.', dormantStatus: 'ACTIVE', evidenceClasses: ['ACCOUNT_VERIFICATION'], source: 'GMAIL', providers: ['GMAIL'] })
  const { body: created } = await agent.post('/api/trace/conversations').send({}).expect(201)
  const ask = (content) => agent.post(`/api/trace/conversations/${created.conversation.id}/messages`).send({ content })
  return { agent, account, ask }
}

describe('a TRACE turn', () => {
  it('searches with parameters it chose, sees only its owner’s records and opens the match', async () => {
    const owner = await person('turn-owner@example.com', 'Spotify'), other = await person('turn-other@example.com', 'Spotify')
    const sent = script([steps(['curl', 'http://localhost/api/search?search=spotify&type=accounts&limit=2']), steps(['open', `account ${owner.account.id}`], ['answer']), 'You have one Spotify account.'])
    const reply = (await owner.ask('Do I have Spotify?').expect(200)).body.conversation.messages.at(-1)
    expect(reply.content).toBe('You have one Spotify account.')
    expect(reply.actions).toContainEqual({ type: 'open_account', accountId: owner.account.id })
    expect(sent[1]).toContain(owner.account.id)
    expect(sent.join()).not.toContain(other.account.id)
    expect(JSON.stringify(reply.grounding)).toContain('/api/search?limit=2&search=spotify&type=accounts')
  })
  it('cannot open another person’s record', async () => {
    const owner = await person('turn-foreign@example.com', 'Github'), other = await person('turn-foreign-other@example.com', 'Figma')
    script([steps(['open', `account ${other.account.id}`]), steps(['general'], ['answer']), 'I could not find it.'])
    const reply = (await owner.ask('Open that account').expect(200)).body.conversation.messages.at(-1)
    expect(reply.actions).toEqual([])
  })
  it('must look something up, or say the turn needs no records, before answering', async () => {
    const { ask } = await person('turn-claims@example.com', 'Notion')
    const sent = script([steps(['answer']), steps(['general'], ['answer']), 'Password managers help.'])
    await ask('How do password managers help?').expect(200)
    expect(sent[1]).toContain('Run curl first')
    expect(sent).toHaveLength(3)
  })
  it('fails the turn instead of answering when the records cannot be read', async () => {
    const { ask } = await person('turn-broken@example.com', 'Adobe')
    const sent = script([steps(['curl', 'http://localhost/api/accounts']), 'You have no accounts.'], async () => new Response('{}', { status: 500, headers: { 'content-type': 'application/json' } }))
    expect((await ask('How many accounts do I have?').expect(502)).body.code).toBe('TRACE_RETRIEVAL_UNAVAILABLE')
    expect(sent).toHaveLength(1)
  })
  it('stops when consent is withdrawn or the provider changes', async () => {
    const { agent, ask } = await person('turn-consent@example.com', 'Trello')
    const sent = script([steps(['general'], ['answer']), 'Hello.'])
    await agent.put('/api/trace/consent').send({ enabled: false }).expect(200)
    expect((await ask('My accounts?').expect(403)).body.code).toBe('TRACE_CONSENT_REQUIRED')
    expect(sent).toHaveLength(0)
    await agent.put('/api/trace/consent').send({ enabled: true }).expect(200)
    vi.stubEnv('TRACE_PROVIDER', 'azure'); vi.stubEnv('AZURE_OPENAI_ENDPOINT', 'https://trace-test.openai.azure.com'); vi.stubEnv('AZURE_OPENAI_API_KEY', 'test-key'); vi.stubEnv('AZURE_OPENAI_DEPLOYMENT', 'test')
    await ask('My accounts?').expect(403)
    expect(sent).toHaveLength(0)
  })
})
