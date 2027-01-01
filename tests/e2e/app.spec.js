const { test, expect } = require('@playwright/test');
const fs = require('node:fs');

const firebaseConfig = {
  apiKey: 'AIzaSyDPTTestConfigurationOnly000000000000',
  authDomain: 'dpt-test.invalid',
  projectId: 'dpt-browser-tests',
  appId: '1:123456789:web:test-only',
};

test.beforeEach(async ({ page }) => {
  await page.route('**/api/v1/auth/config', (route) => route.fulfill({
    status: 200,
    contentType: 'application/json',
    body: JSON.stringify(firebaseConfig),
  }));
});

test('built brand mark is served at its public application URL', async ({ request }) => {
  const mark = await request.get('/dpt-mark.svg');
  expect(mark.status()).toBe(200);
  expect(mark.headers()['content-type']).toContain('image/svg+xml');
  expect(await mark.text()).toContain('<svg');
});

test('public shell is available while catalogue requests remain gated when signed out', async ({ page }) => {
  const protectedRequests = [];
  page.on('request', (request) => {
    if (/\/api\/v1\/(devices|search|criteria|catalogue\/status)/.test(request.url())) protectedRequests.push(request.url());
  });
  await page.goto('/');

  await expect(page.getByRole('heading', { name: /Find a device that fits/i })).toBeVisible();
  await expect(page.getByRole('heading', { name: /Sign in to browse devices/i })).toBeVisible();
  await expect(page.getByRole('button', { name: /Continue with Google/i })).toBeVisible();
  await expect(page.getByRole('link', { name: /Create or manage your BStudioB account/i }))
    .toHaveAttribute('href', 'https://bstudiob.co.uk/myaccount/');
  await expect(page.getByRole('heading', { name: /Tell us what you need/i })).toHaveCount(0);
  await expect(page.locator('.device-card')).toHaveCount(0);
  expect(protectedRequests).toEqual([]);
});

test('registered but unlicensed account is denied without catalogue data requests', async ({ page }) => {
  let catalogueDataRequests = 0;
  await page.route('**/api/v1/catalogue/status', (route) => route.fulfill({
    status: 403,
    contentType: 'application/json',
    body: JSON.stringify({ error: 'product_entitlement_required' }),
  }));
  await page.route('**/api/v1/(criteria|devices|search)**', (route) => {
    catalogueDataRequests += 1;
    return route.fulfill({ json: { items: [], total: 0 } });
  });

  await page.goto('/');
  await page.getByRole('button', { name: /Continue with Google/i }).click();
  await expect(page.getByText(/does not have an active Device Provisioning Toolkit licence/i)).toBeVisible();
  await expect(page.getByRole('heading', { name: /Tell us what you need/i })).toHaveCount(0);
  expect(catalogueDataRequests).toBe(0);
});

test('unverified email account is blocked before entitlement or catalogue requests', async ({ page }) => {
  let protectedRequests = 0;
  page.on('request', (request) => {
    if (/\/api\/v1\/(catalogue\/status|criteria|devices|search)/.test(request.url())) protectedRequests += 1;
  });
  await page.goto('/');
  await page.getByLabel('BStudioB account email').fill('unverified@example.invalid');
  await page.getByLabel('BStudioB account password').fill('test-only-password');
  await page.getByRole('button', { name: /Sign in with email/i }).click();
  await expect(page.getByText(/Verify this email address through your BStudioB account/i)).toBeVisible();
  await expect(page.getByRole('heading', { name: /Tell us what you need/i })).toHaveCount(0);
  expect(protectedRequests).toBe(0);
});

