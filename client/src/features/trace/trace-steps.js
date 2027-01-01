const recordNames = {
  search: 'Everything',
  accounts: 'Accounts',
  subscriptions: 'Subscriptions',
  orders: 'Orders',
  'account-actions': 'Account actions',
  'privacy-health': 'Privacy health',
  breaches: 'Breach check',
  exposures: 'Exposures',
  google: 'Gmail connection',
  microsoft: 'Outlook connection',
  'top-k': 'Mail insights',
}

function mailRequest({ query }) {
  const search = new URLSearchParams(Object.entries(query || {}).filter(([, value]) => value !== undefined && value !== null && value !== ''))
  return `/api/top-k/groups${search.size ? `?${search}` : ''}`
}

function requestPath(entry) {
  if (entry.tool === 'query_mail_insights') return mailRequest(entry)
  return entry.tool === 'get' && typeof entry.query?.path === 'string' ? entry.query.path : null
}

function retrievalSteps(message) {
  const steps = (message.grounding || []).flatMap((entry) => {
    const path = requestPath(entry)
    if (!path) return []
    const family = path.split(/[/?]/)[2]
    return [{ name: recordNames[family] || 'Your records', request: `GET ${path}`, retrievedAt: entry.retrievedAt }]
  })
  return [...new Map(steps.map((step) => [step.request, step])).values()]
}

const advance = (steps, text) => (steps.includes(text) ? [...steps.filter((step) => step !== text), text] : [...steps, text])

export { advance, retrievalSteps }
