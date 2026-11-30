/* eslint-disable @typescript-eslint/no-require-imports -- arquivo CommonJS (.cjs) carregado pelo LHCI */
'use strict';

const fs = require('node:fs');
const path = require('node:path');

const PORTA = Number(process.env.LHCI_PORT ?? '3100');
const BASE_URL = `http://127.0.0.1:${PORTA}`;

// A Home ('/') consome GET /categorias e GET /produtos via BFF; o script `lhci:autorun`
// (`scripts/front-loop/rodar-lhci-stub.mjs`) garante o stub+Prism ativo em 127.0.0.1:4010
// para auditar a Home real (com cards de produtos, e nao `error.tsx`). Estes fallbacks
// apenas satisfazem instrumentation.ts (validarEnvWeb) caso apps/web/.env nao exista (ex.: CI limpo).
const ENV_FALLBACK_LHCI = {
  API_BASE_URL: 'http://127.0.0.1:4010',
  APP_BASE_URL: BASE_URL,
  COOKIE_SECRET: 'dev_cookie_secret_nao_usar_em_producao_0123456789abcdef0123456789abcdef',
  BFF_PROXY_SHARED_SECRET:
    'dev_bff_proxy_secret_nao_usar_em_producao_abcdef0123456789abcdef01234567',
  SSE_MOCK_ENABLED: 'false',
  NEXT_PUBLIC_APP_NAME: 'Loja de Eletrônicos',
};

for (const [chave, valor] of Object.entries(ENV_FALLBACK_LHCI)) {
  if (!process.env[chave]) {
    process.env[chave] = valor;
  }
}

function candidatosBinarioChromium(diretorioVersao) {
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

function resolverChromePath() {
  const viaAmbiente =
    process.env.CHROME_PATH?.trim() ||
    process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH?.trim() ||
    process.env.PLAYWRIGHT_EXECUTABLE_PATH?.trim();
  if (viaAmbiente) {
    return viaAmbiente;
  }

  let caminhoPadrao;
  try {
    const { chromium } = require('@playwright/test');
    caminhoPadrao = chromium.executablePath();
  } catch {
    return undefined;
  }

  if (caminhoPadrao && fs.existsSync(caminhoPadrao)) {
    return caminhoPadrao;
  }

  // Fallback portátil para o cache do Playwright quando a revisão instalada difere do pacote.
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

const chromePath = resolverChromePath();
const portaEscapada = String(PORTA).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * Lighthouse CI (LHCI) calibrado para `apps/web` — executado SOMENTE no nível `verify:main`.
 *
 * Calibração medida em 29/11/2026 sobre build de produção (`next build && next start`):
 * - `/`:              resource-summary:script:size = 153.727 bytes (9 scripts) -> teto 185.000 bytes (~+20,3%)
 * - `/design-system`: resource-summary:script:size = 158.579 bytes (9 scripts) -> teto 191.000 bytes (~+20,4%)
 *
 * `numberOfRuns: 3` (reduzido de 5): 5 corridas × 2 rotas (10 corridas) levaram 163,1 s (> 120 s)
 * localmente; 3 corridas mantêm a agregação por mediana dentro do orçamento de tempo do `verify:main`.
 * Relatórios gravados apenas em disco local (`apps/web/.lighthouseci/`, ignorado no git).
 */
module.exports = {
  ci: {
    collect: {
      startServerCommand: `pnpm exec next start -p ${PORTA} -H 127.0.0.1`,
      startServerReadyPattern: 'Ready in|started server|listening',
      startServerReadyTimeout: 30_000,
      url: [`${BASE_URL}/`, `${BASE_URL}/design-system`],
      numberOfRuns: 3,
      ...(chromePath ? { chromePath } : {}),
      ...(process.platform === 'linux'
        ? { settings: { chromeFlags: '--no-sandbox --disable-dev-shm-usage' } }
        : {}),
    },
    assert: {
      assertMatrix: [
        {
          // Rota inicial (Marco 0; expandir assertMatrix ao entregar PLP/PDP/checkout no Marco 1)
          matchingUrlPattern: `^http://127\\.0\\.0\\.1:${portaEscapada}/$`,
          aggregationMethod: 'median',
          assertions: {
            // Medido: 153.727 bytes -> teto ~+20% (185.000 bytes), agregação pessimistic
            'resource-summary:script:size': [
              'error',
              { maxNumericValue: 185_000, aggregationMethod: 'pessimistic' },
            ],
            'cumulative-layout-shift': ['error', { maxNumericValue: 0.1 }],
            'largest-contentful-paint': ['warn', { maxNumericValue: 2500 }],
            'total-blocking-time': ['warn', { maxNumericValue: 200 }],
          },
        },
        {
          matchingUrlPattern: `^http://127\\.0\\.0\\.1:${portaEscapada}/design-system$`,
          aggregationMethod: 'median',
          assertions: {
            // Medido: 158.579 bytes -> teto ~+20% (191.000 bytes), agregação pessimistic
            'resource-summary:script:size': [
              'error',
              { maxNumericValue: 191_000, aggregationMethod: 'pessimistic' },
            ],
            'cumulative-layout-shift': ['error', { maxNumericValue: 0.1 }],
            'largest-contentful-paint': ['warn', { maxNumericValue: 2500 }],
            'total-blocking-time': ['warn', { maxNumericValue: 200 }],
          },
        },
      ],
    },
    upload: {
      target: 'filesystem',
      outputDir: '.lighthouseci',
    },
  },
};
