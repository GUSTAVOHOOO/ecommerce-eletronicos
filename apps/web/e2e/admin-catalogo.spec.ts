import { expect, test, type APIRequestContext, type Page, type TestInfo } from '@playwright/test';
import { definirTema, executarAuditoriaA11y, verificarSemOverflowHorizontal } from './helpers/a11y';
import { adquirirTravaStub, liberarTravaStub } from './helpers/trava-stub';

const STUB_URL = process.env.STUB_API_URL ?? `http://127.0.0.1:${process.env.STUB_API_PORT ?? '4011'}`;
const SENHA_ADMIN_TEMP = process.env.SEED_ADMIN_TEMP_PASSWORD || 'AdminTempDev2026!';
const SENHA_ADMIN = 'AdminCatalogo2026!';
const PRODUTO_FIXTURE_ID = '40000000-0000-4000-8000-000000000001';
const WEBP_VALIDO = Buffer.from('UklGRhoAAABXRUJQVlA4TA0AAAAvAAAAEAcQERGIiP4HAA==', 'base64');
const PNG_VALIDO = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=', 'base64');
const SVG_INVALIDO = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>');
const ARQ_WEBP = { name: 'sensor.webp', mimeType: 'image/webp', buffer: WEBP_VALIDO };
const ARQ_PNG = { name: 'sensor-real.png', mimeType: 'image/png', buffer: PNG_VALIDO };

type ArquivoUpload = { name: string; mimeType: string; buffer: Buffer };

async function resetarStub(request: APIRequestContext): Promise<void> {
  const res = await request.post(`${STUB_URL}/__reset`);
  expect(res.ok(), `Stub indisponível em ${STUB_URL}.`).toBe(true);
}

async function habilitarAdminNoStub(request: APIRequestContext): Promise<void> {
  const login = await request.post(`${STUB_URL}/auth/login`, {
    data: { email: 'admin@loja-eletronicos.local', senha: SENHA_ADMIN_TEMP },
  });
  expect(login.ok(), `Falha no login inicial do admin (${login.status()}).`).toBe(true);
  const { accessToken } = (await login.json()) as { accessToken?: string };
  expect(accessToken).toBeTruthy();
  const troca = await request.put(`${STUB_URL}/conta/senha`, {
    headers: { Authorization: `Bearer ${accessToken}` },
    data: { novaSenha: SENHA_ADMIN },
  });
  expect(troca.status(), 'Falha ao concluir troca de senha obrigatória do admin.').toBe(204);
}

async function preencherLogin(page: Page, email: string, senha: string): Promise<void> {
  await page.getByLabel('E-mail').fill(email);
  await page.getByLabel('Senha').fill(senha);
  await page.getByRole('button', { name: 'Entrar' }).click();
}

async function entrarComoAdmin(page: Page, request: APIRequestContext, destino = '/admin'): Promise<void> {
  await habilitarAdminNoStub(request);
  await page.goto(destino);
  await expect(page).toHaveURL(new RegExp(`/login\\?retorno=${encodeURIComponent(destino)}$`));
  await preencherLogin(page, 'admin@loja-eletronicos.local', SENHA_ADMIN);
  await expect(page).toHaveURL(new RegExp(`${destino.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`));
}

async function enviarImagemApi(page: Page, produtoId: string, origin: string, arquivo: ArquivoUpload) {
  return page.request.post(`/api/admin/produtos/${produtoId}/imagens`, {
    headers: { Origin: origin },
    multipart: { arquivo },
  });
}

async function movimentarEstoque(page: Page, tipo: 'ENTRADA' | 'AJUSTE', quantidade: string, motivo: string) {
  await page.getByLabel('Tipo de movimentação').selectOption(tipo);
  await page.getByLabel('Quantidade').fill(quantidade);
  await page.getByLabel('Motivo obrigatório').fill(motivo);
  await page.getByRole('button', { name: 'Gravar movimentação' }).click();
}

