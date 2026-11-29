import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { expect, test, type APIRequestContext, type Page } from '@playwright/test';

const STUB_CONTROL_URL = process.env.STUB_API_URL ?? 'http://127.0.0.1:4011';
const CAMINHO_TRAVA_STUB = path.join(os.tmpdir(), 'loja-eletronicos-stub-4011.lock');
const TEMPO_ESPERA_TRAVA_MS = 30_000;

async function adquirirTravaStub(): Promise<void> {
  const inicio = Date.now();
  while (Date.now() - inicio < TEMPO_ESPERA_TRAVA_MS) {
    try {
      const fd = fs.openSync(CAMINHO_TRAVA_STUB, 'wx');
      fs.writeFileSync(fd, JSON.stringify({ pid: process.pid, criadoEm: Date.now() }), 'utf8');
      fs.closeSync(fd);
      return;
    } catch (erro) {
      if ((erro as NodeJS.ErrnoException).code !== 'EEXIST') {
        throw erro;
      }
      try {
        const stats = fs.statSync(CAMINHO_TRAVA_STUB);
        if (Date.now() - stats.mtimeMs > TEMPO_ESPERA_TRAVA_MS) {
          fs.unlinkSync(CAMINHO_TRAVA_STUB);
          continue;
        }
      } catch {
        continue;
      }
      await new Promise((resolve) => setTimeout(resolve, 25));
    }
  }
  throw new Error('Tempo esgotado aguardando trava exclusiva do stub HTTP.');
}

function liberarTravaStub(): void {
  try {
    fs.unlinkSync(CAMINHO_TRAVA_STUB);
  } catch {
    // Trava já removida por outro fluxo ou limpeza de stale lock.
  }
}

async function resetarStub(request: APIRequestContext): Promise<void> {
  const resposta = await request.post(`${STUB_CONTROL_URL}/__reset`);
  expect(
    resposta.ok(),
    `O stub stateful deve estar ativo em ${STUB_CONTROL_URL} (execute "pnpm --filter web e2e:stub" e defina API_BASE_URL=http://127.0.0.1:4010).`,
  ).toBe(true);
}

async function configurarCenario(
  request: APIRequestContext,
  cenario: {
    rota?: string;
    metodo?: string;
    status?: number | 'indisponivel';
    modo?: 'http' | 'indisponivel' | 'queda_conexao';
    codigo?: string;
    title?: string;
    detail?: string;
    retryAfterSegundos?: number;
    vezes?: number | null;
    fecharConexao?: boolean;
  },
): Promise<void> {
  const resposta = await request.post(`${STUB_CONTROL_URL}/__cenario`, {
    data: cenario,
  });
  expect(resposta.ok(), `Falha ao configurar cenário em ${STUB_CONTROL_URL}/__cenario`).toBe(true);
}

async function autenticarClienteA(page: Page): Promise<void> {
  await page.goto('/login');
  await page.getByLabel('E-mail').fill('cliente.a@loja-eletronicos.local');
  await page.getByLabel('Senha').fill('ClienteADev2026!');
  await page.getByRole('button', { name: 'Entrar' }).click();

  await expect(page).toHaveURL(/\/conta$/);
  await expect(page.getByRole('heading', { level: 1, name: 'Minha conta' })).toBeVisible();
  await expect(page.getByText('Ana Oliveira')).toBeVisible();
}

