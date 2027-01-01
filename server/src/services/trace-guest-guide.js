const guestPages = {
  home: { path: '/', about: 'The public page that explains OwnTrace.' },
  login: { path: '/login', about: 'Sign in with an email address and password.' },
  register: { path: '/register', about: 'Create an account with a name, an email address and a password of at least 12 characters. No mail provider is connected during registration.' },
  privacy_policy: { path: '/privacy-policy', about: 'The privacy policy.' },
  terms: { path: '/terms', about: 'The terms of service.' },
  sample_overview: { path: '/demo', about: 'Sample account: the overview, with the next best step, all accounts and recurring costs.' },
  sample_accounts: { path: '/demo/accounts', about: 'Sample account: the 12 accounts found, each with status, confidence and last signal.' },
  sample_subscriptions: { path: '/demo/subscriptions', about: 'Sample account: paid plans, prices and renewal dates.' },
  sample_security: { path: '/demo/security', about: 'Sample account: security signals and what deserves a check.' },
  sample_actions: { path: '/demo/actions', about: 'Sample account: the action center, four guided reviews to decide on.' },
  sample_connections: { path: '/demo/connections', about: 'Sample account: how Gmail and Outlook connect, and what access means.' },
  sample_report: { path: '/demo/report', about: 'Sample account: the privacy report with a score and its reasons.' },
  sample_settings: { path: '/demo/settings', about: 'Sample account: profile, preferences and data controls.' },
}

const sampleAccounts = [
  { id: 'notion', name: 'Notion', status: 'Active', lastSeen: 'Today', risk: 'Low', monthlyCost: 10, renewal: 'Oct 8' },
  { id: 'spotify', name: 'Spotify', status: 'Active', lastSeen: 'Yesterday', risk: 'Low', monthlyCost: 11.99, renewal: 'Oct 12' },
  { id: 'adobe', name: 'Adobe', status: 'Needs review', lastSeen: '3 days ago', risk: 'Medium', monthlyCost: 19.99, renewal: 'Oct 4' },
  { id: 'dropbox', name: 'Dropbox', status: 'Dormant', lastSeen: '8 months ago', risk: 'Medium', monthlyCost: 11.99, renewal: 'Oct 18' },
  { id: 'canva', name: 'Canva', status: 'Active', lastSeen: '2 days ago', risk: 'Low', monthlyCost: 0 },
  { id: 'linkedin', name: 'LinkedIn', status: 'Needs review', lastSeen: 'Last week', risk: 'High', monthlyCost: 0 },
  { id: 'github', name: 'GitHub', status: 'Active', lastSeen: 'Today', risk: 'Low', monthlyCost: 0 },
  { id: 'trello', name: 'Trello', status: 'Dormant', lastSeen: '11 months ago', risk: 'Medium', monthlyCost: 0 },
  { id: 'netflix', name: 'Netflix', status: 'Active', lastSeen: '4 days ago', risk: 'Low', monthlyCost: 15.49, renewal: 'Oct 22' },
  { id: 'figma', name: 'Figma', status: 'Active', lastSeen: 'Yesterday', risk: 'Low', monthlyCost: 15, renewal: 'Oct 15' },
  { id: 'evernote', name: 'Evernote', status: 'Dormant', lastSeen: '14 months ago', risk: 'Medium', monthlyCost: 0 },
  { id: 'amazon', name: 'Amazon', status: 'Active', lastSeen: 'This week', risk: 'Low', monthlyCost: 0 },
]

const guestDestinations = new Map([
  ...Object.entries(guestPages).map(([name, page]) => [name, page.path]),
  ...sampleAccounts.map((account) => [`sample_account_${account.id}`, `/demo/accounts/${account.id}`]),
])

export { guestDestinations, guestPages, sampleAccounts }
