import { defineConfig, devices } from '@playwright/test'

const externalUrl = process.env.SNAPBOOTH_TEST_URL
const baseURL = externalUrl ?? 'http://localhost:4173'

export default defineConfig({
  testDir: './tests',
  timeout: 45_000,
  use: { baseURL },
  webServer: externalUrl ? undefined : {
    command: 'npm run dev -- --port 4173 --strictPort',
    url: baseURL,
    reuseExistingServer: !process.env.CI,
  },
  projects: [
    {
      name: 'chromium',
      use: {
        ...devices['Desktop Chrome'],
        launchOptions: { args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'] },
      },
    },
    {
      name: 'firefox',
      use: {
        ...devices['Desktop Firefox'],
        launchOptions: {
          firefoxUserPrefs: {
            'media.navigator.streams.fake': true,
            'media.navigator.permission.disabled': true,
          },
        },
      },
    },
  ],
})
