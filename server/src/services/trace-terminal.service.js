import AppError from '../utils/app-error.js'
import { awaitTraceOperation } from './trace-abort.js'
import { apiCurl } from './trace-api-get.service.js'
import { callerState } from './trace-caller.service.js'
import { describePage, describePages, pageNames } from './trace-pages.service.js'
import { executeTraceTool } from './trace-tools.service.js'
import { mailCategories } from '../models/mail-insight.model.js'

export const terminalCommands = ['curl', 'show', 'pages', 'page', 'open', 'calc', 'general', 'render', 'answer']
export const terminalFormat = {
  type: 'json_schema',
  json_schema: {
    name: 'terminal', strict: true,
    schema: {
      type: 'object', additionalProperties: false, required: ['steps'],
      properties: { steps: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['cmd', 'arg'], properties: { cmd: { type: 'string', enum: terminalCommands }, arg: { type: 'string' } } } } },
    },
  },
}
export const terminalGuide = `TERMINAL. You have no tools. Reply only with JSON {"steps":[{"cmd":"...","arg":"..."}]} (1 to 6 steps, run in order). Commands:
curl http://localhost<path>: runs a real curl GET (no other flags; encode spaces as %20) against this user's data. Paths: /api/search?search=<words> (one search across accounts, subscriptions, orders and mail; add type=accounts|subscriptions|orders|mail with page and limit to read further into one of them), /api/accounts[/summary|/<id>], /api/subscriptions, /api/orders[/status|/<id>], /api/account-actions[/summary], /api/privacy-health, /api/breaches, /api/exposures, /api/top-k/groups (saved mail), /api/google/connection, /api/google/sync, /api/microsoft/connection, /api/microsoft/sync. Query keys, which you choose: page (1-10000), limit (1-50; 6, 12 or 24 for top-k), search, status, category, kind, type. Mail categories: ${mailCategories.join(', ')}; kind: all, applications, opportunities. Jobs: /api/top-k/groups?category=jobs&kind=applications. Leaks: /api/breaches, read provider.status first.
pages: list pages and the data each shows. page <name>: structure of one page.
show accounts|subscriptions|orders|jobs [name]: the way to show something. Finds it, opens the workspace on it, scrolls to it and highlights it; replies "nothing to show" when there is no match.
open <page> | open close: open a whole page or close the panel.
calc <sum|subtract|multiply|divide|percentage|average> <numbers>
general: this turn needs no private records. render: answer saved-mail results with OwnTrace's built-in renderer. answer: you write the final answer yourself.
When the user names something and it is not clear where it is stored, start with /api/search. Never read page after page to find one thing. Lists show at most 8 items: to find a named item use curl with search=<name> (never say something is missing because it is not in a cut list). When the user asks to see, show, open or find where something is, run show <kind> <name> then answer: say what was shown, or simply that there is nothing to show.
Run curl before making any claim about this user's records; run answer or render when you have enough.`

const MAX_ARG = 200
const MAX_OPERANDS = 100
const recoverable = (message) => new AppError(message, 400, 'INVALID_TRACE_TOOL')

export function parseSteps(content, maxSteps) {
  let value
  try { value = JSON.parse(String(content || '').trim().replace(/^```(?:json)?\s*|\s*```$/g, '')) } catch { return { ok: false, message: 'Reply must be only JSON: {"steps":[{"cmd":"curl","arg":"http://localhost/api/accounts"}]}.' } }
  const steps = value?.steps
  if (!value || typeof value !== 'object' || Object.keys(value).length !== 1 || !Array.isArray(steps) || !steps.length || steps.length > maxSteps) return { ok: false, message: `Send 1 to ${maxSteps} steps.` }
  const clean = []
  for (const step of steps) {
    if (!step || typeof step !== 'object' || !terminalCommands.includes(step.cmd) || typeof (step.arg ?? '') !== 'string' || (step.arg ?? '').length > MAX_ARG) return { ok: false, message: `Each step needs cmd (${terminalCommands.join(', ')}) and a short string arg.` }
    clean.push({ cmd: step.cmd, arg: (step.arg ?? '').trim() })
  }
  return { ok: true, steps: clean }
}

function mailQuery(path) {
  const params = new URLSearchParams(path.split('?')[1] || '')
  return { category: params.get('category') ?? 'jobs', kind: params.get('kind') ?? 'all', status: params.get('status') ?? '', search: params.get('search') ?? '', page: Number(params.get('page') || 1) }
}

const openers = {
  account: (id) => ['open_account', { accountId: id }],
  subscription: (id) => ['focus_entity', { entityType: 'subscription', entityId: id }],
  order: (id) => ['open_order', { orderId: id }],
}

const showKinds = {
  accounts: { path: (search) => `/api/accounts?limit=1${search}`, key: 'accounts', open: 'account', label: (item) => item.serviceName },
  subscriptions: { path: (search) => `/api/subscriptions?limit=1${search}`, key: 'subscriptions', open: 'subscription', label: (item) => item.serviceName },
  orders: { path: (search) => `/api/orders?limit=1${search}`, key: 'orders', open: 'order', label: (item) => item.merchant?.name },
  jobs: { path: (search) => `/api/top-k/groups?category=jobs&kind=applications${search}`, key: 'insights', label: (item) => item.company?.name },
}

class TraceTerminal {
  #sessions = new Set()

