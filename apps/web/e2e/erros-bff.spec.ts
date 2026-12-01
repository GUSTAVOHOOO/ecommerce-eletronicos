import { expect, test, type APIRequestContext, type Page } from '@playwright/test';
import { adquirirTravaStub, liberarTravaStub } from './helpers/trava-stub';

const STUB_CONTROL_URL = process.env.STUB_API_URL ?? 'http://127.0.0.1:4011';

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

async function bloquearPrefetchRoteador(page: Page): Promise<void> {
  // Evita que prefetches automáticos de <Link href="/"> (LayoutLoja -> LinkEnderecosCliente -> GET /conta)
  // corram em paralelo após o login e consumam cenários one-shot (vezes: 1) antes do page.goto('/conta').
  await page.route('**/*', (route) => {
    const cabecalhos = route.request().headers();
    if (cabecalhos['next-router-prefetch'] || cabecalhos['purpose'] === 'prefetch') {
      return route.abort();
    }
    return route.continue();
  });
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

  test.beforeEach(async ({ page, request }) => {
    await bloquearPrefetchRoteador(page);
    await adquirirTravaStub();
    try {
      await resetarStub(request);
    } catch (erro) {
      await liberarTravaStub();
      throw erro;
    }
  });

  test.afterEach(async () => {
    await liberarTravaStub();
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

    await page.goto('/conta');
    // O loading.tsx de /conta cria uma fronteira de Suspense em streaming, então o Next envia status 200
    // antes de notFound() e injeta <meta name="robots" content="noindex">.
    await expect(page.getByText('404', { exact: true })).toBeVisible();
    await expect(
      page.getByRole('heading', { level: 1, name: 'Página não encontrada' }),
    ).toBeVisible();
    await expect(page.locator('meta[name="robots"][content*="noindex"]').first()).toBeAttached();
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
