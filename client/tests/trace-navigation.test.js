import assert from 'node:assert/strict'
import { test } from 'node:test'
import { actionDestination, savedLinkDestination, sourceAction } from '../src/features/trace/trace-navigation.js'
import { advance, retrievalSteps } from '../src/features/trace/trace-steps.js'

const account = 'a'.repeat(24)

test('TRACE opens the real page for structured known destinations only', () => {
  assert.equal(actionDestination({ type: 'open_account', accountId: account }), `/accounts/${account}`)
  assert.equal(actionDestination({ type: 'show_subscriptions' }), '/subscriptions')
  assert.equal(actionDestination({ type: 'close_preview' }), '/trace')
  assert.equal(actionDestination({ type: 'show_mail_insights', category: 'jobs', kind: 'applications', status: 'rejected', search: 'Acme', page: 2 }), '/top-k?category=jobs&kind=applications&status=rejected&search=Acme&page=2&limit=6')
  assert.equal(actionDestination({ type: 'navigate_to_page', page: 'orders' }), '/orders')
  assert.equal(actionDestination({ type: 'open_order', orderId: 'c'.repeat(24) }), `/orders?focus=${'c'.repeat(24)}`)
  assert.equal(actionDestination({ type: 'navigate_to_page', page: 'settings' }), '/settings')
  assert.equal(actionDestination({ type: 'focus_entity', entityType: 'subscription', entityId: 'b'.repeat(24), page: 3 }), `/subscriptions?page=3&focus=${'b'.repeat(24)}`)
  for (const refused of [null, {}, { type: 'open_order', orderId: '../foreign' }, { type: 'open_account', accountId: '../other-user' }, { type: 'navigate_to_page', page: 'https://example.com' }, { type: 'navigate_to_page', page: '//example.com' }]) assert.equal(actionDestination(refused), null)
})

test('links saved from the old TRACE preview lead to the same real page', () => {
  assert.equal(savedLinkDestination({ pathname: '/trace/view/subscriptions', search: '' }), '/subscriptions')
  assert.equal(savedLinkDestination({ pathname: `/trace/view/accounts/${account}`, search: '' }), `/accounts/${account}`)
  assert.equal(savedLinkDestination({ pathname: '/trace', search: `?panel=accounts&entity=${account}&chat=owned` }), `/accounts/${account}`)
  assert.equal(savedLinkDestination({ pathname: '/trace', search: '?category=jobs&panel=top-k&chat=owned' }), '/top-k?category=jobs')
})

test('old preview links cannot reach pages the preview refused', () => {
  for (const [pathname, search] of [['/trace', ''], ['/trace', '?chat=owned'], ['/trace', '?panel=https://example.com'], ['/trace', '?panel=accounts&entity=../other'], ['/trace', `?panel=orders&entity=${account}`], ['/trace', '?panel=settings'], ['/trace/view/settings', ''], ['/trace/view/connect/gmail', ''], ['/trace/view//example.com', '']]) assert.equal(savedLinkDestination({ pathname, search }), null, pathname + search)
})

test('older saved mail sources recover the answer filters without changing unrelated sources', () => {
  const source = { action: { type: 'navigate_to_page', page: 'top-k' } }
  const query = { category: 'jobs', kind: 'applications', status: 'rejected', search: 'Acme', page: 2 }
  assert.deepEqual(sourceAction(source, { grounding: [{ tool: 'query_mail_insights', query }] }), { type: 'show_mail_insights', ...query })
  assert.deepEqual(sourceAction(source, { grounding: [] }), source.action)
  assert.deepEqual(sourceAction(source, { grounding: [{ tool: 'query_mail_insights', query: { ...query, search: 'x'.repeat(100) } }] }), source.action)
})

test('an answer lists each record request once and hides internal tools', () => {
  const grounding = [{ tool: 'get', query: { path: '/api/subscriptions?limit=1' }, retrievedAt: 'now' }, { tool: 'get', query: { path: '/api/subscriptions?limit=1' }, retrievedAt: 'now' }, { tool: 'navigate_to_page', query: { page: 'orders' } }, { tool: 'query_mail_insights', query: { category: 'jobs', search: '' }, retrievedAt: 'now' }]
  assert.deepEqual(retrievalSteps({ grounding }), [
    { name: 'Subscriptions', request: 'GET /api/subscriptions?limit=1', retrievedAt: 'now' },
    { name: 'Mail insights', request: 'GET /api/top-k/groups?category=jobs', retrievedAt: 'now' },
  ])
  assert.deepEqual(retrievalSteps({}), [])
})

test('a repeated progress step moves to the end instead of appearing twice', () => {
  assert.deepEqual(advance(advance(['Looking'], 'Thinking…'), 'Looking'), ['Thinking…', 'Looking'])
})
