import { expect, test, type APIRequestContext, type BrowserContext } from '@playwright/test';
import { definirTema, executarAuditoriaA11y, verificarAlvosMinimos, verificarNavegacaoTecladoEFocoVisivel, verificarSemOverflowHorizontal } from './helpers/a11y';
import { autenticarClienteA, entrarComCredenciais } from './helpers/login';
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
    await entrarComCredenciais(page, 'cliente.a@loja-eletronicos.local', 'ClienteADev2026!', {
      urlEsperada: /\/enderecos$/,
    });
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
    await page.getByRole('button', { name: 'Sair', exact: true }).click();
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
    await entrarComCredenciais(page, 'operador@loja-eletronicos.local', 'OperadorDev2026!', {
      urlEsperada: /\/operacao\/pedidos$/,
    });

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
    await entrarComCredenciais(page, 'admin@loja-eletronicos.local', SENHA_ADMIN_TEMP, {
      urlEsperada: /\/trocar-senha-obrigatoria\?retorno=%2Fadmin$/,
    });
    await expect(page.getByRole('heading', { level: 1, name: 'Troque sua senha' })).toBeVisible();

    await page.goto('/conta');
    await expect(page).toHaveURL(/\/trocar-senha-obrigatoria\?retorno=%2Fconta$/);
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
    await page.evaluate(() => {
      document.body.setAttribute('tabindex', '-1');
      document.body.focus();
      document.body.removeAttribute('tabindex');
    });
    await verificarNavegacaoTecladoEFocoVisivel(page, { maxPassos: 20, minimoFocaveis: 6 });

    await definirTema(page, 'dark');
    await executarAuditoriaA11y(page, testInfo, 'login-escuro');
    await verificarSemOverflowHorizontal(page);
  });

  test('/verificar-email e /recuperar-senha (solicitação e redefinição) atendem WCAG 2.2 AA em Claro/Escuro e 360px', async ({
    page,
  }, testInfo) => {
    if (testInfo.project.name === 'mobile') {
      await page.setViewportSize({ width: 360, height: 800 });
    }

    await page.goto('/verificar-email?pendente=1');
    await expect(page.getByRole('heading', { level: 1, name: 'Verificar e-mail' })).toBeVisible();
    await expect(page.getByText('Confirme seu e-mail para liberar a criação de pedidos.')).toBeVisible();
    await executarAuditoriaA11y(page, testInfo, 'verificar-email-claro');
    await verificarSemOverflowHorizontal(page);
    await verificarAlvosMinimos(page);

    await definirTema(page, 'dark');
    await executarAuditoriaA11y(page, testInfo, 'verificar-email-escuro');
    await verificarSemOverflowHorizontal(page);

    await definirTema(page, 'light');
    await page.goto('/recuperar-senha');
    await expect(page.getByRole('heading', { level: 1, name: 'Recuperar senha' })).toBeVisible();
    await page.getByLabel('E-mail').fill('nao-existe@exemplo.com.br');
    await page.getByRole('button', { name: 'Enviar link de recuperação' }).click();
    await expect(page.getByRole('status')).toContainText(
      'Se houver uma conta ativa para este e-mail, enviaremos as instruções de recuperação.',
    );
    await executarAuditoriaA11y(page, testInfo, 'recuperar-senha-claro');
    await verificarSemOverflowHorizontal(page);
    await verificarAlvosMinimos(page);

    await page.goto('/recuperar-senha?token=tr_01950000000070008000000000000001_0001');
    await expect(page.getByRole('heading', { level: 1, name: 'Redefinir senha' })).toBeVisible();
    const novaSenha = page.getByLabel('Nova senha', { exact: true });
    await novaSenha.fill('SenhaForte2026!');
    await expect(page.getByText('15 / 8 mínimo (máx. 64)')).toBeVisible();
    await page.getByRole('button', { name: 'Mostrar nova senha' }).click();
    await expect(novaSenha).toHaveAttribute('type', 'text');
    await executarAuditoriaA11y(page, testInfo, 'redefinir-senha-claro');
    await verificarSemOverflowHorizontal(page);
    await verificarAlvosMinimos(page);
    await page.evaluate(() => {
      document.body.setAttribute('tabindex', '-1');
      document.body.focus();
      document.body.removeAttribute('tabindex');
    });
    await verificarNavegacaoTecladoEFocoVisivel(page, { maxPassos: 20, minimoFocaveis: 6 });

    await definirTema(page, 'dark');
    await executarAuditoriaA11y(page, testInfo, 'redefinir-senha-escuro');
    await verificarSemOverflowHorizontal(page);
  });

  test('navegação por papel: admin cai em /admin, operador em /operacao/pedidos e /carrinho redireciona papéis internos', async ({
    page,
    request,
  }) => {
    const login = await request.post(`${STUB_URL}/auth/login`, {
      data: { email: 'admin@loja-eletronicos.local', senha: SENHA_ADMIN_TEMP },
    });
    expect(login.ok()).toBe(true);
    const { accessToken } = (await login.json()) as { accessToken: string };
    const troca = await request.put(`${STUB_URL}/conta/senha`, {
      headers: { Authorization: `Bearer ${accessToken}` },
      data: { novaSenha: 'AdminPainelNav2026!' },
    });
    expect(troca.status()).toBe(204);

    await page.goto('/login?retorno=%2Fpedidos');
    await entrarComCredenciais(page, 'admin@loja-eletronicos.local', 'AdminPainelNav2026!', {
      urlEsperada: /\/admin$/,
    });
    await expect(page.getByRole('navigation', { name: 'Navegação do Painel do Administrador' })).toBeVisible();

    await page.goto('/');
    await verificarSemOverflowHorizontal(page);
    await page.getByRole('banner').getByRole('link', { name: 'Painel' }).click();
    await expect(page).toHaveURL(/\/admin$/);

    await page.goto('/conta');
    await page.getByRole('link', { name: 'Ir para o Painel' }).click();
    await expect(page).toHaveURL(/\/admin$/);

    await page.goto('/carrinho');
    await expect(page).toHaveURL(/\/admin$/);

    await page.getByRole('button', { name: 'Sair', exact: true }).click();
    await expect(page).toHaveURL(URL_RAIZ);

    await page.goto('/login');
    await entrarComCredenciais(page, 'operador@loja-eletronicos.local', 'OperadorDev2026!', {
      urlEsperada: /\/operacao\/pedidos$/,
    });
    await expect(page.getByRole('heading', { level: 1, name: 'Fila de Pedidos' })).toBeVisible();

    await page.goto('/');
    await verificarSemOverflowHorizontal(page);
    await page.getByRole('banner').getByRole('link', { name: 'Operação' }).click();
    await expect(page).toHaveURL(/\/operacao\/pedidos$/);

    await page.goto('/conta');
    await page.getByRole('link', { name: 'Ir para a Operação' }).click();
    await expect(page).toHaveURL(/\/operacao\/pedidos$/);

    await page.goto('/carrinho');
    await expect(page).toHaveURL(/\/operacao\/pedidos$/);
  });

  test('cliente autenticado alcança /pedidos, /lista-desejos e /avaliacoes pelos links em desktop e mobile', async ({
    page,
  }, testInfo) => {
    await autenticarClienteA(page);
    await page.goto('/');
    await verificarSemOverflowHorizontal(page);

    if (testInfo.project.name !== 'mobile') {
      await page.getByRole('banner').getByRole('link', { name: 'Meus pedidos' }).click();
      await expect(page).toHaveURL(/\/pedidos$/);
      await expect(page.getByRole('heading', { level: 1, name: 'Meus Pedidos' })).toBeVisible();
    }

    for (const [rotulo, url, titulo] of [
      ['Meus pedidos', /\/pedidos$/, 'Meus Pedidos'],
      ['Lista de desejos', /\/lista-desejos$/, 'Lista de Desejos'],
      ['Minhas avaliações', /\/avaliacoes$/, 'Minhas Avaliações'],
    ] as const) {
      await page.getByRole('banner').getByRole('link', { name: 'Conta' }).click();
      await expect(page).toHaveURL(/\/conta$/);
      await verificarSemOverflowHorizontal(page);
      await page.getByRole('navigation', { name: 'Menu da conta' }).getByRole('link', { name: rotulo }).click();
      await expect(page).toHaveURL(url);
      await expect(page.getByRole('heading', { level: 1, name: titulo })).toBeVisible();
    }
  });
});