async function verificarRotuloNoNome(page: Page): Promise<void> {
  const divergencias = await page.evaluate(() => {
    const norm = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\s+/g, ' ').trim().toLowerCase();
    const problemas: Array<{ tag: string; texto: string; ariaLabel: string }> = [];
    for (const el of Array.from(document.querySelectorAll<HTMLElement>('a[href], button, [role="link"], [role="button"]'))) {
      const aria = el.getAttribute('aria-label');
      if (!aria) continue;
      const st = window.getComputedStyle(el);
      if (st.display === 'none' || st.visibility === 'hidden' || el.getClientRects().length === 0) continue;
      const clone = el.cloneNode(true) as HTMLElement;
      clone.querySelectorAll('.sr-only, [aria-hidden="true"], svg, script, style').forEach((n) => n.remove());
      const texto = norm(clone.textContent ?? '');
      if (texto && !norm(aria).includes(texto)) problemas.push({ tag: el.tagName.toLowerCase(), texto, ariaLabel: aria });
    }
    return problemas;
  });
  expect(divergencias, `WCAG 2.5.3 violado (aria-label deve conter o texto visível): ${JSON.stringify(divergencias)}`).toEqual([]);
}

async function auditarPagina(page: Page, testInfo: TestInfo, prefixo: string): Promise<void> {
  await verificarSemOverflowHorizontal(page);
  await verificarRotuloNoNome(page);
  await executarAuditoriaA11y(page, testInfo, `${prefixo}-claro`);
  await definirTema(page, 'dark');
  await verificarSemOverflowHorizontal(page);
  await executarAuditoriaA11y(page, testInfo, `${prefixo}-escuro`);
  await definirTema(page, 'light');
}

