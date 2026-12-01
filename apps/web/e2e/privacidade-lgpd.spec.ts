import { randomUUID } from 'node:crypto';
import fs from 'node:fs/promises';
import { expect, test, type APIRequestContext, type BrowserContext, type Page, type TestInfo } from '@playwright/test';
import { definirTema, executarAuditoriaA11y, verificarSemOverflowHorizontal } from './helpers/a11y';
import { adquirirTravaStub, liberarTravaStub } from './helpers/trava-stub';

const STUB_API_URL = process.env.STUB_API_URL ?? `http://127.0.0.1:${process.env.STUB_API_PORT ?? '4011'}`;
const PRODUTO_HUB_ID = '40000000-0000-4000-8000-000000000008';
const ENDERECO_A_ID = '20000000-0000-4000-8000-000000000001';
const URL_RAIZ = /^https?:\/\/[^/]+\/$/;
const CHAVES_CREDENCIAL_PROIBIDAS = new Set([
  'senha', 'password', 'senhaHash', 'passwordHash', 'hash', 'accessToken', 'refreshToken', 'token', 'tokens',
]);

async function resetarStub(request: APIRequestContext): Promise<void> {
  const res = await request.post(`${STUB_API_URL}/__reset`);
  expect(res.ok(), `POST ${STUB_API_URL}/__reset falhou com status ${res.status()}.`).toBe(true);
}

async function entrarPelaUi(page: Page, email: string, senha: string): Promise<void> {
  await page.goto('/login');
  await page.getByLabel('E-mail', { exact: true }).fill(email);
  await page.getByLabel('Senha', { exact: true }).fill(senha);
  await page.getByRole('button', { name: 'Entrar' }).click();
}

async function cookiesSessao(context: BrowserContext) {
  const todos = await context.cookies();
  return {
    acesso: todos.find((c) => c.name.endsWith('acesso')),
    renovacao: todos.find((c) => c.name.endsWith('renovacao')),
  };
}

async function criarPedidoAtivoApi(request: APIRequestContext, email: string, senha: string): Promise<{ id: string; numero: number }> {
  const login = await request.post(`${STUB_API_URL}/auth/login`, { data: { email, senha } });
  expect(login.ok(), `Login API falhou para ${email} (${login.status()}).`).toBe(true);
  const { accessToken } = (await login.json()) as { accessToken?: string };
  expect(accessToken).toBeTruthy();
  const auth = { Authorization: `Bearer ${accessToken as string}` };

  expect((await request.post(`${STUB_API_URL}/carrinho/itens`, { headers: auth, data: { produtoId: PRODUTO_HUB_ID, quantidade: 1 } })).ok()).toBe(true);
  const rev = await request.post(`${STUB_API_URL}/pedidos/revisao`, {
    headers: auth,
    data: { enderecoEntregaId: ENDERECO_A_ID, formaPagamento: 'PIX', parcelas: 1 },
  });
  expect(rev.ok()).toBe(true);
  const { revisaoHash } = (await rev.json()) as { revisaoHash: string };
  const ped = await request.post(`${STUB_API_URL}/pedidos`, {
    headers: { ...auth, 'Idempotency-Key': randomUUID() },
    data: { enderecoEntregaId: ENDERECO_A_ID, formaPagamento: 'PIX', parcelas: 1, revisaoHash },
  });
  expect(ped.status()).toBe(201);
  return (await ped.json()) as { id: string; numero: number };
}

function coletarChavesRecursivas(valor: unknown, destino = new Set<string>()): Set<string> {
  if (Array.isArray(valor)) {
    for (const item of valor) coletarChavesRecursivas(item, destino);
    return destino;
  }
  if (valor && typeof valor === 'object') {
    for (const [chave, filho] of Object.entries(valor as Record<string, unknown>)) {
      destino.add(chave);
      coletarChavesRecursivas(filho, destino);
    }
  }
  return destino;
}

async function verificarLabelInName(page: Page): Promise<void> {
  const falhas = await page.evaluate(() => {
    const norm = (t: string) => t.normalize('NFKC').replace(/\s+/g, ' ').trim().toLowerCase();
    return Array.from(document.querySelectorAll<HTMLElement>('a[aria-label], button[aria-label], [role="link"][aria-label], [role="button"][aria-label]'))
      .filter((el) => {
        if (el.closest('[hidden], [inert], [aria-hidden="true"]')) return false;
        const st = window.getComputedStyle(el);
        return st.display !== 'none' && st.visibility !== 'hidden' && el.getClientRects().length > 0;
      })
      .map((el) => ({ tag: el.tagName.toLowerCase(), texto: norm(el.innerText || ''), ariaLabel: norm(el.getAttribute('aria-label') || '') }))
      .filter((item) => item.texto && item.ariaLabel && !item.ariaLabel.includes(item.texto));
  });
  expect(falhas, `WCAG 2.5.3 violado (aria-label sem texto visível): ${JSON.stringify(falhas)}`).toEqual([]);
}

