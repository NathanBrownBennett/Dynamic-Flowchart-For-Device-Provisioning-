const { defineConfig, devices } = require('@playwright/test');

module.exports = defineConfig({
  testDir: './tests/e2e',
  timeout: 60_000,
  expect: { timeout: 10_000 },
  fullyParallel: false,
  retries: 0,
  reporter: [['list'], ['html', { outputFolder: 'playwright-report', open: 'never' }]],
  use: {
    baseURL: 'http://127.0.0.1:8012',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    video: 'retain-on-failure'
  },
  projects: [
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'] }
    }
  ],
  webServer: {
    command: 'DPT_E2E_AUTH=true npm run build --prefix frontend -- --outDir /tmp/dpt-device-provisioning-e2e-dist --emptyOutDir && FRONTEND_DIST=/tmp/dpt-device-provisioning-e2e-dist DATABASE_PATH=/tmp/device-provisioning-toolkit-e2e.db ALLOW_SAMPLE_DATA=true PORT=8012 SERVE_FRONTEND_AT_ROOT=true PYTHONDONTWRITEBYTECODE=1 python app.py',
    port: 8012,
    timeout: 120_000,
    reuseExistingServer: false
  }
});
