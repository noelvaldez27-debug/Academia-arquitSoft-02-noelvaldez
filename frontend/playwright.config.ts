import { defineConfig, devices } from '@playwright/test';

const canal = process.env.PLAYWRIGHT_CHANNEL;
const puerto = process.env.PLAYWRIGHT_PORT ?? '4173';

export default defineConfig({
  testDir: './e2e',
  fullyParallel: true,
  reporter: [['list'], ['html', { outputFolder: 'playwright-report', open: 'never' }]],
  use: { baseURL: `http://127.0.0.1:${puerto}`, screenshot: 'only-on-failure' },
  projects: [
    { name: 'escritorio', use: { ...devices['Desktop Chrome'], channel: canal } },
    { name: 'movil', use: { ...devices['Pixel 7'], channel: canal } },
  ],
  webServer: {
    // En Windows Playwright lanza el comando mediante cmd.exe; el proceso hijo Vite puede quedar huérfano.
    // Para ejecuciones controladas, se admite arrancar Vite externamente y reutilizarlo para que el runner cierre.
    command: `node ./node_modules/vite/bin/vite.js preview --host 127.0.0.1 --port ${puerto} --strictPort`,
    url: `http://127.0.0.1:${puerto}`,
    reuseExistingServer: process.env.PLAYWRIGHT_REUSE_SERVER === 'true',
  },
});
