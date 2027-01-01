import { mailViewPath } from '../top-k/top-k-query.js'

const pages = new Set(['dashboard', 'accounts', 'subscriptions', 'orders', 'top-k', 'privacy-inbox', 'account-actions', 'privacy-health', 'breaches', 'exposures', 'connect', 'settings'])
const previouslyEmbedded = new Set([...pages, 'identity', 'notifications'].filter((page) => page !== 'settings'))
const validId = (id) => typeof id === 'string' && /^[a-f\d]{24}$/i.test(id)

function actionDestination(action) {
  if (!action || typeof action !== 'object') return null
  if (action.type === 'close_preview') return '/trace'
  if (action.type === 'show_mail_insights') return mailViewPath(action) || null
  if (action.type === 'navigate_to_page' && pages.has(action.page)) return `/${action.page}`
  if (action.type === 'show_subscriptions') return '/subscriptions'
  if (action.type === 'open_order' && validId(action.orderId)) return `/orders?focus=${action.orderId}`
  if (action.type === 'open_account' && validId(action.accountId)) return `/accounts/${action.accountId}`
  if (action.type === 'focus_entity' && validId(action.entityId)) {
    if (action.entityType === 'account') return `/accounts/${action.entityId}`
    if (action.entityType === 'subscription' && Number.isInteger(action.page) && action.page >= 1 && action.page <= 10000) return `/subscriptions?page=${action.page}&focus=${action.entityId}`
  }
  return null
}

function sourceAction(source, message) {
  if (source.action?.type !== 'navigate_to_page' || source.action.page !== 'top-k') return source.action
  const queries = (message.grounding || []).filter((item) => item.tool === 'query_mail_insights').map((item) => item.query)
  const query = queries.find((item) => !item.status) || queries[0]
  if (!query) return source.action
  const category = query.category ?? 'jobs'
  const action = { type: 'show_mail_insights', category, kind: query.kind ?? (category === 'jobs' ? 'applications' : 'all'), status: query.status ?? '', search: query.search ?? '', page: query.page ?? 1 }
  return mailViewPath(action) ? action : source.action
}

function embeddedPage(location) {
  const params = new URLSearchParams(location.search)
  if (!location.pathname.startsWith('/trace/view/')) return { page: params.get('panel'), entity: params.get('entity') }
  const [page, entity = null, ...rest] = location.pathname.slice('/trace/view/'.length).split('/')
  return rest.length ? { page: null } : { page, entity }
}

function savedLinkDestination(location) {
  const { page, entity } = embeddedPage(location)
  if (!previouslyEmbedded.has(page)) return null
  if (entity && (page !== 'accounts' || !validId(entity))) return null
  const search = new URLSearchParams(location.search)
  for (const name of ['panel', 'entity', 'chat']) search.delete(name)
  return `/${page}${entity ? `/${entity}` : ''}${search.size ? `?${search}` : ''}`
}

export { actionDestination, savedLinkDestination, sourceAction }