test.describe('Injeção determinística de falhas HTTP no BFF (stub + Prism)', () => {
  // Serializa e sincroniza acesso ao estado em memória do stub único entre projetos/workers.
  test.describe.configure({ mode: 'serial' });

  test.beforeEach(async ({ request }) => {
    await adquirirTravaStub();
    try {
      await resetarStub(request);
    } catch (erro) {
      liberarTravaStub();
      throw erro;
    }
  });

  test.afterEach(() => {
    liberarTravaStub();
  });

  test('401 em GET /conta encerra sessão via /sessao-expirada e redireciona ao login', async ({
    page,
    request,
  }) => {
    await autenticarClienteA(page);

    await configurarCenario(request, {
      rota: '/conta',
      metodo: 'GET',
      status: 401,
      codigo: 'NAO_AUTENTICADO',
    });

    await page.goto('/conta');
    await expect(page).toHaveURL(/\/login\?expirou=1&retorno=%2Fconta/);
    await expect(page.getByRole('status')).toContainText(
      'Sua sessão expirou. Entre novamente para continuar.',
    );
  });

  test('403 em GET /conta redireciona para /acesso-negado', async ({ page, request }) => {
    await autenticarClienteA(page);

    await configurarCenario(request, {
      rota: '/conta',
      metodo: 'GET',
      status: 403,
      codigo: 'ACESSO_NEGADO',
    });

    await page.goto('/conta');
    await expect(page).toHaveURL(/\/acesso-negado$/);
    await expect(page.getByRole('heading', { level: 1, name: 'Acesso negado' })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Ir para a página inicial' })).toBeVisible();
  });

  test('404 em GET /conta aciona notFound() e renderiza app/not-found.tsx', async ({
    page,
    request,
  }) => {
    await autenticarClienteA(page);

    await configurarCenario(request, {
      rota: '/conta',
      metodo: 'GET',
      status: 404,
      codigo: 'RECURSO_NAO_ENCONTRADO',
    });

    const resposta = await page.goto('/conta');
    expect(resposta?.status()).toBe(404);
    await expect(page.getByText('404', { exact: true })).toBeVisible();
    await expect(
      page.getByRole('heading', { level: 1, name: 'Página não encontrada' }),
    ).toBeVisible();
    await expect(page.getByRole('link', { name: 'Ir para a página inicial' })).toBeVisible();
  });

  test('429 exibe aviso seguro em Server Action (/login) e fallback error.tsx em leitura SSR (/conta)', async ({
    page,
    request,
  }) => {
    await configurarCenario(request, {
      rota: '/auth/login',
      metodo: 'POST',
      status: 429,
      codigo: 'LIMITE_REQUISICOES_EXCEDIDO',
      retryAfterSegundos: 45,
      vezes: 1,
    });

    await page.goto('/login');
    await page.getByLabel('E-mail').fill('cliente.a@loja-eletronicos.local');
    await page.getByLabel('Senha').fill('ClienteADev2026!');
    await page.getByRole('button', { name: 'Entrar' }).click();

    await expect(page.getByRole('main').getByRole('alert')).toContainText(
      'Muitas solicitações. Aguarde antes de tentar novamente. Aguarde 45 segundos.',
    );

    // Próxima tentativa de login volta ao fluxo normal após consumo da falha one-shot (vezes: 1).
    await page.getByRole('button', { name: 'Entrar' }).click();
    await expect(page).toHaveURL(/\/conta$/);

    await configurarCenario(request, {
      rota: '/conta',
      metodo: 'GET',
      status: 429,
      codigo: 'LIMITE_REQUISICOES_EXCEDIDO',
      retryAfterSegundos: 30,
    });

    await page.goto('/conta');
    const alerta = page.getByRole('main').getByRole('alert');
    await expect(alerta).toBeVisible();
    await expect(
      alerta.getByRole('heading', { level: 1, name: 'Não foi possível carregar esta página' }),
    ).toBeVisible();
    await expect(alerta.getByRole('button', { name: 'Tentar de novo' })).toBeVisible();
  });

  test('500 em GET /conta renderiza error.tsx com botão "Tentar de novo" e recupera após falha transitória', async ({
    page,
    request,
  }) => {
    await autenticarClienteA(page);

    await configurarCenario(request, {
      rota: '/conta',
      metodo: 'GET',
      status: 500,
      codigo: 'ERRO_INTERNO',
      detail: 'Detalhe interno simulado que não pode vazar na UI',
      vezes: 1,
    });

    await page.goto('/conta');
    const alerta = page.getByRole('main').getByRole('alert');
    await expect(alerta).toBeVisible();
    await expect(alerta.getByText('Erro temporário')).toBeVisible();
    await expect(
      alerta.getByRole('heading', { level: 1, name: 'Não foi possível carregar esta página' }),
    ).toBeVisible();
    await expect(alerta).not.toContainText('Detalhe interno simulado');

    const botaoTentarDeNovo = alerta.getByRole('button', { name: 'Tentar de novo' });
    await expect(botaoTentarDeNovo).toBeVisible();
    await botaoTentarDeNovo.click();

    await expect(page.getByRole('heading', { level: 1, name: 'Minha conta' })).toBeVisible();
    await expect(page.getByText('Ana Oliveira')).toBeVisible();
  });

  test('indisponibilidade (503 e queda de conexão) renderiza error.tsx e prepara teste seguinte de isolamento', async ({
    page,
    request,
  }) => {
    await autenticarClienteA(page);

    await configurarCenario(request, {
      rota: '/conta',
      metodo: 'GET',
      modo: 'queda_conexao',
      vezes: 1,
    });

    await page.goto('/conta');
    const alertaQueda = page.getByRole('main').getByRole('alert');
    await expect(alertaQueda).toBeVisible();
    await expect(
      alertaQueda.getByRole('heading', { level: 1, name: 'Não foi possível carregar esta página' }),
    ).toBeVisible();

    // Cenário persistente (sem `vezes`) propositalmente deixado ativo para validar o POST /__reset no beforeEach do próximo teste.
    await configurarCenario(request, {
      rota: '/conta',
      metodo: 'GET',
      modo: 'indisponivel',
    });

    await alertaQueda.getByRole('button', { name: 'Tentar de novo' }).click();
    await expect(page.getByRole('main').getByRole('alert')).toBeVisible();
    await expect(
      page.getByRole('heading', { level: 1, name: 'Não foi possível carregar esta página' }),
    ).toBeVisible();
  });

  test('isolamento: POST /__reset em beforeEach limpa cenário persistente do teste anterior', async ({
    page,
  }) => {
    await autenticarClienteA(page);
    await expect(page.getByRole('heading', { level: 1, name: 'Minha conta' })).toBeVisible();
    await expect(page.getByText('Ana Oliveira')).toBeVisible();
  });
});
