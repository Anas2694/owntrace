import { getRuntimeConfig } from '../config/runtime.js'
import AppError from '../utils/app-error.js'
import { callerState } from './trace-caller.service.js'
import { summarizeTraceResult } from './trace-grounding.js'
import {
  MAX_ANSWER_CHARS, MAX_BODY_CHARS, METHOD, TIMEOUT_MS,
  audit, buildHeaders, chargeCall, chargeChars, inspectPath, parseCurl, screenResponse, scrub,
} from './trace-terminal-firewall.service.js'

const MAX_ITEMS = 8
const MAX_TEXT = 240
const MAX_DEPTH = 6
const invalid = () => new AppError('Invalid TRACE api_get path.', 400, 'INVALID_TRACE_TOOL')
const unavailable = (status = 503) => new AppError('TRACE could not read the workspace API.', status, 'TRACE_API_UNAVAILABLE')

export const parseApiGetPath = (input) => inspectPath(input, null)

export function compact(value, depth = 0) {
  if (depth > MAX_DEPTH) return undefined
  if (Array.isArray(value)) {
    const items = value.map((item) => compact(item, depth + 1)).filter((item) => item !== undefined)
    return items.length > MAX_ITEMS ? [...items.slice(0, MAX_ITEMS), { omitted: items.length - MAX_ITEMS, more: 'not shown: use search=<name> or page=2' }] : items
  }
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.entries(value)
      .filter(([key]) => key !== '__v')
      .map(([key, item]) => [key, compact(item, depth + 1)])
      .filter(([, item]) => item !== undefined))
  }
  if (value === null || value === '') return undefined
  return typeof value === 'string' && value.length > MAX_TEXT ? `${value.slice(0, MAX_TEXT)}…` : value
}

function apiBase() {
  const configured = process.env.TRACE_API_URL?.trim()
  if (!configured) return `http://127.0.0.1:${getRuntimeConfig().port}`
  let url
  try { url = new URL(configured) } catch { throw unavailable() }
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password || url.pathname !== '/' || url.search || url.hash) throw unavailable()
  if (!/^(?:localhost|owntrace-api|api|127\.\d+\.\d+\.\d+|10\.\d+\.\d+\.\d+|192\.168\.\d+\.\d+|172\.(?:1[6-9]|2\d|3[01])\.\d+\.\d+)$/.test(url.hostname)) throw unavailable()
  return url.origin
}

async function readCapped(response) {
  let text = ''
  const decoder = new TextDecoder()
  for await (const chunk of response.body ?? []) {
    text += decoder.decode(chunk, { stream: true })
    if (text.length > MAX_BODY_CHARS) throw invalid()
  }
  return text + decoder.decode()
}

async function requestRecords(url, cookie) {
  const response = await fetch(url, { method: METHOD, headers: buildHeaders(cookie), redirect: 'manual', signal: AbortSignal.timeout(TIMEOUT_MS) })
  return { body: await readCapped(response), status: response.status, contentType: response.headers.get('content-type') ?? '' }
}

async function readJson(target, caller) {
  const started = performance.now()
  const ms = () => Math.round(performance.now() - started)
  let response
  try {
    response = await requestRecords(`${apiBase()}${target.path}`, caller.cookie)
  } catch (error) {
    if (error instanceof AppError) throw error
    audit(caller, target, { status: 0, ms: ms(), outcome: 'unreachable' })
    throw unavailable()
  }
  const verdict = screenResponse(response.status, response.contentType)
  audit(caller, target, { status: response.status, ms: ms(), outcome: verdict })
  if (verdict !== 'ok') {
    throw verdict === 'recoverable' ? invalid() : unavailable(verdict === 'unauthenticated' ? 401 : 503)
  }
  const text = response.body
  let raw, data
  try { raw = scrub(JSON.parse(text)); data = compact(raw) } catch { throw unavailable() }
  const size = JSON.stringify(data).length
  if (size > MAX_ANSWER_CHARS) throw invalid()
  chargeChars(caller, size)
  return { data, raw, summary: summarizeTraceResult(raw) }
}

export async function apiCurl(commandLine) {
  const caller = callerState()
  if (!caller?.cookie) throw unavailable()
  return apiGet(parseCurl(commandLine, caller).path)
}

export async function apiGet(input) {
  const caller = callerState()
  if (!caller?.cookie) throw unavailable()
  const target = inspectPath(input, caller)
  if (!caller.cache.has(target.path)) {
    chargeCall(caller)
    caller.cache.set(target.path, readJson(target, caller).catch((error) => { caller.cache.delete(target.path); throw error }))
  }
  return { family: target.family, page: target.page, route: target.route, path: target.path, ...(await caller.cache.get(target.path)) }
}
