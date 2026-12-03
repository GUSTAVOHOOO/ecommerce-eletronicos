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
 * Calibração medida em 01/12/2026 (M4-31, 5 corridas mobile × 4 rotas = 20 execuções, tempo total
 * `lhci:autorun`: 299,1 s / ~5 min) sobre build de produção (`next build && next start`) com CSP
 * imposta por nonce e stub+Prism:
 * - `/`:                                     JS = 181.311 B (13 scripts, teto 185.000 B), LCP = 826 ms (p75 831 ms), TBT = 203,5 ms, CLS = 0
 * - `/design-system`:                        JS = 182.104 B (14 scripts, teto 191.000 B), LCP = 909 ms (p75 910 ms), TBT = 305,0 ms, CLS = 0
 * - `/categorias/informatica`:               JS = 182.755 B (13 scripts), LCP = 806 ms (p75 814 ms), TBT = 138,0 ms, CLS = 0
 * - `/produtos/notebook-eletronico-pro-14-16gb`: JS = 253.680 B (16 scripts), LCP = 833 ms (p75 836 ms), TBT = 218,0 ms, CLS = 0
 *
 * Relatórios gravados apenas em disco local (`apps/web/.lighthouseci/`, ignorado no git).
 */
module.exports = {
  ci: {
    collect: {
      startServerCommand: `pnpm exec next start -p ${PORTA} -H 127.0.0.1`,
      startServerReadyPattern: 'Ready in|started server|listening',
      startServerReadyTimeout: 30_000,
      url: [
        `${BASE_URL}/`,
        `${BASE_URL}/design-system`,
        `${BASE_URL}/categorias/informatica`,
        `${BASE_URL}/produtos/notebook-eletronico-pro-14-16gb`,
      ],
      numberOfRuns: 5,
      ...(chromePath ? { chromePath } : {}),
      ...(process.platform === 'linux'
        ? { settings: { chromeFlags: '--no-sandbox --disable-dev-shm-usage' } }
        : {}),
    },
    assert: {
      assertMatrix: [
        {
          // Rota inicial (Home)
          matchingUrlPattern: `^http://127\\.0\\.0\\.1:${portaEscapada}/$`,
          aggregationMethod: 'median',
          assertions: {
            // Medido em 01/12/2026: 181.311 bytes (13 scripts) -> teto mantido em 185.000 bytes (pessimistic)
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
            // Medido em 01/12/2026: 182.104 bytes (14 scripts) -> teto mantido em 191.000 bytes (pessimistic)
            'resource-summary:script:size': [
              'error',
              { maxNumericValue: 191_000, aggregationMethod: 'pessimistic' },
            ],
            'cumulative-layout-shift': ['error', { maxNumericValue: 0.1 }],
            'largest-contentful-paint': ['warn', { maxNumericValue: 2500 }],
            'total-blocking-time': ['warn', { maxNumericValue: 200 }],
          },
        },
        {
          matchingUrlPattern: `^http://127\\.0\\.0\\.1:${portaEscapada}/categorias/informatica$`,
          aggregationMethod: 'median',
          assertions: {
            'cumulative-layout-shift': ['error', { maxNumericValue: 0.1 }],
            'largest-contentful-paint': ['warn', { maxNumericValue: 2500 }],
            'total-blocking-time': ['warn', { maxNumericValue: 200 }],
          },
        },
        {
          matchingUrlPattern: `^http://127\\.0\\.0\\.1:${portaEscapada}/produtos/notebook-eletronico-pro-14-16gb$`,
          aggregationMethod: 'median',
          assertions: {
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