test.describe('M4-23: Admin Catálogo, Upload Multipart, Estoque, RBAC e WCAG 2.2 AA', () => {
  test.describe.configure({ mode: 'serial' });

  test.beforeEach(async ({ request }) => {
    await adquirirTravaStub();
    try { await resetarStub(request); } catch (erro) { await liberarTravaStub(); throw erro; }
  });

  test.afterEach(async () => { await liberarTravaStub(); });

  test('aplica RBAC em /admin e upload multipart para Visitante, Cliente e Operador Logístico', async ({ page }) => {
    await page.goto('/admin');
    await expect(page).toHaveURL(/\/login\?retorno=%2Fadmin$/);

    await preencherLogin(page, 'cliente.a@loja-eletronicos.local', 'ClienteADev2026!');
    await expect(page).toHaveURL(/\/acesso-negado$/);
    await expect(page.getByRole('heading', { level: 1, name: 'Acesso negado' })).toBeVisible();

    const origem = new URL(page.url()).origin;
    const upCliente = await enviarImagemApi(page, PRODUTO_FIXTURE_ID, origem, ARQ_WEBP);
    expect(upCliente.status()).toBe(403);
    expect(((await upCliente.json()) as { codigo?: string }).codigo).toBe('ACESSO_NEGADO');

    await page.goto('/conta');
    await page.getByRole('button', { name: 'Sair', exact: true }).click();
    await expect(page).toHaveURL(/^https?:\/\/[^/]+\/$/);

    await page.goto('/login');
    await preencherLogin(page, 'operador@loja-eletronicos.local', 'OperadorDev2026!');
    await expect(page).toHaveURL(/\/operacao\/pedidos$/);

    await page.goto('/admin');
    await expect(page).toHaveURL(/\/acesso-negado$/);
    await expect(page.getByRole('heading', { level: 1, name: 'Acesso negado' })).toBeVisible();

    const upOperador = await enviarImagemApi(page, PRODUTO_FIXTURE_ID, origem, ARQ_WEBP);
    expect(upOperador.status()).toBe(403);
    expect(((await upOperador.json()) as { codigo?: string }).codigo).toBe('ACESSO_NEGADO');
  });

  test('exibe Dashboard /admin com indicadores D-28 e zero violações WCAG 2.2 AA', async ({ page, request }, testInfo) => {
    await entrarComoAdmin(page, request, '/admin');
    await expect(page.getByRole('heading', { level: 1, name: 'Painel do Administrador' })).toBeVisible();

    const kpis = page.getByRole('region', { name: 'Indicadores principais' });
    for (const texto of ['Receita do dia (menos Estornos)', 'Receita do mês (menos Estornos)', 'Ticket médio do mês', 'Sem pedidos pagos no mês', 'R$ 0,00']) {
      await expect(kpis).toContainText(texto);
    }
    await expect(kpis.getByRole('link', { name: 'Ver pedidos atrasados' })).toBeVisible();
    await expect(kpis.getByRole('link', { name: 'Ver ocorrências abertas' })).toBeVisible();

    await expect(page.getByRole('heading', { level: 2, name: 'Pedidos por Status' })).toBeVisible();
    await expect(page.getByRole('list', { name: 'Distribuição de Pedidos por Status' }).getByRole('listitem')).toHaveCount(6);
    await expect(page.getByRole('heading', { level: 2, name: 'Produtos abaixo do Estoque Mínimo' })).toBeVisible();
    await expect(page.getByRole('list', { name: 'Produtos abaixo do Estoque Mínimo' }).getByRole('listitem')).toHaveCount(3);
    const sino = page.locator('header').getByRole('button', { name: /Notificações/i });
    await expect(sino).toHaveAttribute('aria-haspopup', 'dialog');
    await sino.click();
    const popoverSino = page.getByRole('dialog', { name: 'Notificações recentes' });
    await expect(popoverSino).toBeVisible();
    await expect(popoverSino.getByRole('link', { name: 'Ver todas' })).toHaveAttribute('href', '/admin/notificacoes');
    await popoverSino.getByRole('button', { name: 'Fechar' }).click();
    await expect(popoverSino).toBeHidden();
    await auditarPagina(page, testInfo, 'admin-dashboard');
  });

  test('cria Categoria e Produto desativado, valida ativação, upload multipart (Origin 403, SVG, WebP), estoque e a11y', async ({ page, request }, testInfo) => {
    await entrarComoAdmin(page, request, '/admin/categorias');
    await page.getByLabel('Nome').fill('Automação');
    await page.getByLabel('Ordem').fill('10');
    await page.getByRole('button', { name: 'Criar categoria' }).click();
    await expect(page.getByRole('status')).toContainText('Categoria "Automação" criada com sucesso.');

    await page.getByLabel('Nome').fill('Sensores');
    await page.getByLabel('Categoria pai (opcional)').selectOption({ label: 'Automação' });
    await page.getByLabel('Ordem').fill('1');
    await page.getByRole('button', { name: 'Criar categoria' }).click();
    await expect(page.getByRole('status')).toContainText('Categoria "Sensores" criada com sucesso.');
    await expect(page.getByRole('list', { name: 'Subcategorias de Automação' })).toContainText('Sensores');
    await auditarPagina(page, testInfo, 'admin-categorias');

    await page.goto('/admin/produtos/novo');
    await page.getByLabel('Nome do produto').fill('Sensor de Temperatura Zigbee');
    await page.getByLabel('Marca').fill('VoltSmart');
    await page.getByLabel('Subcategoria (nível 2)').selectOption({ label: 'Sensores' });
    await page.getByLabel('Descrição').fill('Sensor inteligente de temperatura e umidade com bateria de longa duração.');
    await page.getByLabel('Preço (centavos)').fill('19990');
    await page.getByLabel('Peso (gramas)').fill('120');
    await page.getByLabel('Estoque mínimo').fill('5');
    await page.getByRole('button', { name: 'Adicionar especificação' }).click();
    await page.getByLabel('Nome da especificação 1').fill('Protocolo');
    await page.getByLabel('Valor da especificação 1').fill('Zigbee 3.0');
    await page.getByRole('button', { name: 'Cadastrar produto' }).click();

    await expect(page).toHaveURL(/\/admin\/produtos\/[0-9a-f-]{36}$/);
    const produtoId = new URL(page.url()).pathname.split('/').pop()!;
    await expect(page.getByRole('heading', { level: 1, name: 'Sensor de Temperatura Zigbee' })).toBeVisible();
    await expect(page.getByText('Desativado', { exact: true })).toBeVisible();

    await page.getByRole('button', { name: 'Ativar produto' }).click();
    await expect(page).toHaveURL(new RegExp(`/admin/produtos/${produtoId}\\?erro=sem-imagem$`));
    await expect(page.getByRole('main').getByRole('alert')).toContainText('Envie pelo menos uma imagem antes de ativar este produto.');

    const origem = new URL(page.url()).origin;
    const resOrigem = await enviarImagemApi(page, produtoId, 'https://evil.example', ARQ_WEBP);
    expect(resOrigem.status()).toBe(403);
    expect(((await resOrigem.json()) as { codigo?: string }).codigo).toBe('ACESSO_NEGADO');

    const galeria = page.getByRole('region', { name: 'Galeria de imagens do produto' });
    await galeria.getByLabel('Enviar nova imagem').setInputFiles({ name: 'ataque.svg', mimeType: 'image/svg+xml', buffer: SVG_INVALIDO });
    await expect(galeria.getByRole('alert')).toContainText('Envie uma imagem JPEG, PNG ou WebP.');

    const resSvg = await enviarImagemApi(page, produtoId, origem, { name: 'falso.webp', mimeType: 'image/webp', buffer: SVG_INVALIDO });
    expect(resSvg.status()).toBe(400);
    expect(((await resSvg.json()) as { codigo?: string }).codigo).toBe('ARQUIVO_IMAGEM_INVALIDO');

    const esperaUpload = page.waitForResponse((r) => r.url().endsWith(`/api/admin/produtos/${produtoId}/imagens`) && r.request().method() === 'POST');
    await galeria.getByLabel('Enviar nova imagem').setInputFiles(ARQ_WEBP);
    expect((await esperaUpload).status()).toBe(201);
    await expect(galeria.getByRole('status')).toContainText('Imagem enviada com sucesso.');
    await expect(galeria.getByRole('heading', { level: 2, name: 'Imagens do Produto (1/8)' })).toBeVisible();
    await expect(galeria).toContainText('.webp');

    const esperaPng = page.waitForResponse((r) => r.url().endsWith(`/api/admin/produtos/${produtoId}/imagens`) && r.request().method() === 'POST');
    await galeria.getByLabel('Enviar nova imagem').setInputFiles(ARQ_PNG);
    expect((await esperaPng).status()).toBe(201);
    await expect(galeria.getByRole('heading', { level: 2, name: 'Imagens do Produto (2/8)' })).toBeVisible();

    await page.getByRole('button', { name: 'Ativar produto' }).click();
    await expect(page).toHaveURL(new RegExp(`/admin/produtos/${produtoId}\\?status=ativado$`));
    await expect(page.getByText('Ativo', { exact: true })).toBeVisible();
    await auditarPagina(page, testInfo, 'admin-produto-detalhe');

    await page.goto('/admin/produtos');
    await page.getByLabel('Situação').selectOption('false');
    await page.getByRole('button', { name: 'Filtrar' }).click();
    await expect(page).toHaveURL(/\/admin\/produtos\?.*ativo=false/);
    await expect(page.getByLabel('Situação')).toHaveValue('false');
    await page.getByRole('link', { name: 'Limpar' }).click();
    await expect(page).toHaveURL(/\/admin\/produtos$/);
    await expect(page.getByLabel('Situação')).toHaveValue('');

    await page.goto(`/admin/produtos/${produtoId}/estoque`);
    await expect(page).toHaveURL(new RegExp(`/admin/produtos/${produtoId}/estoque$`));
    await expect(page.getByText('0 un.', { exact: true })).toBeVisible();

    await movimentarEstoque(page, 'ENTRADA', '10', 'Nota fiscal de entrada 9001');
    await expect(page.getByText('10 un.', { exact: true })).toBeVisible();
    await movimentarEstoque(page, 'AJUSTE', '-6', 'Avaria na conferência');
    await expect(page.getByText('4 un.', { exact: true })).toBeVisible();
    await expect(page.getByText('saldo atual (4 un.) está igual ou abaixo do mínimo (5 un.)')).toBeVisible();

    const linhasLedger = page.getByRole('region', { name: 'Tabela de Movimentações de Estoque' }).locator('tbody tr');
    await expect(linhasLedger).toHaveCount(2);
    await expect(linhasLedger.nth(0)).toContainText('-6');
    await expect(linhasLedger.nth(1)).toContainText('+10');

    await movimentarEstoque(page, 'AJUSTE', '0', '');
    await expect(page.locator('#mov-quantidade-erro')).toBeVisible();
    await expect(page.locator('#mov-motivo-erro')).toBeVisible();
    await movimentarEstoque(page, 'AJUSTE', '-1', 'Clique único após corrigir erros');
    await expect(page.getByText('3 un.', { exact: true })).toBeVisible();

    await movimentarEstoque(page, 'AJUSTE', '-10', 'Tentativa de saldo negativo');
    await expect(page.getByRole('main').getByRole('alert')).toContainText('o estoque não pode ficar negativo');
    await auditarPagina(page, testInfo, 'admin-produto-estoque');
  });
});
