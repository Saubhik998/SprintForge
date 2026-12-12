import { defineConfig, devices } from '@playwright/test'
import { randomUUID } from 'node:crypto'
const external = process.env.E2E_BASE_URL
const baseURL = external ?? 'http://localhost:5183'
const database = `sprintforge_test_e2e_${randomUUID().replaceAll('-', '')}`
process.env.SPRINTFORGE_E2E_DATABASE = database
export default defineConfig({
  testDir: './e2e',
  globalTeardown: './e2e/cleanup.ts',
  fullyParallel: false,
  workers: 1,
  timeout: 90000,
  expect: { timeout: 12000 },
  reporter: [['list'], ['html', { open: 'never' }]],
  use: {
    baseURL,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    ...devices['Desktop Chrome'],
    viewport: { width: 1440, height: 960 },
  },
  webServer: external
    ? undefined
    : [
        {
          command:
            'dotnet run --no-launch-profile --project ../backend/src/SprintForge.Api -c Release --no-build --urls http://127.0.0.1:5085',
          url: 'http://127.0.0.1:5085/health/ready',
          timeout: 60000,
          reuseExistingServer: false,
          env: {
            ASPNETCORE_ENVIRONMENT: 'Development',
            Mongo__Database: database,
            App__AllowedOrigin: baseURL,
          },
        },
        {
          command: 'npm run dev -- --port 5183 --strictPort --bypass-lock',
          url: baseURL,
          timeout: 60000,
          reuseExistingServer: false,
          env: {
            API_PROXY_TARGET: 'http://127.0.0.1:5085',
            E2E_VITE_CACHE_DIR: 'node_modules/.vite-e2e',
          },
        },
      ],
})
