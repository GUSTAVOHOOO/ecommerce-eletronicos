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
const opcoesLancamentoChromium = executablePath ? { launchOptions: { executablePath } } : {};

const PORTA = Number(process.env.PLAYWRIGHT_PORT ?? '3000');
const BASE_URL = process.env.PLAYWRIGHT_BASE_URL ?? `http://127.0.0.1:${PORTA}`;
const STUB_HOST = process.env.STUB_API_HOST ?? '127.0.0.1';
const STUB_PORT = Number(process.env.STUB_API_PORT ?? '4011');
const PRISM_HOST = process.env.PRISM_HOST ?? '127.0.0.1';
const PRISM_PORT = Number(process.env.PRISM_PORT ?? '4010');
const PRISM_URL = `http://${PRISM_HOST}:${PRISM_PORT}`;
const API_BASE_URL_EFETIVA = process.env.API_BASE_URL ?? PRISM_URL;
const USAR_STUB_PRISM = (() => {
  if (!process.env.API_BASE_URL) {
    return true;
  }
  try {
    const parsed = new URL(API_BASE_URL_EFETIVA);
    return (
      (parsed.hostname === '127.0.0.1' || parsed.hostname === 'localhost') &&
      Number(parsed.port || (parsed.protocol === 'https:' ? 443 : 80)) === PRISM_PORT
    );
  } catch {
    return false;
  }
})();

if (USAR_STUB_PRISM && !process.env.STUB_API_URL) {
  process.env.STUB_API_URL = `http://${STUB_HOST}:${STUB_PORT}`;
}

const HOLDOUT_IGNORE = ['**/holdout/**'];
const HOLDOUT_MATCH = ['**/holdout/**/*.spec.ts'];

function deveRegistrarProjetosHoldout(): boolean {
  if (process.env.PLAYWRIGHT_HOLDOUT === '1') {
    return true;
  }

  return process.argv.some(
    (arg, indice, argv) =>
      arg.startsWith('--project=holdout') ||
      ((arg === '--project' || arg === '-p') && Boolean(argv[indice + 1]?.startsWith('holdout'))),
  );
}

const EXECUTAR_HOLDOUT = deveRegistrarProjetosHoldout();
if (EXECUTAR_HOLDOUT) {
  // Propaga para processos worker do Playwright, que não recebem os flags CLI em process.argv.
  process.env.PLAYWRIGHT_HOLDOUT = '1';
}

const PROJETOS_PADRAO = [
  {
    name: 'mobile',
    testIgnore: HOLDOUT_IGNORE,
    use: {
      ...devices['Desktop Chrome'],
      ...opcoesLancamentoChromium,
      viewport: { width: 375, height: 812 },
      isMobile: true,
      hasTouch: true,
    },
  },
  {
    name: 'desktop',
    testIgnore: HOLDOUT_IGNORE,
    use: {
      ...devices['Desktop Chrome'],
      ...opcoesLancamentoChromium,
      viewport: { width: 1280, height: 800 },
    },
  },
  {
    name: 'firefox',
    testIgnore: HOLDOUT_IGNORE,
    use: {
      ...devices['Desktop Firefox'],
      viewport: { width: 1280, height: 800 },
    },
  },
  // WebKit (Desktop Safari) pendente (RNF-COM-01): o projeto webkit entra aqui quando o binário for instalado.
];

const PROJETOS_HOLDOUT = [
  {
    name: 'holdout-mobile',
    testMatch: HOLDOUT_MATCH,
    use: {
      ...devices['Desktop Chrome'],
      ...opcoesLancamentoChromium,
      viewport: { width: 375, height: 812 },
      deviceScaleFactor: 1,
      isMobile: true,
      hasTouch: true,
      reducedMotion: 'reduce' as const,
    },
  },
  {
    name: 'holdout-tablet',
    testMatch: HOLDOUT_MATCH,
    use: {
      ...devices['Desktop Chrome'],
      ...opcoesLancamentoChromium,
      viewport: { width: 768, height: 1024 },
      deviceScaleFactor: 1,
      hasTouch: true,
      reducedMotion: 'reduce' as const,
    },
  },
  {
    name: 'holdout-desktop',
    testMatch: HOLDOUT_MATCH,
    use: {
      ...devices['Desktop Chrome'],
      ...opcoesLancamentoChromium,
      viewport: { width: 1280, height: 800 },
      deviceScaleFactor: 1,
      reducedMotion: 'reduce' as const,
    },
  },
];

const servidorStub = {
  command: 'pnpm run e2e:stub',
  url: `${PRISM_URL}/categorias`,
  reuseExistingServer: !process.env.CI,
  timeout: 60_000,
  env: {
    STUB_API_HOST: STUB_HOST,
    STUB_API_PORT: String(STUB_PORT),
    PRISM_HOST,
    PRISM_PORT: String(PRISM_PORT),
  },
};

const servidorNext = {
  command: `pnpm start -p ${PORTA} -H 127.0.0.1`,
  url: BASE_URL,
  reuseExistingServer: !process.env.CI,
  timeout: 60_000,
  env: {
    NODE_ENV: 'production',
    API_BASE_URL: API_BASE_URL_EFETIVA,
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
};

export default defineConfig({
  testDir: './e2e',
  globalSetup: './e2e/global-setup.ts',
  snapshotPathTemplate: '{testDir}/__screenshots__/{projectName}/{testFileName}/{arg}-{platform}{ext}',
  updateSnapshots: 'none',
  fullyParallel: true,
  workers: process.env.PLAYWRIGHT_WORKERS ? Number(process.env.PLAYWRIGHT_WORKERS) : 2,
  timeout: 60_000,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  reporter: [['list']],
  expect: {
    toHaveScreenshot: {
      animations: 'disabled',
      threshold: 0.2,
      maxDiffPixelRatio: 0.01,
    },
  },
  use: {
    baseURL: BASE_URL,
    navigationTimeout: 15_000,
    trace: 'retain-on-failure',
  },
  projects: EXECUTAR_HOLDOUT ? [...PROJETOS_PADRAO, ...PROJETOS_HOLDOUT] : PROJETOS_PADRAO,
  webServer: USAR_STUB_PRISM ? [servidorStub, servidorNext] : [servidorNext],
});
