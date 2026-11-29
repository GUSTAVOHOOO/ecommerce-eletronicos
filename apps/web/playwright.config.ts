import fs from 'node:fs';
import path from 'node:path';
import { chromium, defineConfig, devices } from '@playwright/test';

function candidatosBinarioChromium(diretorioVersao: string): string[] {
  if (process.platform === 'win32') {
    return [
      path.join(diretorioVersao, 'chrome-win64', 'chrome.exe'),
      path.join(diretorioVersao, 'chrome-win', 'chrome.exe'),
    ];
  }
  if (process.platform === 'darwin') {
    return [
      path.join(
        diretorioVersao,
        'chrome-mac-arm64',
        'Google Chrome for Testing.app',
        'Contents',
        'MacOS',
        'Google Chrome for Testing',
      ),
      path.join(
        diretorioVersao,
        'chrome-mac-x64',
        'Google Chrome for Testing.app',
        'Contents',
        'MacOS',
        'Google Chrome for Testing',
      ),
      path.join(diretorioVersao, 'chrome-mac', 'Chromium.app', 'Contents', 'MacOS', 'Chromium'),
    ];
  }
  return [
    path.join(diretorioVersao, 'chrome-linux64', 'chrome'),
    path.join(diretorioVersao, 'chrome-linux', 'chrome'),
  ];
}

function resolverExecutavelChromium(): string | undefined {
  const viaAmbiente =
    process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH?.trim() ||
    process.env.PLAYWRIGHT_EXECUTABLE_PATH?.trim();
  if (viaAmbiente) {
    return viaAmbiente;
  }

  let caminhoPadrao: string;
  try {
    caminhoPadrao = chromium.executablePath();
  } catch {
    return undefined;
  }

  if (fs.existsSync(caminhoPadrao)) {
    return undefined;
  }

  // Fallback para ambientes locais sem a revisão exata do Chromium esperada pelo pacote.
  const diretorioCache = path.resolve(caminhoPadrao, '..', '..', '..');
  try {
    const pastasChromium = fs
      .readdirSync(diretorioCache, { withFileTypes: true })
      .filter((entrada) => entrada.isDirectory() && /^chromium-\d+$/.test(entrada.name))
      .sort((a, b) => Number(b.name.slice(9)) - Number(a.name.slice(9)));

    for (const pasta of pastasChromium) {
      const diretorioVersao = path.join(diretorioCache, pasta.name);
      for (const candidato of candidatosBinarioChromium(diretorioVersao)) {
        if (fs.existsSync(candidato)) {
          return candidato;
        }
      }
    }
  } catch {
    return undefined;
  }

  return undefined;
}

const executablePath = resolverExecutavelChromium();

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
    trace: 'retain-on-failure',
    launchOptions: executablePath ? { executablePath } : undefined,
  },
  projects: [
    {
      name: 'mobile',
      use: {
        ...devices['Desktop Chrome'],
        viewport: { width: 375, height: 812 },
        isMobile: true,
        hasTouch: true,
      },
    },
    {
      name: 'desktop',
      use: {
        ...devices['Desktop Chrome'],
        viewport: { width: 1280, height: 800 },
      },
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
