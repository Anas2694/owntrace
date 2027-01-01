import assert from 'node:assert/strict'
import test from 'node:test'
import { isGuestPath } from '../src/features/trace/guest-paths.js'
import { openedTarget } from '../src/features/trace/trace-target.js'
import { initialAccounts } from '../src/demo/data.js'

const account = 'a'.repeat(24)
const opened = (pathname, search = '') => openedTarget({ pathname, search, state: { openedByTrace: true } })

test('the visitor guide appears on public pages only', () => {
  for (const path of ['/', '/login', '/register', '/terms', '/privacy-policy', '/demo', '/demo/accounts/linkedin']) assert.equal(isGuestPath(path), true, path)
  for (const path of ['/dashboard', '/accounts', '/trace', '/settings', '/demography']) assert.equal(isGuestPath(path), false, path)
})

test('the sample account holds what the guide says it does', () => {
  assert.equal(initialAccounts.length, 12)
  assert.equal(initialAccounts.filter((item) => item.cost > 0).length, 6)
})

test('the pointer marks a record when TRACE opened one, else the page, and nothing on ordinary visits', () => {
  assert.deepEqual(opened(`/accounts/${account}`), { look: `#dx-main [data-trace-entity="${account}"]`, doing: 'Here it is', isRecord: true })
  assert.equal(opened('/orders', `?focus=${account}`).isRecord, true)
  assert.equal(opened('/orders', '?focus="]x').isRecord, false)
  assert.equal(opened('/login').isRecord, false)
  assert.equal(openedTarget({ pathname: `/accounts/${account}`, search: '', state: null }), null)
})
