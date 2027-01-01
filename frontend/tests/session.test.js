import test from 'node:test'
import assert from 'node:assert/strict'
import { clearAccessOnAuthStateError, verifyEntitlementForUser } from '../src/session.js'

test('signed-out state clears the API token provider without making a request', async () => {
  let provider = () => 'stale-token'
  let checked = false
  const result = await verifyEntitlementForUser(null, {
    setTokenProvider: (value) => { provider = value },
    checkEntitlement: async () => { checked = true },
  })
  assert.equal(result.state, 'signed-out')
  assert.equal(provider, null)
  assert.equal(checked, false)
})

test('signed-in account is entitled only after the backend gate succeeds', async () => {
  let provider
  let refreshed = 0
  const result = await verifyEntitlementForUser({ getIdToken: async () => { refreshed++; return 'fresh-token' } }, {
    setTokenProvider: (value) => { provider = value },
    checkEntitlement: async () => ({ api_version: 'v1' }),
  })
  assert.equal(result.state, 'entitled')
  assert.equal(refreshed, 0)
  assert.equal(await provider(), 'fresh-token')
  assert.equal(refreshed, 1)
})

test('denied, expired and unavailable backend checks never grant access', async (t) => {
  for (const [status, expected] of [[403, 'denied'], [401, 'reauthenticate'], [503, 'unavailable']]) {
    await t.test(`${status} maps to ${expected}`, async () => {
      let provider = null
      const result = await verifyEntitlementForUser({ getIdToken: async () => 'fresh-token' }, {
        setTokenProvider: (value) => { provider = value },
        checkEntitlement: async () => { throw Object.assign(new Error('blocked'), { status }) },
      })
      assert.equal(result.state, expected)
      assert.equal(provider, null)
    })
  }
})

test('a stale entitlement failure cannot clear a newer account token provider', async () => {
  let rejectCheck
  const pendingCheck = new Promise((_resolve, reject) => { rejectCheck = reject })
  let currentProvider = null
  let current = true

  const staleVerification = verifyEntitlementForUser(
    { getIdToken: async () => 'account-a-token' },
    {
      setTokenProvider: (value) => { currentProvider = value },
      checkEntitlement: () => pendingCheck,
      isCurrent: () => current,
    },
  )

  await new Promise((resolve) => setImmediate(resolve))
  current = false
  const accountBProvider = async () => 'account-b-token'
  currentProvider = accountBProvider
  rejectCheck(Object.assign(new Error('late denial'), { status: 403 }))

  assert.deepEqual(await staleVerification, { state: 'denied' })
  assert.equal(currentProvider, accountBProvider)
  assert.equal(await currentProvider(), 'account-b-token')
})

test('Firebase auth observer errors clear the token and all cached product data', () => {
  const changes = []
  let tokenProvider = async () => 'previously-entitled-token'
  let entitled = true
  clearAccessOnAuthStateError({
    setTokenProvider: (provider) => { tokenProvider = provider },
    setEntitled: (value) => { entitled = value },
    clearProductData: () => changes.push('cleared'),
  })

  assert.equal(tokenProvider, null)
  assert.equal(entitled, false)
  assert.deepEqual(changes, ['cleared'])
})
