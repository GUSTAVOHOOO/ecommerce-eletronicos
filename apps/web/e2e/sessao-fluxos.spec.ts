import { expect, test, type APIRequestContext, type BrowserContext, type Page } from '@playwright/test';
import { definirTema, executarAuditoriaA11y, verificarAlvosMinimos, verificarNavegacaoTecladoEFocoVisivel, verificarSemOverflowHorizontal } from './helpers/a11y';
import { adquirirTravaStub, liberarTravaStub } from './helpers/trava-stub';

const STUB_URL = process.env.STUB_API_URL ?? 'http://127.0.0.1:4011';
const SENHA_ADMIN_TEMP = process.env.SEED_ADMIN_TEMP_PASSWORD || 'AdminTempDev2026!';
const URL_RAIZ = /^https?:\/\/[^/]+\/$/;

async function resetarStub(request: APIRequestContext): Promise<void> {
  const res = await request.post(`${STUB_URL}/__reset`);
  expect(res.ok(), `O stub stateful deve estar ativo em ${STUB_URL}.`).toBe(true);
}

async function cookiesSessao(context: BrowserContext) {
  const todos = await context.cookies();
  return {
    acesso: todos.find((c) => c.name.endsWith('acesso')),
    renovacao: todos.find((c) => c.name.endsWith('renovacao')),
  };
}

async function entrar(page: Page, email: string, senha: string): Promise<void> {
  await page.getByLabel('E-mail').fill(email);
  await page.getByLabel('Senha').fill(senha);
  await page.getByRole('button', { name: 'Entrar' }).click();
}

async function autenticarClienteA(page: Page): Promise<void> {
  await page.goto('/login');
  await entrar(page, 'cliente.a@loja-eletronicos.local', 'ClienteADev2026!');
  await expect(page).toHaveURL(/\/conta$/);
}

