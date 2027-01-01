import request from 'supertest'
import { describe, expect, it } from 'vitest'
import app from '../src/app.js'
import Account from '../src/models/account.model.js'
import Subscription from '../src/models/subscription.model.js'
import User from '../src/models/user.model.js'

const now = () => new Date()
async function person(email) {
  const agent = request.agent(app)
  const { body } = await agent.post('/api/auth/register').send({ name: 'Search tester', email, password: 'a secure search password' }).expect(201)
  await User.updateOne({ _id: body.user.id }, { onboardingStatus: 'COMPLETED' })
  return { agent, id: body.user.id }
}
const account = (userId, name) => Account.create({ userId, serviceKey: `${name}.com`, serviceName: name, primaryDomain: `${name}.com`, confidenceScore: 80, confidenceLevel: 'LIKELY', evidenceCount: 1, ownershipEvidenceCount: 1, firstSeenAt: now(), lastSeenAt: now(), lastEvaluatedAt: now(), dormantReason: 'Recent.', dormantStatus: 'ACTIVE', evidenceClasses: ['ACCOUNT_VERIFICATION'], source: 'GMAIL', providers: ['GMAIL'] })
const plan = (userId, name) => Subscription.create({ userId, serviceKey: `${name}.com`, serviceName: name, primaryDomain: `${name}.com`, confidenceLevel: 'LIKELY', confidenceScore: 80, evidenceCount: 2, basis: ['PAYMENT'], firstSeenAt: now(), lastSeenAt: now() })
const totals = (body) => Object.fromEntries(body.matches.map(({ type, total }) => [type, total]))

describe('GET /api/search', () => {
  it('finds one name across every kind of record, only for its owner', async () => {
    const owner = await person('search-owner@example.com'), other = await person('search-other@example.com')
    await account(owner.id, 'spotify'); await plan(owner.id, 'spotify'); await account(owner.id, 'github'); await account(other.id, 'netflix')
    const found = (await owner.agent.get('/api/search?search=spot').expect(200)).body
    expect(totals(found)).toEqual({ accounts: 1, subscriptions: 1, orders: 0, mail: 0 })
    expect(found.matches[0].items[0]).toMatchObject({ name: 'spotify', domain: 'spotify.com' })
    expect(totals((await owner.agent.get('/api/search?search=netflix').expect(200)).body)).toEqual({ accounts: 0, subscriptions: 0, orders: 0, mail: 0 })
    expect(totals((await other.agent.get('/api/search?search=spot').expect(200)).body).accounts).toBe(0)
  })
  it('pages through one kind of record', async () => {
    const { agent, id } = await person('search-pages@example.com')
    for (let index = 0; index < 5; index += 1) await account(id, `shop${index}`)
    const names = []
    for (const page of [1, 2, 3]) {
      const { matches: [match] } = (await agent.get(`/api/search?search=shop&type=accounts&limit=2&page=${page}`).expect(200)).body
      expect(match).toMatchObject({ type: 'accounts', total: 5, page, pages: 3 })
      names.push(...match.items.map((item) => item.name))
    }
    expect(names.sort()).toEqual(['shop0', 'shop1', 'shop2', 'shop3', 'shop4'])
  })
  it('refuses visitors and invalid parameters', async () => {
    await request(app).get('/api/search?search=spot').expect(401)
    const { agent } = await person('search-invalid@example.com')
    for (const query of ['', 'search=', 'search=a&type=users', 'search=a&limit=25', 'search=a&page=0', `search=${'a'.repeat(81)}`]) await agent.get(`/api/search?${query}`).expect(400)
  })
})
