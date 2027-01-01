import request from 'supertest'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import app from '../src/app.js'
import User from '../src/models/user.model.js'
import { MailAnalysis, MailInsight } from '../src/models/mail-insight.model.js'
import { answerTrace } from '../src/services/trace-assistant.service.js'
import { getTraceProviderConfig } from '../src/services/trace-provider.service.js'
import { executeTraceTool } from '../src/services/trace-tools.service.js'

beforeEach(() => {
  vi.stubEnv('TRACE_PROVIDER', 'inception')
  vi.stubEnv('INCEPTION_API_KEY', 'mercury-test-key')
  vi.stubEnv('TRACE_DECISION_PROVIDER', 'typesafe')
  vi.stubEnv('TYPESAFE_API_KEY', '')
})
afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); vi.restoreAllMocks() })

async function session(email) {
  const agent = request.agent(app)
  const registered = await agent.post('/api/auth/register').send({ name: 'TRACE test', email, password: 'secure trace test password' }).expect(201)
  await User.updateOne({ _id: registered.body.user.id }, { onboardingStatus: 'COMPLETED' })
  await agent.put('/api/trace/consent').send({ enabled: true }).expect(200)
  const conversation = await agent.post('/api/trace/conversations').send({}).expect(201)
  return { agent, userId: registered.body.user.id, path: `/api/trace/conversations/${conversation.body.conversation.id}/messages` }
}

async function scan(userId, { runId = 'run-current', status = 'COMPLETED', processed = 20 } = {}) {
  return MailAnalysis.create({ userId, enabled: true, version: 1, acceptedAt: new Date(), provider: 'gmail', runId, status, processed, limit: 250 })
}

async function jobInsight(userId, { messageHash = 'job-1', status = 'rejected', runId = 'run-current', companyName = 'Acme', roleName = 'Engineer' } = {}) {
  return MailInsight.create({ userId, provider: 'gmail', connectionId: '64a0e3f11a7432839fcf5a09', messageHash, fingerprint: `${messageHash}-fingerprint`, runId, category: 'jobs', eventKind: 'application', enrichmentVersion: 2, senderDomain: 'jobs.example', companyName, companyDomain: 'acme.com', roleName, applicationReference: 'APP-17', referenceType: 'application', title: `${companyName} application`, status, summary: `Application status: ${status}`, evidence: `Your application was ${status}.`, occurredAt: new Date(), analyzedBy: 'mercury' })
}

function mockMercury({ plan = ['applications'], afterPlan, afterQuery, final = 'Your saved application status is supported by its timeline.' } = {}) {
  const bodies = []
  let toolRound = 0
  const fetch = vi.fn(async (url, options) => {
    expect(String(url)).toBe('https://api.inceptionlabs.ai/v1/chat/completions')
    const body = JSON.parse(options.body); bodies.push(body)
    if (body.tools?.[0]?.function?.name === 'plan_trace_retrieval') return new Response(JSON.stringify({ choices: [{ message: { tool_calls: [{ id: 'plan', type: 'function', function: { name: 'plan_trace_retrieval', arguments: JSON.stringify({ requiredFamilies: plan }) } }] } }] }))
    if (body.tools?.length) {
      toolRound += 1
      if (toolRound === 1) return afterPlan?.(body, bodies) || new Response(JSON.stringify({ choices: [{ message: { tool_calls: [{ id: 'query', type: 'function', function: { name: 'query_mail_insights', arguments: JSON.stringify({ category: 'jobs', status: 'rejected', search: '', page: 1, kind: 'applications' }) } }] } }] }))
      if (toolRound === 2) return afterQuery?.(body, bodies) || new Response(JSON.stringify({ choices: [{ message: { tool_calls: [{ id: 'finish', type: 'function', function: { name: 'finish_answer', arguments: JSON.stringify({ presentation: 'chat', view: 'none', entityId: '' }) } }] } }] }))
      if (afterQuery) return afterQuery(body, bodies)
      throw new Error('Unexpected additional tool round')
    }
    toolRound += 1
    return new Response(JSON.stringify({ choices: [{ message: { content: final } }] }))
  })
  return { fetch, bodies }
}

describe('TRACE saved application retrieval', () => {
  it('opens the same owned filters used by the answer instead of an unfiltered page', async () => {
    const owner = await session('exact-preview@example.com'), other = await session('exact-preview-other@example.com')
    await scan(owner.userId); await scan(other.userId)
    await jobInsight(owner.userId); await jobInsight(other.userId, { companyName: 'Foreign Co' })
    const query = { category: 'jobs', kind: 'applications', status: 'rejected', search: 'Acme', page: 1 }
    const expected = { type: 'show_mail_insights', ...query }
    const result = await executeTraceTool(owner.userId, 'query_mail_insights', query)
    expect(result.sources[0].action).toEqual(expected)
    expect(result.data.insights).toHaveLength(1)
    const resolved = await owner.agent.post('/api/trace/resolve-action').send(expected).expect(200)
    expect(resolved.body.actions).toEqual([expected])
    const view = await owner.agent.get('/api/top-k/groups').query({ ...query, limit: 6 }).expect(200)
    expect(view.body.counts).toEqual(result.data.counts)
    await owner.agent.post('/api/trace/resolve-action').send({ ...expected, userId: other.userId }).expect(400)
    await owner.agent.post('/api/trace/resolve-action').send({ ...expected, url: 'https://evil.example' }).expect(400)
  })


  it('includes current Top K scan status without exposing its cursor or lease', async () => {
    const { userId } = await session('trace-topk-status@example.com')
    await scan(userId, { status: 'RUNNING', processed: 25 })
    await MailAnalysis.updateOne({ userId }, { $set: { cursor: 'private-provider-cursor', leaseId: 'private-lease' } })
    const result = await executeTraceTool(userId, 'workspace_status', {})
    expect(result.data.mailAnalysis).toMatchObject({ status: 'RUNNING', processed: 25, limit: 250 })
    expect(JSON.stringify(result)).not.toMatch(/private-provider-cursor|private-lease/)
  })

  it('does not read records for a greeting and does not require the Jev key', async () => {
    const { agent, path } = await session('trace-greeting-no-jev@example.com')
    const lookup = vi.spyOn(MailInsight, 'find')
    const { fetch, bodies } = mockMercury({ plan: [], afterPlan: () => new Response(JSON.stringify({ choices: [{ message: { tool_calls: [{ id: 'finish', type: 'function', function: { name: 'finish_answer', arguments: JSON.stringify({ presentation: 'chat', view: 'none', entityId: '' }) } }] } }] })), final: 'Hello! How can I help with OwnTrace?' })
    vi.stubGlobal('fetch', fetch)

    const status = await agent.get('/api/trace/status').expect(200)
    expect(status.body.configured).toBe(true)
    await agent.post(path).send({ content: 'Hi there' }).expect(200)
    expect(lookup).not.toHaveBeenCalled()
    expect(bodies.some(body => body.tools?.some(tool => tool.function.name === 'query_mail_insights'))).toBe(false)
    expect(fetch.mock.calls.every(([url]) => String(url) === 'https://api.inceptionlabs.ai/v1/chat/completions')).toBe(true)
  })









})