test('verified email sign-in carries a bearer token to the protected API', async ({ page }) => {
  const authHeaders = [];
  await page.route('**/api/v1/catalogue/status', (route) => {
    authHeaders.push(route.request().headers().authorization);
    return route.fulfill({ json: { api_version: 'v1', product_count: 0, current_offer_count: 0, catalogue_state: 'empty' } });
  });
  await page.route('**/api/v1/criteria', (route) => route.fulfill({ json: { categories: [], brands: [], operating_systems: [], work_profiles: [] } }));
  await page.route('**/api/v1/devices**', (route) => route.fulfill({ json: { items: [], total: 0, page: 1, page_size: 50 } }));

  await page.goto('/');
  await page.getByLabel('BStudioB account email').fill('licensed@example.invalid');
  await page.getByLabel('BStudioB account password').fill('test-only-password');
  await page.getByRole('button', { name: /Sign in with email/i }).click();
  await expect(page.getByRole('heading', { name: 'Current catalogue' })).toBeVisible();
  expect(authHeaders).toContain('Bearer dpt-e2e-entitled-token');
});

test('header sign-in button starts Google sign-in rather than email sign-in', async ({ page }) => {
  await page.route('**/api/v1/catalogue/status', (route) => route.fulfill({
    json: { api_version: 'v1', product_count: 0, current_offer_count: 0, catalogue_state: 'empty' },
  }));
  await page.route('**/api/v1/criteria', (route) => route.fulfill({ json: { categories: [], brands: [], operating_systems: [], work_profiles: [] } }));
  await page.route('**/api/v1/devices**', (route) => route.fulfill({ json: { items: [], total: 0, page: 1, page_size: 50 } }));

  await page.goto('/');
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page.getByRole('banner').getByRole('button', { name: 'Sign out', exact: true })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Current catalogue' })).toBeVisible();
});

test('a licensing outage clears previously loaded product data from the active page', async ({ page }) => {
  let deviceRequests = 0;
  await page.route('**/api/v1/catalogue/status', (route) => route.fulfill({
    json: { api_version: 'v1', product_count: 1, current_offer_count: 0, catalogue_state: 'current' },
  }));
  await page.route('**/api/v1/criteria', (route) => route.fulfill({ json: { categories: [], brands: [], operating_systems: [], work_profiles: [] } }));
  await page.route('**/api/v1/devices**', (route) => {
    deviceRequests += 1;
    if (deviceRequests > 1) {
      return route.fulfill({ status: 503, json: { error: 'licensing_service_unavailable' } });
    }
    return route.fulfill({ json: { items: [{
      id: 1,
      name: 'Private licensed device',
      category: 'Laptop',
      os: 'Windows 11',
      ram: 8,
      storage: 256,
      security: { score: 70, level: 'Good' },
      offers: [],
      catalogue: { source: 'fixture' },
    }], total: 1, page: 1, page_size: 50 } });
  });

  await page.goto('/');
  await page.getByLabel('BStudioB account email').fill('licensed@example.invalid');
  await page.getByLabel('BStudioB account password').fill('test-only-password');
  await page.getByRole('button', { name: /Sign in with email/i }).click();
  await expect(page.getByRole('button', { name: /Review Private licensed device/i })).toBeVisible();
  await page.getByRole('button', { name: /Show recommendations/i }).click();
  await expect(page.getByText(/Access could not be checked because the licensing service is unavailable/i)).toBeVisible();
  await expect(page.getByRole('button', { name: /Review Private licensed device/i })).toHaveCount(0);
  await expect(page.getByRole('heading', { name: 'Sign in to browse devices' })).toBeVisible();
});

