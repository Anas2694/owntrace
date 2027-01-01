import { createHash, createHmac } from 'node:crypto'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { signedHeaders, deriveSigningKey } from '../src/services/bedrock-signature.service.js'
import { getTraceProviderConfig, traceCompletion } from '../src/services/trace-provider.service.js'

beforeEach(() => {
  vi.stubEnv('TRACE_PROVIDER', 'bedrock')
  vi.stubEnv('AWS_REGION', 'us-east-1')
  vi.stubEnv('AWS_ACCESS_KEY_ID', 'AKIDEXAMPLE')
  vi.stubEnv('AWS_SECRET_ACCESS_KEY', 'wJalrXUtnFEMI/K7MDENG+bPxRfiCYEXAMPLEKEY')
  vi.stubEnv('AWS_SESSION_TOKEN', 'session-token-example')
  vi.stubEnv('BEDROCK_MODEL', '')
})
afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs() })

const signal = () => new AbortController().signal
const reply = message => new Response(JSON.stringify({ choices: [{ message, finish_reason: 'stop' }] }))
const stream = chunks => new Response(
  `${chunks.map(content => `data: ${JSON.stringify({ choices: [{ delta: { content } }] })}\n\n`).join('')}data: [DONE]\n\n`,
  { headers: { 'Content-Type': 'text/event-stream' } },
)

it('derives the signing key AWS publishes as its worked example', () => {
  expect(deriveSigningKey('wJalrXUtnFEMI/K7MDENG+bPxRfiCYEXAMPLEKEY', '20150830', 'us-east-1', 'iam').toString('hex'))
    .toBe('c4afb1cc5771d871763a393e44b703571b55cc28424d1a5e86da6ed3c154a4b9')
})

it('signs sorted canonical headers including the host and session token', () => {
  const url = 'https://bedrock-runtime.us-east-1.amazonaws.com/openai/v1/chat/completions'
  const body = '{"a":1}'
  const hash = value => createHash('sha256').update(value).digest('hex')
  const mac = (key, value) => createHmac('sha256', key).update(value).digest()
  const canonical = `POST\n/openai/v1/chat/completions\n\ncontent-type:application/json\nhost:bedrock-runtime.us-east-1.amazonaws.com\nx-amz-content-sha256:${hash(body)}\nx-amz-date:20261230T101112Z\nx-amz-security-token:session-token-example\n\ncontent-type;host;x-amz-content-sha256;x-amz-date;x-amz-security-token\n${hash(body)}`
  const scope = '20261230/us-east-1/bedrock/aws4_request'
  const key = ['20261230', 'us-east-1', 'bedrock', 'aws4_request'].reduce(mac, 'AWS4wJalrXUtnFEMI/K7MDENG+bPxRfiCYEXAMPLEKEY')
  const signature = mac(key, `AWS4-HMAC-SHA256\n20261230T101112Z\n${scope}\n${hash(canonical)}`).toString('hex')
  const headers = signedHeaders({ url, body, now: new Date('2026-12-30T10:11:12.345Z') })
  expect(headers.Authorization).toBe(`AWS4-HMAC-SHA256 Credential=AKIDEXAMPLE/${scope}, SignedHeaders=content-type;host;x-amz-content-sha256;x-amz-date;x-amz-security-token, Signature=${signature}`)
  expect(headers['x-amz-security-token']).toBe('session-token-example')
})

it('refuses missing credentials', () => {
  vi.stubEnv('AWS_SECRET_ACCESS_KEY', '')
  expect(() => getTraceProviderConfig()).toThrow(expect.objectContaining({ code: 'TRACE_NOT_CONFIGURED' }))
})

it('keeps credentials out of the config', () => {
  const config = getTraceProviderConfig()
  expect(config).toEqual({ provider: 'bedrock', label: 'AWS', model: 'openai.gpt-oss-120b-1:0', url: 'https://bedrock-runtime.us-east-1.amazonaws.com/openai/v1/chat/completions' })
})

it('strips reasoning split across stream chunks', async () => {
  const fetch = vi.fn().mockResolvedValue(stream(['<reas', 'oning>secret</reason', 'ing>Hel', 'lo <', 'b>']))
  vi.stubGlobal('fetch', fetch)
  const onText = vi.fn()
  await expect(traceCompletion([], [], signal(), onText)).resolves.toEqual({ role: 'assistant', content: 'Hello <b>' })
  expect(onText.mock.calls.flat().join('')).toBe('Hello <b>')
  const sent = fetch.mock.calls[0][1]
  expect(sent.headers['x-amz-content-sha256']).toBe(createHash('sha256').update(sent.body).digest('hex'))
  expect(JSON.parse(sent.body)).not.toHaveProperty('diffusing')
})

it('drops reasoning from a whole reply and keeps tool-only content null', async () => {
  const toolCalls = [{ id: '1', type: 'function', function: { name: 'look', arguments: '{}' } }]
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(reply({ content: '<reasoning>secret</reasoning>', reasoning: 'secret', reasoning_content: 'secret', tool_calls: toolCalls })))
  await expect(traceCompletion([], [], signal())).resolves.toEqual({ content: null, tool_calls: toolCalls })
})

it('leaves inception requests and content unchanged', async () => {
  const fetch = vi.fn().mockResolvedValue(reply({ content: '<reasoning>kept</reasoning>' }))
  vi.stubGlobal('fetch', fetch)
  const config = { provider: 'inception', url: 'https://api.inceptionlabs.ai/v1/chat/completions', key: 'test', model: 'mercury-2', label: 'Inception Labs' }
  await expect(traceCompletion([], [], signal(), undefined, config)).resolves.toEqual({ content: '<reasoning>kept</reasoning>' })
  expect(fetch.mock.calls[0][1].headers).toEqual({ 'Content-Type': 'application/json', Authorization: 'Bearer test' })
  expect(JSON.parse(fetch.mock.calls[0][1].body)).toEqual({ model: 'mercury-2', messages: [], max_completion_tokens: 4000, diffusing: false })
})