  get sessions() { return this.#sessions.size }

  open(userId) {
    if (!callerState()?.cookie) throw new AppError('TRACE could not reach the workspace API.', 503, 'TRACE_API_UNAVAILABLE')
    const session = { userId, tail: Promise.resolve(), gets: 0, general: false, mailResults: [], sources: [], actions: [], facts: [], grounding: [] }
    this.#sessions.add(session)
    return session
  }

  close(session) { this.#sessions.delete(session) }

  run(session, step, signal) {
    const next = session.tail.then(() => this.#execute(session, step, signal))
    session.tail = next.catch(() => {})
    return next
  }

  async #execute(session, { cmd, arg }, signal) {
    signal.throwIfAborted()
    if (cmd === 'curl') return this.#get(session, arg, signal)
    if (cmd === 'pages') return { output: describePages() }
    if (cmd === 'page') {
      const page = describePage(arg)
      if (!page) throw recoverable(`Unknown page. Pages: ${pageNames.join(', ')}.`)
      return { output: JSON.stringify(page) }
    }
    if (cmd === 'show') return this.#show(session, arg, signal)
    if (cmd === 'open') return this.#open(session, arg, signal)
    if (cmd === 'calc') return this.#calc(session, arg, signal)
    if (cmd === 'general') { session.general = true; return { output: 'ok' } }
    if (cmd === 'render') {
      if (!session.mailResults.length) throw recoverable('Nothing to render. Run curl http://localhost/api/top-k/groups first.')
      return { output: 'rendering', finish: 'render' }
    }
    if (!session.gets && !session.general && !session.actions.length) throw recoverable('Run curl first, or general if this turn needs no private records.')
    return { output: 'answering', finish: 'answer' }
  }

  async #get(session, path, signal) {
    let result
    try { result = await awaitTraceOperation(() => apiCurl(path), signal) } catch (error) {
      if (error instanceof AppError && error.code === 'INVALID_TRACE_TOOL') throw recoverable(`Rejected: path not allowed, or a query value is invalid. Mail category must be one of ${mailCategories.join(', ')}; kind all, applications or opportunities; limit 1-50. Run pages for valid paths.`)
      throw error
    }
    signal.throwIfAborted()
    const retrievedAt = new Date().toISOString()
    const source = { label: `OwnTrace ${result.family}`, action: { type: 'navigate_to_page', page: result.page } }
    session.gets += 1
    session.sources.push(source)
    session.facts.push({ tool: 'get', query: result.path, resultSummary: result.summary, retrievedAt })
    if (result.family === 'mail') {
      const query = mailQuery(result.path)
      session.mailResults.push({ query, data: result.raw })
      session.grounding.push({ tool: 'query_mail_insights', query, retrievedAt, sources: [source] })
    } else session.grounding.push({ tool: 'get', query: { path: result.path }, retrievedAt, sources: [source] })
    return { output: JSON.stringify(result.data) }
  }

  async #show(session, arg, signal) {
    const [kind, ...words] = arg.split(/\s+/)
    const spec = showKinds[kind]
    if (!spec) throw recoverable(`Use show ${Object.keys(showKinds).join('|')} [name].`)
    const term = words.join(' ').trim()
    const search = term ? `&search=${encodeURIComponent(term)}` : ''
    const data = JSON.parse((await this.#get(session, spec.path(search), signal)).output)
    const found = data[spec.key] ?? []
    const matches = data.pagination?.total ?? found.length
    const wanted = `${kind}${term ? ` matching "${term}"` : ''}`
    if (!found.length) return { output: `nothing to show: no ${wanted}`, finish: 'answer' }
    if (!spec.open) return { output: `showing ${matches} ${wanted}`, finish: 'answer' }
    await this.#open(session, `${spec.open} ${found[0].id}`, signal)
    return { output: `showing ${spec.label(found[0]) ?? kind} (${matches} ${wanted})`, finish: 'answer' }
  }

  async #open(session, arg, signal) {
    const [target, id = ''] = arg.split(/\s+/)
    let name, args
    if (target === 'close') [name, args] = ['close_preview', {}]
    else if (openers[target]) [name, args] = openers[target](id)
    else if (target === 'subscriptions') [name, args] = ['show_subscriptions', {}]
    else if (pageNames.includes(target) && !id) [name, args] = ['navigate_to_page', { page: target }]
    else throw recoverable(`Use open <page>, open account|subscription|order <id>, or open close. Pages: ${pageNames.join(', ')}.`)
    const result = await awaitTraceOperation(() => executeTraceTool(session.userId, name, args), signal)
    signal.throwIfAborted()
    session.actions.push(...result.actions)
    session.sources.push(...result.sources)
    session.facts.push({ tool: name, query: args, resultSummary: result.resultSummary, retrievedAt: result.retrievedAt })
    session.grounding.push({ tool: name, query: args, retrievedAt: result.retrievedAt, sources: result.sources })
    return { output: 'opened' }
  }

  async #calc(session, arg, signal) {
    const [operation, ...rest] = arg.split(/\s+/)
    const operands = rest.map(Number)
    if (!operands.length || operands.length > MAX_OPERANDS || operands.some((value) => !Number.isFinite(value))) throw recoverable('Use calc <operation> <numbers>.')
    const result = await awaitTraceOperation(() => executeTraceTool(session.userId, 'calculate', { operation, operands }), signal)
    session.facts.push({ tool: 'calculate', query: { operation, operands }, resultSummary: result.resultSummary, retrievedAt: result.retrievedAt })
    return { output: JSON.stringify(result.data) }
  }
}

export const terminal = new TraceTerminal()
