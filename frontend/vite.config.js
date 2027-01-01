import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const frontendRoot = dirname(fileURLToPath(import.meta.url))
const e2eAliases = process.env.DPT_E2E_AUTH === 'true'
  ? [{ find: './firebaseClient', replacement: resolve(frontendRoot, 'tests/fixtures/firebaseClient.e2e.js') }]
  : []

export default defineConfig({
  plugins: [react()],
  base: './',
  resolve: { alias: e2eAliases },
  server: { port: 5173 },
})
