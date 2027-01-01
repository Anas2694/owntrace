import { listAccounts } from './account.service.js'
import { queryMailInsights } from './mail-insight-query.service.js'
import { listOrderCards } from './order-query.service.js'
import { listSubscriptions } from './privacy-insight.service.js'

const DEFAULT_LIMIT = 3

const asText = ({ search, page, limit }) => ({ search, page: String(page), limit: String(limit) })

const searchers = {
  accounts: async (userId, query) => {
    const { accounts, pagination } = await listAccounts(userId, asText(query))
    return { pagination, items: accounts.map((account) => ({ id: account.id, name: account.serviceName, domain: account.primaryDomain, confidence: account.confidenceLevel, activity: account.dormantStatus, lastSeenAt: account.lastSeenAt })) }
  },
  subscriptions: async (userId, query) => {
    const { subscriptions, pagination } = await listSubscriptions(userId, asText(query))
    return { pagination, items: subscriptions.map((item) => ({ id: item.id, name: item.serviceName, amountMinor: item.amountMinor, currency: item.currency, billingCycle: item.billingCycle, nextRenewalAt: item.nextRenewalAt, lastPaymentAt: item.lastPaymentAt })) }
  },
  orders: async (userId, query) => {
    const { orders, pagination } = await listOrderCards(userId, query)
    return { pagination, items: orders.map((order) => ({ id: order.id, name: order.merchant.name, status: order.status, summary: order.summary, occurredAt: order.occurredAt })) }
  },
  mail: async (userId, query) => {
    const { insights, pagination } = await queryMailInsights(userId, { ...query, category: '', kind: 'all' })
    return { pagination, items: insights.map((item) => ({ name: item.company?.name, category: item.category, status: item.status, title: item.title, role: item.role, reference: item.reference, messages: item.messageCount, occurredAt: item.occurredAt })) }
  },
}

const searchableTypes = Object.keys(searchers)

async function searchRecords(userId, { search, type, page = 1, limit = DEFAULT_LIMIT }) {
  const types = type ? [type] : searchableTypes
  const matches = await Promise.all(types.map(async (name) => {
    const { items, pagination } = await searchers[name](userId, { search, page, limit })
    return { type: name, total: pagination.total, page: pagination.page, pages: pagination.pages, items }
  }))
  return { search, matches }
}

export { searchRecords, searchableTypes }