test('a direct device link resumes its protected detail request after sign-in', async ({ page }) => {
  const detailHeaders = [];
  await page.route('**/api/v1/catalogue/status', (route) => route.fulfill({
    json: { api_version: 'v1', product_count: 1, current_offer_count: 0, catalogue_state: 'current' },
  }));
  await page.route('**/api/v1/criteria', (route) => route.fulfill({ json: { categories: [], brands: [], operating_systems: [], work_profiles: [] } }));
  await page.route('**/api/v1/devices?**', (route) => route.fulfill({ json: { items: [], total: 0, page: 1, page_size: 50 } }));
  await page.route('**/api/v1/devices/1?**', (route) => {
    detailHeaders.push(route.request().headers().authorization);
    return route.fulfill({ json: { api_version: 'v1', item: {
      id: 1,
      name: 'Deep-linked licensed device',
      category: 'Laptop',
      os: 'Windows 11',
      security: { score: null, level: 'Unrated', limitations: [] },
      benchmark: {},
      catalogue: { source: 'fixture' },
      offers: [],
      evidence_completeness: {},
    } } });
  });
  await page.route('**/api/v1/devices/1/comparisons**', (route) => route.fulfill({ json: { items: [], total: 0 } }));

  await page.goto('/#device/1');
  await page.getByLabel('BStudioB account email').fill('licensed@example.invalid');
  await page.getByLabel('BStudioB account password').fill('test-only-password');
  await page.getByRole('button', { name: /Sign in with email/i }).click();
  await expect(page.getByRole('heading', { name: 'Deep-linked licensed device' })).toBeVisible();
  expect(detailHeaders).toContain('Bearer dpt-e2e-entitled-token');
});

test('licensed Mac detail offers MacDexSec after purchase and includes it in the summary', async ({ page }) => {
  await page.route('**/api/v1/catalogue/status', (route) => route.fulfill({
    json: { api_version: 'v1', product_count: 1, current_offer_count: 0, catalogue_state: 'current' },
  }));
  await page.route('**/api/v1/criteria', (route) => route.fulfill({ json: { categories: [], brands: [], operating_systems: [], work_profiles: [] } }));
  await page.route('**/api/v1/devices?**', (route) => route.fulfill({ json: { items: [], total: 0, page: 1, page_size: 50 } }));
  await page.route('**/api/v1/devices/901?**', (route) => route.fulfill({ json: { api_version: 'v1', item: {
    id: 901, name: 'Fixture Mac', os: 'macOS', category: 'Laptop',
    security: { score: null, level: 'Unrated', limitations: [] },
    benchmark: {}, catalogue: { source: 'fixture' }, offers: [], evidence_completeness: {},
  } } }));
  await page.route('**/api/v1/devices/901/comparisons**', (route) => route.fulfill({ json: { items: [], total: 0 } }));

  await page.goto('/#device/901');
  await page.getByLabel('BStudioB account email').fill('licensed@example.invalid');
  await page.getByLabel('BStudioB account password').fill('test-only-password');
  await page.getByRole('button', { name: /Sign in with email/i }).click();
  await expect(page.getByRole('heading', { name: 'Audit your Mac when it arrives.' })).toBeVisible();
  await expect(page.getByRole('link', { name: /Get MacDexSec/i }))
    .toHaveAttribute('href', 'https://bstudiob.co.uk/macdexsec.html#downloads');
  await expect(page.locator('.mac-audit-card')).toContainText('Reports stay on your Mac');
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: /Download summary/i }).click();
  const summary = fs.readFileSync(await (await download).path(), 'utf8');
  expect(summary).toContain('MacDexSec download: https://bstudiob.co.uk/macdexsec.html#downloads');
});

test('public methodology and invite-only wording remain available', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: /How scoring works/i }).click();
  await expect(page.getByRole('heading', { name: /Simple decisions, clearly explained/i })).toBeVisible();
  await page.getByRole('button', { name: /Why DPT/i }).click();
  await expect(page.getByRole('heading', { name: /Buying a device is also a security decision/i })).toBeVisible();
  await expect(page.locator('.pilot-badge')).toContainText(/Invite-only pilot/i);
  await expect(page.locator('footer')).toContainText(/active central licence is required/i);
});

test('operator refresh remains unavailable to public users', async ({ request }) => {
  const response = await request.post('/async-refresh');
  expect(response.status()).toBe(503);
  expect((await response.json()).error).toBe('operator action is disabled');
});
