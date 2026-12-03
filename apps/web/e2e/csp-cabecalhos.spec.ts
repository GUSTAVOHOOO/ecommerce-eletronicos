import { expect, test, type APIRequestContext, type Page, type Response } from '@playwright/test';
import { definirTema } from './helpers/a11y';
import { adquirirTravaStub, liberarTravaStub } from './helpers/trava-stub';

const STUB_URL = process.env.STUB_API_URL ?? `http://127.0.0.1:${process.env.STUB_API_PORT ?? '4011'}`;
const SENHA_ADMIN_TEMP = process.env.SEED_ADMIN_TEMP_PASSWORD || 'AdminTempDev2026!';
const SENHA_ADMIN = 'AdminCsp2026!';
const SLUG_PRODUTO = 'notebook-eletronico-pro-14-16gb';

interface ViolacaoCsp { diretiva: string; bloqueado: string; origem: string; trecho: string }

async function prepararColetorCsp(page: Page) {
  const errosConsole: string[] = [];
  await page.addInitScript(() => {
    const lista: ViolacaoCsp[] = [];
    (window as unknown as { __cspViolacoes: ViolacaoCsp[] }).__cspViolacoes = lista;
    document.addEventListener('securitypolicyviolation', (ev) => {
      lista.push({ diretiva: ev.effectiveDirective || ev.violatedDirective, bloqueado: ev.blockedURI, origem: ev.sourceFile, trecho: ev.sample });
    });
  });
  page.on('console', (msg) => {
    if (msg.type() === 'error' && /content security policy|csp|refused to/i.test(msg.text())) errosConsole.push(msg.text());
  });
  return {
    errosConsole,
    checarSemViolacoes: async (rota: string) => {
      const violacoes = await page.evaluate(() => (window as unknown as { __cspViolacoes?: ViolacaoCsp[] }).__cspViolacoes ?? []);
      expect(violacoes, `Violações CSP em ${rota}`).toEqual([]);
    },
  };
}

function validarCabecalhosCsp(res: Response | null, rota: string): string {
  expect(res, `Resposta ausente em ${rota}`).not.toBeNull();
  const h = res!.headers();
  const csp = h['content-security-policy'] ?? '';
  expect(h['content-security-policy-report-only'], `Report-Only não deve existir em ${rota}`).toBeUndefined();
  expect(h['x-nonce'], `x-nonce não pode vazar na resposta em ${rota}`).toBeUndefined();
  expect(h['x-content-type-options']).toBe('nosniff');
  expect(h['x-frame-options']).toBe('DENY');
  const m = csp.match(/script-src 'self' 'nonce-([^']+)' 'strict-dynamic'/);
  expect(m?.[1], `CSP sem script-src estrito com nonce em ${rota}: ${csp}`).toBeTruthy();
  expect(csp).not.toContain("'unsafe-eval'");
  expect(csp).not.toMatch(/script-src[^;]*'unsafe-inline'/);
  expect(csp).toContain("object-src 'none'");
  expect(csp).toContain("frame-ancestors 'none'");
  expect(csp).toContain("connect-src 'self'");
  return m![1]!;
}

async function habilitarAdmin(request: APIRequestContext) {
  const login = await request.post(`${STUB_URL}/auth/login`, { data: { email: 'admin@loja-eletronicos.local', senha: SENHA_ADMIN_TEMP } });
  expect(login.ok()).toBe(true);
  const { accessToken } = (await login.json()) as { accessToken: string };
  const troca = await request.put(`${STUB_URL}/conta/senha`, { headers: { Authorization: `Bearer ${accessToken}` }, data: { novaSenha: SENHA_ADMIN } });
  expect(troca.status()).toBe(204);
}

async function entrar(page: Page, email: string, senha: string) {
  await page.getByLabel('E-mail').fill(email);
  await page.getByLabel('Senha').fill(senha);
  await page.getByRole('button', { name: 'Entrar' }).click();
}

test.describe('CSP imposta com nonce e ausência de violações (PROD-03, RNF-SEG-19)', () => {
  test.describe.configure({ mode: 'serial' });

  test.beforeEach(async ({ request }) => {
    await adquirirTravaStub();
    try { expect((await request.post(`${STUB_URL}/__reset`)).ok(), `Stub indisponível em ${STUB_URL}`).toBe(true); }
    catch (erro) { await liberarTravaStub(); throw erro; }
  });
  test.afterEach(() => liberarTravaStub());

  test('rotas /, /produtos/[slug], /login, /conta (+ popover) e /admin (+ diálogo Base UI) sem violações CSP', async ({ page, request }) => {
    const coletor = await prepararColetorCsp(page);

    const nonceHome = validarCabecalhosCsp(await page.goto('/'), '/');
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await definirTema(page, 'dark');
    await definirTema(page, 'light');
    await coletor.checarSemViolacoes('/');

    const noncePdp = validarCabecalhosCsp(await page.goto(`/produtos/${SLUG_PRODUTO}`), `/produtos/${SLUG_PRODUTO}`);
    expect(noncePdp).not.toBe(nonceHome);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await coletor.checarSemViolacoes(`/produtos/${SLUG_PRODUTO}`);

    validarCabecalhosCsp(await page.goto('/login'), '/login');
    await coletor.checarSemViolacoes('/login');
    await entrar(page, 'cliente.a@loja-eletronicos.local', 'ClienteADev2026!');
    await expect(page).toHaveURL(/\/conta$/);
    validarCabecalhosCsp(await page.goto('/conta'), '/conta');
    const sino = page.getByRole('button', { name: /^Notificações/ });
    await sino.click();
    await expect(page.getByRole('dialog', { name: 'Notificações recentes' })).toBeVisible();
    await definirTema(page, 'dark');
    if (!(await page.getByRole('dialog', { name: 'Notificações recentes' }).isVisible())) await sino.click();
    await expect(page.getByRole('dialog', { name: 'Notificações recentes' })).toBeVisible();
    await coletor.checarSemViolacoes('/conta');

    await page.getByRole('button', { name: 'Sair', exact: true }).click();
    await expect(page).toHaveURL(/\/$/);
    await habilitarAdmin(request);
    await page.goto('/admin');
    await expect(page).toHaveURL(/\/login\?retorno=%2Fadmin$/);
    await entrar(page, 'admin@loja-eletronicos.local', SENHA_ADMIN);
    await expect(page).toHaveURL(/\/admin$/);
    validarCabecalhosCsp(await page.goto('/admin'), '/admin');
    await definirTema(page, 'light');
    await coletor.checarSemViolacoes('/admin');
    validarCabecalhosCsp(await page.goto('/admin/avaliacoes'), '/admin/avaliacoes');
    await page.getByRole('button', { name: 'Ocultar' }).first().click();
    await expect(page.getByRole('dialog', { name: 'Ocultar Avaliação' })).toBeVisible();
    await page.getByRole('button', { name: 'Cancelar' }).click();
    await coletor.checarSemViolacoes('/admin/avaliacoes');
    expect(coletor.errosConsole, 'Erros de CSP no console detectados').toEqual([]);
  });
});
