import fs from 'node:fs';
import { defineConfig, devices } from '@playwright/test';

const CHROMIUM_LOCAL_FALLBACK =
  'C:\\Users\\Windows 11\\AppData\\Local\\ms-playwright\\chromium-1254\\chrome-win64\\chrome.exe';

const executablePath = fs.existsSync(CHROMIUM_LOCAL_FALLBACK)
  ? CHROMIUM_LOCAL_FALLBACK
  : undefined;

const PORTA = Number(process.env.PLAYWRIGHT_PORT ?? '3000');
const BASE_URL = process.env.PLAYWRIGHT_BASE_URL ?? `http://127.0.0.1:${PORTA}`;

export default defineConfig({
  testDir: './e2e',
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  reporter: [['list']],
  use: {
    baseURL: BASE_URL,
    trace: 'on-first-retry',
    launchOptions: executablePath ? { executablePath } : undefined,
  },
  projects: [
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'] },
    },
  ],
  webServer: {
    command: `pnpm start -p ${PORTA} -H 127.0.0.1`,
    url: BASE_URL,
    reuseExistingServer: !process.env.CI,
    timeout: 60_000,
    env: {
      NODE_ENV: 'production',
      API_BASE_URL: process.env.API_BASE_URL ?? 'http://localhost:3001/v1',
      APP_BASE_URL: process.env.APP_BASE_URL ?? BASE_URL,
      COOKIE_SECRET:
        process.env.COOKIE_SECRET ??
        'dev_cookie_secret_nao_usar_em_producao_0123456789abcdef0123456789abcdef',
      BFF_PROXY_SHARED_SECRET:
        process.env.BFF_PROXY_SHARED_SECRET ??
        'dev_bff_proxy_secret_nao_usar_em_producao_abcdef0123456789abcdef01234567',
      SSE_MOCK_ENABLED: 'false',
      NEXT_PUBLIC_APP_NAME: process.env.NEXT_PUBLIC_APP_NAME ?? 'Loja de Eletrônicos',
    },
  },
});
