import test from 'node:test'
import assert from 'node:assert/strict'
import { fetchCatalogueStatus, setAuthFailureHandler, setAuthTokenProvider } from '../src/api.js'

test('a licensing-service outage is surfaced to the signed-in app so protected data can be cleared', async () => {
  const originalFetch = globalThis.fetch
  const statuses = []
  setAuthTokenProvider(async () => 'fixture-token')
  setAuthFailureHandler((status) => statuses.push(status))
  globalThis.fetch = async () => new Response(JSON.stringify({ error: 'licensing_service_unavailable' }), {
    status: 503,
    headers: { 'Content-Type': 'application/json' },
  })

  try {
    await assert.rejects(fetchCatalogueStatus(), (error) => error.status === 503)
    assert.deepEqual(statuses, [503])
  } finally {
    globalThis.fetch = originalFetch
    setAuthTokenProvider(null)
    setAuthFailureHandler(null)
  }
})

test('a failed Firebase token refresh clears the current authorized view before sending a request', async () => {
  const originalFetch = globalThis.fetch
  const statuses = []
  setAuthTokenProvider(async () => { throw new Error('token refresh failed') })
  setAuthFailureHandler((status) => statuses.push(status))
  let requestSent = false
  globalThis.fetch = async () => {
    requestSent = true
    return new Response('{}', { status: 200, headers: { 'Content-Type': 'application/json' } })
  }

  try {
    await assert.rejects(fetchCatalogueStatus(), /token refresh failed/)
    assert.deepEqual(statuses, [401])
    assert.equal(requestSent, false)
  } finally {
    globalThis.fetch = originalFetch
    setAuthTokenProvider(null)
    setAuthFailureHandler(null)
  }
})
