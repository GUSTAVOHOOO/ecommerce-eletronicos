import { randomUUID } from 'node:crypto';
import http from 'node:http';
import { expect, test, type APIRequestContext, type Page, type TestInfo } from '@playwright/test';
import { definirTema, executarAuditoriaA11y, verificarSemOverflowHorizontal } from './helpers/a11y';
import { adquirirTravaStub, liberarTravaStub } from './helpers/trava-stub';

const STUB_URL = process.env.STUB_API_URL ?? 'http://127.0.0.1:4011';
const PRODUTO_HUB_ID = '40000000-0000-4000-8000-000000000008';
const ENDERECO_A_ID = '20000000-0000-4000-8000-000000000001';

interface PedidoCriado { id: string; numero: number }
interface RespostaSse { status: number; contentType: string }

const sino = (page: Page) => page.getByRole('button', { name: /^Notificações/ });
const contadorSino = (page: Page) => sino(page).locator('[data-contador-notificacoes]');
const popoverSino = (page: Page) => page.getByRole('dialog', { name: 'Notificações recentes' });

async function resetarStub(request: APIRequestContext): Promise<void> {
  expect((await request.post(`${STUB_URL}/__reset`)).ok(), `Stub stateful deve estar ativo em ${STUB_URL}.`).toBe(true);
}

async function loginStub(request: APIRequestContext, email: string, senha: string): Promise<string> {
  const resp = await request.post(`${STUB_URL}/auth/login`, { data: { email, senha } });
  expect(resp.ok(), `Falha ao autenticar ${email} no stub.`).toBe(true);
  return ((await resp.json()) as { accessToken: string }).accessToken;
}

async function criarPedidoPagoClienteA(request: APIRequestContext, token: string): Promise<PedidoCriado> {
  const auth = { Authorization: `Bearer ${token}` };
  expect((await request.post(`${STUB_URL}/carrinho/itens`, { headers: auth, data: { produtoId: PRODUTO_HUB_ID, quantidade: 1 } })).ok()).toBe(true);
  const respRev = await request.post(`${STUB_URL}/pedidos/revisao`, { headers: auth, data: { enderecoEntregaId: ENDERECO_A_ID, formaPagamento: 'PIX', parcelas: 1 } });
  expect(respRev.ok()).toBe(true);
  const { revisaoHash } = (await respRev.json()) as { revisaoHash: string };
  const respPed = await request.post(`${STUB_URL}/pedidos`, {
    headers: { ...auth, 'Idempotency-Key': randomUUID() },
    data: { enderecoEntregaId: ENDERECO_A_ID, formaPagamento: 'PIX', parcelas: 1, revisaoHash },
  });
  expect(respPed.status()).toBe(201);
  const pedido = (await respPed.json()) as PedidoCriado;
  expect((await request.post(`${STUB_URL}/pedidos/${pedido.id}/pagamentos`, { headers: { ...auth, 'Idempotency-Key': randomUUID() }, data: { forma: 'PIX', parcelas: 1 } })).status()).toBe(201);
  expect((await request.post(`${STUB_URL}/__webhook`, { data: { pedidoId: pedido.id, tipo: 'PAGAMENTO_APROVADO' } })).ok()).toBe(true);
  return pedido;
}

function observarSse(page: Page): RespostaSse[] {
  const respostas: RespostaSse[] = [];
  page.on('response', (res) => {
    if (new URL(res.url()).pathname === '/api/notificacoes/stream') {
      respostas.push({ status: res.status(), contentType: res.headers()['content-type'] ?? '' });
    }
  });
  return respostas;
}

async function autenticar(page: Page, email: string, senha: string): Promise<void> {
  await page.goto('/login');
  await page.getByLabel('E-mail').fill(email);
  await page.getByLabel('Senha').fill(senha);
  await page.getByRole('button', { name: 'Entrar' }).click();
  await expect(page).toHaveURL(/\/conta$/);
}

async function auditarPopoverA11y(page: Page, testInfo: TestInfo): Promise<void> {
  await expect(popoverSino(page)).toBeVisible();
  await verificarSemOverflowHorizontal(page);
  await executarAuditoriaA11y(page, testInfo, 'sino-popover-claro');
  await definirTema(page, 'dark');
  await sino(page).click();
  await expect(popoverSino(page)).toBeVisible();
  await verificarSemOverflowHorizontal(page);
  await executarAuditoriaA11y(page, testInfo, 'sino-popover-escuro');
}