async function auditarTemas(page: Page, testInfo: TestInfo, prefixo: string): Promise<void> {
  await verificarSemOverflowHorizontal(page);
  await verificarLabelInName(page);
  await executarAuditoriaA11y(page, testInfo, `${prefixo}-claro`);
  await definirTema(page, 'dark');
  await verificarSemOverflowHorizontal(page);
  await verificarLabelInName(page);
  await executarAuditoriaA11y(page, testInfo, `${prefixo}-escuro`);
  await definirTema(page, 'light');
}

test.describe('M4-29: TC-LEG-05 e Fluxo LGPD (exportação e exclusão)', () => {
  test.describe.configure({ mode: 'serial' });

  test.beforeEach(async ({ request }) => {
    await adquirirTravaStub();
    try { await resetarStub(request); } catch (erro) { await liberarTravaStub(); throw erro; }
  });

  test.afterEach(async () => { await liberarTravaStub(); });

  test('TC-LEG-05: consentimento de marketing desmarcado no cadastro, ativação e retirada em /conta sem desativar conta', async ({ page }) => {
    await page.goto('/cadastro');
    const caixaCadastro = page.locator('#consentimentoMarketing');
    await expect(caixaCadastro).toBeVisible();
    await expect(caixaCadastro).not.toBeChecked();

    await page.getByLabel('Nome completo', { exact: true }).fill('Helena Costa');
    await page.getByLabel('CPF', { exact: true }).fill('47829163022');
    await page.getByLabel('E-mail', { exact: true }).fill('helena.lgpd@loja-eletronicos.local');
    await page.getByLabel('Telefone', { exact: true }).fill('11998877665');
    await page.getByLabel('Senha', { exact: true }).fill('HelenaLgpd2026!');
    await caixaCadastro.check();
    await expect(caixaCadastro).toBeChecked();
    await page.getByRole('button', { name: 'Criar conta' }).click();

    await expect(page).toHaveURL(/\/conta$/);
    const secaoLgpd = page.getByRole('region', { name: 'Privacidade e LGPD' });
    await expect(secaoLgpd).toBeVisible();
    const caixaConta = secaoLgpd.locator('#lgpd-marketing');
    await expect(caixaConta).toBeChecked();

    await caixaConta.uncheck();
    await secaoLgpd.getByRole('button', { name: 'Salvar preferência' }).click();
    await expect(secaoLgpd.getByRole('status')).toContainText('Consentimento de marketing retirado. Sua conta continua ativa.');

    await page.reload();
    await expect(page).toHaveURL(/\/conta$/);
    await expect(page.getByRole('heading', { level: 1, name: 'Olá, Helena Costa' })).toBeVisible();
    await expect(page.getByText('helena.lgpd@loja-eletronicos.local').first()).toBeVisible();
    await expect(page.locator('#lgpd-marketing')).not.toBeChecked();
  });

  test('UC-CON-08: exportação LGPD exige senha atual, baixa JSON sem credenciais/tokens e aplica janela de 24 h (D-66)', async ({ page }) => {
    await entrarPelaUi(page, 'cliente.a@loja-eletronicos.local', 'ClienteADev2026!');
    await expect(page).toHaveURL(/\/conta$/);
    const secaoLgpd = page.getByRole('region', { name: 'Privacidade e LGPD' });

    await secaoLgpd.getByLabel('Senha atual para exportação').fill('SenhaErrada99!');
    await secaoLgpd.getByRole('button', { name: 'Exportar dados em JSON' }).click();
    await expect(secaoLgpd.locator('#lgpd-exportar-senha-erro')).toContainText('Senha atual incorreta.');
    await expect(secaoLgpd.getByRole('link', { name: 'Baixar arquivo JSON' })).toHaveCount(0);

    await secaoLgpd.getByLabel('Senha atual para exportação').fill('ClienteADev2026!');
    await secaoLgpd.getByRole('button', { name: 'Exportar dados em JSON' }).click();
    await expect(secaoLgpd.getByRole('status')).toContainText('Exportação de dados pessoais gerada com sucesso.');

    const linkDownload = secaoLgpd.getByRole('link', { name: 'Baixar arquivo JSON' });
    await expect(linkDownload).toBeVisible();
    await expect(linkDownload).toHaveAttribute('download', 'meus-dados-pessoais.json');
    const [download] = await Promise.all([page.waitForEvent('download'), linkDownload.click()]);
    expect(download.suggestedFilename()).toBe('meus-dados-pessoais.json');
    const caminhoArquivo = await download.path();
    expect(caminhoArquivo).toBeTruthy();

    const bruto = await fs.readFile(caminhoArquivo as string, 'utf-8');
    const json = JSON.parse(bruto) as {
      conta: { email: string; nome: string; cpf: string };
      enderecos: unknown[];
      pedidos: unknown[];
      avaliacoes: unknown[];
      listaDesejos: unknown[];
    };
    expect(json.conta.email).toBe('cliente.a@loja-eletronicos.local');
    expect(json.conta.nome).toBe('Ana Oliveira');
    expect(json.conta.cpf).toBe('52998224725');
    expect(json.enderecos.length).toBeGreaterThanOrEqual(1);
    expect(Array.isArray(json.pedidos)).toBe(true);
    expect(json.avaliacoes.length).toBeGreaterThanOrEqual(1);
    expect(Array.isArray(json.listaDesejos)).toBe(true);

    const chaves = coletarChavesRecursivas(json);
    for (const chaveProibida of CHAVES_CREDENCIAL_PROIBIDAS) {
      expect(chaves.has(chaveProibida), `Chave sensível "${chaveProibida}" não pode aparecer no JSON exportado.`).toBe(false);
    }
    expect(bruto).not.toContain('ClienteADev2026!');

    await secaoLgpd.getByLabel('Senha atual para exportação').fill('ClienteADev2026!');
    await secaoLgpd.getByRole('button', { name: 'Exportar dados em JSON' }).click();
    await expect(secaoLgpd.getByRole('status')).toContainText('Já existe uma exportação gerada nas últimas 24 horas. Baixe a exportação anterior abaixo.');
    await expect(linkDownload).toBeVisible();
  });

  test('UC-CON-09: bloqueia exclusão com Pedido ativo (409) e exclui conta sem pedidos encerrando sessão', async ({ page, context, request }) => {
    const pedidoAtivo = await criarPedidoAtivoApi(request, 'cliente.a@loja-eletronicos.local', 'ClienteADev2026!');
    await entrarPelaUi(page, 'cliente.a@loja-eletronicos.local', 'ClienteADev2026!');
    await expect(page).toHaveURL(/\/conta$/);

    const secaoLgpd = page.getByRole('region', { name: 'Privacidade e LGPD' });
    await secaoLgpd.getByLabel('Senha atual para exclusão').fill('ClienteADev2026!');
    await secaoLgpd.locator('#lgpd-excluir-confirmacao').check();
    await secaoLgpd.getByRole('button', { name: 'Excluir minha conta' }).click();

    const alertaBloqueio = secaoLgpd.getByRole('alert');
    await expect(alertaBloqueio).toBeVisible();
    await expect(alertaBloqueio).toContainText(`Pedido #${pedidoAtivo.numero}`);
    await expect(alertaBloqueio.getByRole('link', { name: new RegExp(`Pedido #${pedidoAtivo.numero}`) })).toHaveAttribute('href', `/pedidos/${pedidoAtivo.id}`);
    await expect(page).toHaveURL(/\/conta$/);

    await context.clearCookies();
    await entrarPelaUi(page, 'cliente.b@loja-eletronicos.local', 'ClienteBDev2026!');
    await expect(page).toHaveURL(/\/conta$/);

    await secaoLgpd.getByLabel('Senha atual para exclusão').fill('ClienteBDev2026!');
    await secaoLgpd.locator('#lgpd-excluir-confirmacao').check();
    await secaoLgpd.getByRole('button', { name: 'Excluir minha conta' }).click();
    await expect(page).toHaveURL(URL_RAIZ);

    const { acesso, renovacao } = await cookiesSessao(context);
    expect(acesso).toBeUndefined();
    expect(renovacao).toBeUndefined();

    await page.goto('/conta');
    await expect(page).toHaveURL(/\/login\?retorno=%2Fconta$/);
    await page.getByLabel('E-mail', { exact: true }).fill('cliente.b@loja-eletronicos.local');
    await page.getByLabel('Senha', { exact: true }).fill('ClienteBDev2026!');
    await page.getByRole('button', { name: 'Entrar' }).click();
    await expect(page).toHaveURL(/\/login/);
    await expect(page.locator('main').getByRole('alert')).toContainText('E-mail ou senha incorretos.');
  });

  test('WCAG 2.2 AA e 2.5.3 em /conta com seção Privacidade e LGPD (Claro e Escuro)', async ({ page }, testInfo) => {
    await entrarPelaUi(page, 'cliente.a@loja-eletronicos.local', 'ClienteADev2026!');
    await expect(page).toHaveURL(/\/conta$/);
    await expect(page.getByRole('region', { name: 'Privacidade e LGPD' })).toBeVisible();
    await auditarTemas(page, testInfo, 'conta-privacidade-lgpd');
  });
});
