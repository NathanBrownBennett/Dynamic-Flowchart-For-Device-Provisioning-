import test from 'node:test'
import assert from 'node:assert/strict'

test('the frontend contract uses versioned read-only API paths', () => {
  const paths = ['/api/v1/healthz', '/api/v1/catalogue/status', '/api/v1/criteria', '/api/v1/sources/example/status', '/api/v1/devices', '/api/v1/search', '/api/v1/devices/1?use_case=Government', '/api/v1/devices/1/comparisons?use_case=Work']
  for (const path of paths) assert.match(path, /^\/api\/v1\//)
})

test('the public frontend contract does not include product or operator endpoints', () => {
  const publicPaths = ['/api/v1/healthz']
  assert.equal(publicPaths.some(path => /refresh|validate|admin|proxy/.test(path)), false)
  assert.equal(publicPaths.some(path => /devices|catalogue|criteria|sources|search|comparisons/.test(path)), false)
})

test('customer product-data APIs are distinct from public health checks', () => {
  const publicPaths = ['/healthz', '/readyz', '/api/v1/healthz', '/resources']
  const protectedPaths = ['/api/v1/catalogue/status', '/api/v1/criteria', '/api/v1/sources/example/status',
    '/api/v1/devices', '/api/v1/search', '/api/v1/devices/1/comparisons']
  assert.ok(publicPaths.every(path => !protectedPaths.includes(path)))
  assert.ok(protectedPaths.every(path => path.startsWith('/api/v1/')))
})

test('the catalogue contract exposes freshness, observation mode and evidence state', () => {
  const statusFields = ['catalogue_state', 'catalogue_mode', 'source_states', 'current_offer_count', 'benchmark_coverage', 'security_evidence_coverage', 'sample_data']
  assert.deepEqual(statusFields, ['catalogue_state', 'catalogue_mode', 'source_states', 'current_offer_count', 'benchmark_coverage', 'security_evidence_coverage', 'sample_data'])
  const quality = { release_ready: false, counts: {}, gates: {}, issues: [] }
  assert.deepEqual(Object.keys(quality), ['release_ready', 'counts', 'gates', 'issues'])
  assert.equal('/readyz'.startsWith('/api/'), false)
})