function capturarPrimeiroQuadroSse(url: string, cookie: string, aoConectar: () => void): { promessa: Promise<string>; cancelar: () => void } {
  let reqAtiva: http.ClientRequest | null = null;
  const promessa = new Promise<string>((resolve, reject) => {
    let buffer = '';
    reqAtiva = http.get(url, { headers: { cookie, accept: 'text/event-stream' } }, (res) => {
      if (res.statusCode !== 200) { res.resume(); reject(new Error(`SSE upstream HTTP ${res.statusCode}`)); return; }
      aoConectar();
      res.setEncoding('utf8');
      res.on('data', (chunk: string) => {
        buffer += chunk;
        const m = buffer.match(/(?:^|\n)(id: \d+\nevent: [^\n]+\ndata: [^\n]+\n\n)/);
        if (m?.[1]) { reqAtiva?.destroy(); resolve(m[1]); }
      });
      res.on('error', reject);
      res.on('close', () => reject(new Error('Stream SSE encerrado antes do primeiro evento.')));
    });
    reqAtiva.on('error', reject);
  });
  return { promessa, cancelar: () => reqAtiva?.destroy() };
}

test.describe('TC-NOT-01: Sino de Notificações via SSE em tempo real, isolamento entre clientes, popover e a11y', () => {
  test.describe.configure({ mode: 'serial' });

  test.beforeEach(async ({ request }) => {
    await adquirirTravaStub();
    try { await resetarStub(request); } catch (erro) { await liberarTravaStub(); throw erro; }
  });

  test.afterEach(async () => { await liberarTravaStub(); });

  test('visitante não vê o sino de notificações no cabeçalho', async ({ page }) => {
    await page.goto('/');
    await expect(page.getByRole('link', { name: 'Volt Eletrônicos' })).toBeVisible();
    await expect(sino(page)).toHaveCount(0);
    await expect(page.locator('[data-contador-notificacoes]')).toHaveCount(0);
  });

  test('atualiza contador em <= 2s via SSE em aria-live, isola Cliente B, abre/fecha popover com Esc, audita axe e zera ao marcar todas como lidas', async ({ browser, page, request }, testInfo) => {
    const tokenA = await loginStub(request, 'cliente.a@loja-eletronicos.local', 'ClienteADev2026!');
    const pedidoA = await criarPedidoPagoClienteA(request, tokenA);

    const sseA = observarSse(page);
    await autenticar(page, 'cliente.a@loja-eletronicos.local', 'ClienteADev2026!');
    await expect(sino(page)).toHaveAttribute('aria-haspopup', 'dialog');
    await expect(contadorSino(page)).toHaveAttribute('aria-live', 'polite');
    await expect(contadorSino(page)).toHaveText('0');
    await expect.poll(() => sseA.length, { message: 'Stream SSE do Cliente A deve abrir após login.' }).toBeGreaterThanOrEqual(1);
    expect(sseA[0]?.status).toBe(200);
    expect(sseA[0]?.contentType).toContain('text/event-stream');

    const contextoB = await browser.newContext({ baseURL: new URL(page.url()).origin, viewport: page.viewportSize() ?? undefined });
    try {
      const pageB = await contextoB.newPage();
      const sseB = observarSse(pageB);
      await autenticar(pageB, 'cliente.b@loja-eletronicos.local', 'ClienteBDev2026!');
      await expect(sino(pageB)).toHaveAttribute('aria-haspopup', 'dialog');
      await expect(contadorSino(pageB)).toHaveText('0');
      await expect.poll(() => sseB.length, { message: 'Stream SSE do Cliente B deve abrir após login.' }).toBeGreaterThanOrEqual(1);

      await page.evaluate(() => { (window as Window & { __semReload?: boolean }).__semReload = true; });
      expect((await request.post(`${STUB_URL}/pedidos/${pedidoA.id}/cancelamento`, { headers: { Authorization: `Bearer ${tokenA}` } })).ok()).toBe(true);
      await expect(contadorSino(page)).toHaveText('1', { timeout: 2_000 });
      await expect(sino(page)).toHaveAttribute('aria-label', 'Notificações, 1 não lida');

      expect((await request.post(`${STUB_URL}/__cenario`, { data: { tipo: 'ESTORNO_CONCLUIDO', pedidoId: pedidoA.id } })).ok()).toBe(true);
      await expect(contadorSino(page)).toHaveText('2', { timeout: 2_000 });
      await expect(sino(page)).toHaveAttribute('aria-label', 'Notificações, 2 não lidas');
      expect(await page.evaluate(() => (window as Window & { __semReload?: boolean }).__semReload === true)).toBe(true);

      // Isolamento estrito: Cliente B não recebe contador nem notificações do Cliente A.
      await expect(contadorSino(pageB)).toHaveText('0');
      await expect(sino(pageB)).toHaveAttribute('aria-label', 'Notificações, 0 não lidas');
      await sino(pageB).click();
      await expect(popoverSino(pageB)).toContainText('Nenhuma notificação recente.');
      await expect(popoverSino(pageB)).not.toContainText(`#${pedidoA.numero}`);
      await pageB.goto('/notificacoes');
      await expect(pageB.getByRole('heading', { level: 2, name: 'Você ainda não tem notificações' })).toBeVisible();
      await expect(pageB.getByText('0 não lidas de 0 notificações')).toBeVisible();
    } finally { await contextoB.close(); }

    await sino(page).click();
    const popoverA = popoverSino(page);
    await expect(popoverA).toBeVisible();
    const itensPopover = popoverA.getByRole('list', { name: 'Últimas notificações' }).getByRole('listitem');
    await expect(itensPopover).toHaveCount(2);
    await expect(itensPopover.nth(0)).toContainText(`Estorno do Pedido #${pedidoA.numero} concluído`);
    await expect(itensPopover.nth(1)).toContainText(`Pedido #${pedidoA.numero} cancelado`);
    await expect(popoverA.getByRole('link', { name: 'Ver todas' })).toHaveAttribute('href', '/notificacoes');

    await auditarPopoverA11y(page, testInfo);
    await page.keyboard.press('Escape');
    await expect(popoverA).toBeHidden();
    await expect(sino(page)).toBeFocused();

    await definirTema(page, 'light');
    await sino(page).click();
    await popoverA.getByRole('link', { name: 'Ver todas' }).click();
    await expect(page).toHaveURL(/\/notificacoes$/);
    await expect(page.getByRole('heading', { level: 1, name: 'Central de Notificações' })).toBeVisible();
    await expect(page.getByText('2 não lidas de 2 notificações')).toBeVisible();

    const botaoMarcarTodas = page.getByRole('button', { name: 'Marcar todas como lidas' });
    await botaoMarcarTodas.click();
    await expect(page.getByRole('status').filter({ hasText: 'Todas as notificações foram marcadas como lidas.' })).toHaveCount(1);
    await expect(page.getByText('0 não lidas de 2 notificações')).toBeVisible();
    await expect(botaoMarcarTodas).toBeDisabled();
    await expect(contadorSino(page)).toHaveText('0');
    await expect(sino(page)).toHaveAttribute('aria-label', 'Notificações, 0 não lidas');
  });

  test('reconecta stream SSE sem duplicar contador ou itens no sino', async ({ page, request }) => {
    const tokenA = await loginStub(request, 'cliente.a@loja-eletronicos.local', 'ClienteADev2026!');
    const tokenOp = await loginStub(request, 'operador@loja-eletronicos.local', 'OperadorDev2026!');
    const pedido = await criarPedidoPagoClienteA(request, tokenA);

    let sseConectado = false, bloquearReconexao = true, reconexoesAbortadas = 0, reconexoesOk = 0;
    const controleSse = { cancelar: () => {} };
    await autenticar(page, 'cliente.a@loja-eletronicos.local', 'ClienteADev2026!');
    await page.route('**/api/notificacoes/stream', async (route) => {
      if (!sseConectado) {
        const headers = await route.request().allHeaders();
        const cap = capturarPrimeiroQuadroSse(route.request().url(), headers.cookie ?? '', () => { sseConectado = true; });
        controleSse.cancelar = cap.cancelar;
        let quadro: string;
        try { quadro = await cap.promessa; } catch { await route.abort('aborted').catch(() => {}); return; }
        await route.fulfill({ status: 200, headers: { 'content-type': 'text/event-stream; charset=utf-8', 'cache-control': 'no-cache, no-transform' }, body: `retry: 250\n${quadro}` });
        return;
      }
      if (bloquearReconexao) { reconexoesAbortadas += 1; await route.abort('connectionreset'); return; }
      reconexoesOk += 1;
      await route.continue();
    });

    try {
      await page.goto('/pedidos');
      await expect(sino(page)).toHaveAttribute('aria-haspopup', 'dialog');
      await expect(contadorSino(page)).toHaveText('0');
      await expect.poll(() => sseConectado, { message: 'Stream SSE inicial deve conectar ao BFF.' }).toBe(true);

      expect((await request.post(`${STUB_URL}/operacao/pedidos/${pedido.id}/separacao`, { headers: { Authorization: `Bearer ${tokenOp}` } })).ok()).toBe(true);
      await expect(contadorSino(page)).toHaveText('1', { timeout: 2_000 });

      await expect.poll(() => reconexoesAbortadas, { message: 'EventSource deve tentar reconectar enquanto desconectado.' }).toBeGreaterThanOrEqual(1);
      expect((await request.post(`${STUB_URL}/operacao/pedidos/${pedido.id}/expedicao`, {
        headers: { Authorization: `Bearer ${tokenOp}` }, data: { transportadora: 'CORREIOS', codigoRastreio: 'BR123456789SP' },
      })).ok()).toBe(true);
      bloquearReconexao = false;
      await expect.poll(() => reconexoesOk, { message: 'EventSource deve reconectar após restauração.' }).toBeGreaterThanOrEqual(1);

      await expect(contadorSino(page)).toHaveText('2');
      await expect(sino(page)).toHaveAttribute('aria-label', 'Notificações, 2 não lidas');
      await sino(page).click();
      const itens = popoverSino(page).getByRole('list', { name: 'Últimas notificações' }).getByRole('listitem');
      await expect(itens).toHaveCount(2);
      await expect(itens.nth(0)).toContainText(`Pedido #${pedido.numero} enviado`);
      await expect(itens.nth(1)).toContainText(`Pedido #${pedido.numero} em separação`);
    } finally { controleSse.cancelar(); await page.unroute('**/api/notificacoes/stream'); }
  });

  test('preserva notificação SSE recebida em janela concorrente com revalidatePath de Server Action', async ({ page, request }) => {
    const tokenA = await loginStub(request, 'cliente.a@loja-eletronicos.local', 'ClienteADev2026!');
    const pedido = await criarPedidoPagoClienteA(request, tokenA);
    expect((await request.post(`${STUB_URL}/lista-desejos/itens`, { headers: { Authorization: `Bearer ${tokenA}` }, data: { produtoId: PRODUTO_HUB_ID } })).status()).toBe(201);

    const sse = observarSse(page);
    await autenticar(page, 'cliente.a@loja-eletronicos.local', 'ClienteADev2026!');
    await page.goto('/lista-desejos');
    await expect(sino(page)).toHaveAttribute('aria-haspopup', 'dialog');
    await expect(contadorSino(page)).toHaveText('0');
    await expect.poll(() => sse.some((r) => r.status === 200), { message: 'Stream SSE deve conectar em /lista-desejos.' }).toBe(true);

    let interceptouAcao = false;
    await page.route('**/lista-desejos', async (route) => {
      if (route.request().method() !== 'POST' || interceptouAcao) { await route.continue(); return; }
      interceptouAcao = true;
      const resposta = await route.fetch();
      const corpo = await resposta.body();
      expect((await request.post(`${STUB_URL}/pedidos/${pedido.id}/cancelamento`, { headers: { Authorization: `Bearer ${tokenA}` } })).ok()).toBe(true);
      await expect(contadorSino(page)).toHaveText('1', { timeout: 3_000 });
      await route.fulfill({ response: resposta, body: corpo });
    });

    try {
      await page.getByRole('button', { name: 'Mover para o Carrinho' }).click();
      await expect(page.getByRole('heading', { level: 2, name: 'Sua Lista de Desejos está vazia' })).toBeVisible();
      expect(interceptouAcao).toBe(true);
      await expect(contadorSino(page)).toHaveText('1');
      await expect(sino(page)).toHaveAttribute('aria-label', 'Notificações, 1 não lida');
      await sino(page).click();
      const itens = popoverSino(page).getByRole('list', { name: 'Últimas notificações' }).getByRole('listitem');
      await expect(itens).toHaveCount(1);
      await expect(itens.nth(0)).toContainText(`Pedido #${pedido.numero} cancelado`);
    } finally { await page.unroute('**/lista-desejos'); }
  });
});