test.describe('Fluxos de sessão, retorno interno validado, saída, acesso negado e troca obrigatória', () => {
  test.describe.configure({ mode: 'serial' });

  test.beforeEach(async ({ request }) => {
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

  test('rota privada sem sessão redireciona ao login e retorna ao destino interno após autenticar', async ({
    page,
    context,
  }) => {
    await page.goto('/enderecos');
    await expect(page).toHaveURL(/\/login\?retorno=%2Fenderecos$/);
    await entrar(page, 'cliente.a@loja-eletronicos.local', 'ClienteADev2026!');
    await expect(page).toHaveURL(/\/enderecos$/);
    await expect(page.getByRole('heading', { level: 1, name: 'Endereços de Entrega' })).toBeVisible();

    const { acesso, renovacao } = await cookiesSessao(context);
    expect(acesso?.httpOnly).toBe(true);
    expect(renovacao?.httpOnly).toBe(true);
  });

  test('/sessao-expirada sanitiza open redirect, preserva retorno interno e apaga cookies', async ({
    page,
    context,
    request,
    baseURL,
  }, testInfo) => {
    const origemEsperada = new URL(baseURL ?? 'http://127.0.0.1:3000').origin;
    const externos = ['https://evil.example/roubo', '//evil.example/ataque', '/\\evil.example', '/%2f%2fevil.example'];

    for (const externo of externos) {
      const res = await request.get(`/sessao-expirada?retorno=${encodeURIComponent(externo)}`, { maxRedirects: 0 });
      expect(res.status()).toBe(303);
      expect(res.headers()['cache-control']).toContain('no-store');
      const destino = new URL(res.headers()['location'] ?? '', origemEsperada);
      expect(destino.origin).toBe(origemEsperada);
      expect(destino.pathname).toBe('/login');
      expect(destino.searchParams.get('expirou')).toBe('1');
      expect(destino.searchParams.get('retorno')).toBe('/');
    }

    const resInterno = await request.get('/sessao-expirada?retorno=%2Fenderecos%3Faba%3Dentrega', { maxRedirects: 0 });
    expect(resInterno.status()).toBe(303);
    expect(new URL(resInterno.headers()['location'] ?? '', origemEsperada).searchParams.get('retorno')).toBe(
      '/enderecos?aba=entrega',
    );

    await autenticarClienteA(page);
    await page.goto('/sessao-expirada?retorno=https://evil.example/roubo');
    await expect(page).toHaveURL(/\/login\?expirou=1&retorno=%2F$/);
    expect(new URL(page.url()).origin).toBe(origemEsperada);
    await expect(page.getByRole('status')).toContainText('Sua sessão expirou. Entre novamente para continuar.');

    const { acesso, renovacao } = await cookiesSessao(context);
    expect(acesso).toBeUndefined();
    expect(renovacao).toBeUndefined();
    await executarAuditoriaA11y(page, testInfo, 'login-sessao-expirada');
    await verificarSemOverflowHorizontal(page);

    await page.goto('/conta');
    await expect(page).toHaveURL(/\/login\?retorno=%2Fconta$/);
  });

  test('renovação proativa no proxy rotaciona cookies e entrega sessão à DAL na mesma renderização', async ({
    page,
    context,
  }) => {
    await autenticarClienteA(page);
    const antes = await cookiesSessao(context);
    expect(antes.acesso?.value).toBeTruthy();
    expect(antes.renovacao?.value).toBeTruthy();

    await context.clearCookies({ name: antes.acesso!.name });
    expect((await cookiesSessao(context)).acesso).toBeUndefined();
    await page.goto('/conta');
    await expect(page).toHaveURL(/\/conta$/);
    await expect(page.getByRole('heading', { level: 1, name: 'Olá, Ana Oliveira' })).toBeVisible();
    await expect(page.getByRole('main').getByText('Ana Oliveira', { exact: true })).toBeVisible();

    const depois = await cookiesSessao(context);
    expect(depois.acesso?.value).toBeTruthy();
    expect(depois.renovacao?.value).toBeTruthy();
    expect(depois.renovacao?.value).not.toBe(antes.renovacao?.value);
  });

  test('sair() encerra a sessão, limpa cookies e bloqueia novo acesso privado', async ({ page, context }) => {
    await autenticarClienteA(page);
    await page.getByRole('button', { name: 'Sair' }).click();
    await expect(page).toHaveURL(URL_RAIZ);

    const { acesso, renovacao } = await cookiesSessao(context);
    expect(acesso).toBeUndefined();
    expect(renovacao).toBeUndefined();
    await page.goto('/conta');
    await expect(page).toHaveURL(/\/login\?retorno=%2Fconta$/);
  });

  test('papel não autorizado em rota restrita redireciona para /acesso-negado sem violações a11y', async ({
    page,
  }, testInfo) => {
    await page.goto('/login');
    await entrar(page, 'operador@loja-eletronicos.local', 'OperadorDev2026!');
    await expect(page).toHaveURL(/\/conta$/);

    await page.goto('/enderecos');
    await expect(page).toHaveURL(/\/acesso-negado$/);
    await expect(page.getByRole('heading', { level: 1, name: 'Acesso negado' })).toBeVisible();
    await expect(page.getByText('Você não tem permissão para acessar esta página.')).toBeVisible();
    await executarAuditoriaA11y(page, testInfo, 'acesso-negado');
    await verificarSemOverflowHorizontal(page);
    await verificarAlvosMinimos(page);

    await page.getByRole('link', { name: 'Ir para a página inicial' }).click();
    await expect(page).toHaveURL(URL_RAIZ);
  });

  test('troca de senha obrigatória bloqueia rotas privadas até conclusão e sanitiza retorno', async ({
    page,
  }, testInfo) => {
    await page.goto('/login?retorno=https://evil.example/ataque');
    await entrar(page, 'admin@loja-eletronicos.local', SENHA_ADMIN_TEMP);
    await expect(page).toHaveURL(/\/trocar-senha-obrigatoria\?retorno=%2Fconta$/);
    await expect(page.getByRole('heading', { level: 1, name: 'Troque sua senha' })).toBeVisible();

    await page.goto('/conta');
    await expect(page).toHaveURL(/\/trocar-senha-obrigatoria$/);
    await executarAuditoriaA11y(page, testInfo, 'trocar-senha-obrigatoria');
    await verificarSemOverflowHorizontal(page);
    await verificarAlvosMinimos(page);

    await page.getByLabel('Nova senha', { exact: true }).fill('AdminNovaSenha2026!');
    await page.getByLabel('Confirmar nova senha', { exact: true }).fill('AdminNovaSenha2026!');
    await page.getByRole('button', { name: 'Salvar nova senha' }).click();
    await expect(page).toHaveURL(/\/conta$/);
    await expect(page.getByRole('heading', { level: 1, name: 'Olá, Administrador Inicial' })).toBeVisible();
    await expect(
      page.getByRole('main').getByText('Administrador Inicial', { exact: true }),
    ).toBeVisible();

    await page.goto('/trocar-senha-obrigatoria');
    await expect(page).toHaveURL(/\/conta$/);
  });

  test('/login na moldura compartilhada atende WCAG 2.2 AA nos temas Claro/Escuro, alterna senha e sem overflow em 360px', async ({
    page,
  }, testInfo) => {
    if (testInfo.project.name === 'mobile') {
      await page.setViewportSize({ width: 360, height: 800 });
    }
    await page.goto('/login?redefinida=1');
    await expect(page.getByRole('heading', { level: 1, name: 'Entrar' })).toBeVisible();
    await expect(page.getByRole('status')).toContainText('Senha redefinida com sucesso');
    await expect(page.getByRole('complementary', { name: /segurança e garantias/i })).toBeVisible();

    const senha = page.getByLabel('Senha');
    await expect(senha).toHaveAttribute('type', 'password');
    await page.getByRole('button', { name: 'Mostrar senha' }).click();
    await expect(senha).toHaveAttribute('type', 'text');
    await page.getByRole('button', { name: 'Ocultar senha' }).click();
    await expect(senha).toHaveAttribute('type', 'password');

    await executarAuditoriaA11y(page, testInfo, 'login-claro');
    await verificarSemOverflowHorizontal(page);
    await verificarAlvosMinimos(page);
    await verificarNavegacaoTecladoEFocoVisivel(page, { maxPassos: 20, minimoFocaveis: 6 });

    await definirTema(page, 'dark');
    await executarAuditoriaA11y(page, testInfo, 'login-escuro');
    await verificarSemOverflowHorizontal(page);
  });
});
