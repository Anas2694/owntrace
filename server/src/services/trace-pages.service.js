const pageMap = {
  dashboard: { shows: 'overview of connections, account counts and privacy score', data: ['/api/accounts/summary', '/api/privacy-health'] },
  accounts: { shows: 'inventory of discovered accounts; /accounts/<id> shows one account with its evidence', data: ['/api/accounts', '/api/accounts/summary', '/api/accounts/<id>'], open: ['accounts', 'account <id>'] },
  subscriptions: { shows: 'recurring-billing signals, merged across Gmail and Outlook', data: ['/api/subscriptions'], open: ['subscriptions', 'subscription <id>'] },
  orders: { shows: 'order and delivery events from saved mail', data: ['/api/orders', '/api/orders/status', '/api/orders/<id>'], open: ['orders', 'order <id>'] },
  'top-k': { shows: 'saved mail insights: job applications, opportunities and other grouped categories', data: ['/api/top-k/groups?category=jobs&kind=applications'], open: ['top-k'] },
  'privacy-inbox': { shows: 'recommended privacy actions and their status', data: ['/api/account-actions', '/api/account-actions/summary'], open: ['privacy-inbox'] },
  'account-actions': { shows: 'recommended account actions', data: ['/api/account-actions', '/api/account-actions/summary'], open: ['account-actions'] },
  'privacy-health': { shows: 'derived privacy health score', data: ['/api/privacy-health'], open: ['privacy-health'] },
  breaches: { shows: 'verified breach check (status, named breaches) and security signals', data: ['/api/breaches'], open: ['breaches'] },
  exposures: { shows: 'inferred exposure signals', data: ['/api/exposures'], open: ['exposures'] },
  connect: { shows: 'Gmail and Outlook connections and scan progress', data: ['/api/google/connection', '/api/google/sync', '/api/microsoft/connection', '/api/microsoft/sync'], open: ['connect'] },
  settings: { shows: 'account information and deletion', data: [], open: ['settings'] },
}

export const pageNames = Object.keys(pageMap)

export function describePages() {
  return Object.entries(pageMap).map(([name, page]) => `${name}: ${page.shows} | data: ${page.data.join(' ') || 'none'}`).join('\n')
}

export function describePage(name) {
  const page = pageMap[name]
  if (!page) return null
  return { page: name, shows: page.shows, data: page.data, open: page.open || [] }
}
