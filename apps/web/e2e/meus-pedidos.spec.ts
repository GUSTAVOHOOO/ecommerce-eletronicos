import { randomUUID } from 'node:crypto';
import http from 'node:http';
import { expect, test, type APIRequestContext, type Page, type TestInfo } from '@playwright/test';
import { definirTema, executarAuditoriaA11y, verificarSemOverflowHorizontal } from './helpers/a11y';
import { adquirirTravaStub, liberarTravaStub } from './helpers/trava-stub';

const STUB_URL = process.env.STUB_API_URL ?? 'http://127.0.0.1:4011';
interface PedidoCriado { id: string; numero: number }
interface BaseCliente { token: string; produtoId: string; enderecoId: string }

async function resetarStub(request: APIRequestContext): Promise<void> {
  expect((await request.post(`${STUB_URL}/__reset`)).ok(), `Stub stateful deve estar ativo em ${STUB_URL}.`).toBe(true);
}

async function loginStub(request: APIRequestContext, email: string, senha: string): Promise<string> {
  const resp = await request.post(`${STUB_URL}/auth/login`, { data: { email, senha } });
  expect(resp.ok(), `Falha ao autenticar ${email} no stub.`).toBe(true);
  return ((await resp.json()) as { accessToken: string }).accessToken;
}

async function obterBaseClienteA(request: APIRequestContext): Promise<BaseCliente> {
  const token = await loginStub(request, 'cliente.a@loja-eletronicos.local', 'ClienteADev2026!');
  const [respProd, respEnd] = await Promise.all([
    request.get(`${STUB_URL}/produtos/hub-usb-c-7-em-1-aluminio`),
    request.get(`${STUB_URL}/conta/enderecos`, { headers: { Authorization: `Bearer ${token}` } }),
  ]);
  expect(respProd.ok() && respEnd.ok()).toBe(true);
  const { id: produtoId } = (await respProd.json()) as { id: string };
  const enderecoId = ((await respEnd.json()) as { itens: Array<{ id: string }> }).itens[0]?.id;
  if (!enderecoId) throw new Error('Cliente A sem endereço cadastrado no stub.');
  return { token, produtoId, enderecoId };
}

async function criarPedidoPix(request: APIRequestContext, base: BaseCliente, pagarViaWebhook: boolean): Promise<PedidoCriado> {
  const auth = { Authorization: `Bearer ${base.token}` };
  expect((await request.post(`${STUB_URL}/carrinho/itens`, { headers: auth, data: { produtoId: base.produtoId, quantidade: 1 } })).ok()).toBe(true);
  const respRev = await request.post(`${STUB_URL}/pedidos/revisao`, { headers: auth, data: { enderecoEntregaId: base.enderecoId, formaPagamento: 'PIX', parcelas: 1 } });
  expect(respRev.ok()).toBe(true);
  const { revisaoHash } = (await respRev.json()) as { revisaoHash: string };
  const respPed = await request.post(`${STUB_URL}/pedidos`, {
    headers: { ...auth, 'Idempotency-Key': randomUUID() },
    data: { enderecoEntregaId: base.enderecoId, formaPagamento: 'PIX', parcelas: 1, revisaoHash },
  });
  expect(respPed.status()).toBe(201);
  const pedido = (await respPed.json()) as PedidoCriado;
  expect((await request.post(`${STUB_URL}/pedidos/${pedido.id}/pagamentos`, { headers: { ...auth, 'Idempotency-Key': randomUUID() }, data: { forma: 'PIX', parcelas: 1 } })).status()).toBe(201);
  if (pagarViaWebhook) expect((await request.post(`${STUB_URL}/__webhook`, { data: { pedidoId: pedido.id, tipo: 'PAGAMENTO_APROVADO' } })).ok()).toBe(true);
  return pedido;
}

async function avancarOperacao(request: APIRequestContext, tokenOp: string, pedidoId: string, acao: 'separacao' | 'expedicao' | 'entrega', data?: Record<string, string>): Promise<void> {
  const resp = await request.post(`${STUB_URL}/operacao/pedidos/${pedidoId}/${acao}`, { headers: { Authorization: `Bearer ${tokenOp}` }, ...(data ? { data } : {}) });
  expect(resp.ok(), `Ação logística "${acao}" falhou com HTTP ${resp.status()}.`).toBe(true);
}

async function autenticarClienteA(page: Page): Promise<void> {
  await page.goto('/login');
  await page.getByLabel('E-mail').fill('cliente.a@loja-eletronicos.local');
  await page.getByLabel('Senha').fill('ClienteADev2026!');
  await page.getByRole('button', { name: 'Entrar' }).click();
  await expect(page).toHaveURL(/\/conta$/);
}

async function auditarA11yTemas(page: Page, testInfo: TestInfo, prefixo: string): Promise<void> {
  await verificarSemOverflowHorizontal(page);
  await executarAuditoriaA11y(page, testInfo, `${prefixo}-claro`);
  await definirTema(page, 'dark');
  await executarAuditoriaA11y(page, testInfo, `${prefixo}-escuro`);
  await definirTema(page, 'light');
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

test.describe('TC-PED-09: Meus Pedidos, ações por status, SSE ao vivo com reconexão Last-Event-ID e aviso de 7 dias', () => {
  test.describe.configure({ mode: 'serial' });

  test.beforeEach(async ({ request }) => {
    await adquirirTravaStub();
    try { await resetarStub(request); } catch (erro) { await liberarTravaStub(); throw erro; }
  });

  test.afterEach(async () => { await liberarTravaStub(); });

  test('lista mais novo primeiro, filtra por status, valida paginação/vazio, ações por status, comprovante e axe', async ({ page, request }, testInfo) => {
    await autenticarClienteA(page);
    await page.goto('/pedidos');
    await expect(page.getByRole('heading', { level: 1, name: 'Meus Pedidos' })).toBeVisible();
    await expect(page.getByRole('heading', { level: 2, name: 'Você ainda não fez nenhum Pedido' })).toBeVisible();

    const base = await obterBaseClienteA(request);
    const pedidoPago = await criarPedidoPix(request, base, true);
    const pedidoPendente = await criarPedidoPix(request, base, false);

    await page.goto('/pedidos');
    const itens = page.getByRole('list', { name: 'Lista de Pedidos' }).getByRole('listitem');
    await expect(itens).toHaveCount(2);
    await expect(itens.nth(0)).toContainText(`#${pedidoPendente.numero}`);
    await expect(itens.nth(0)).toContainText('Aguardando Pagamento');
    await expect(itens.nth(0).getByRole('link', { name: 'Pagar agora' })).toBeVisible();
    await expect(itens.nth(1)).toContainText(`#${pedidoPago.numero}`);
    await expect(itens.nth(1)).toContainText('Pago');
    await expect(itens.nth(1).getByRole('link', { name: 'Pagar agora' })).toHaveCount(0);

    const paginacao = page.getByRole('navigation', { name: 'Paginação de resultados' });
    await expect(paginacao).toContainText('Página 1 de 1 · 2 pedidos');
    await expect(paginacao.getByRole('button', { name: 'Anterior' })).toBeDisabled();
    await expect(paginacao.getByRole('button', { name: 'Próxima' })).toBeDisabled();
    await expect(paginacao.getByRole('link', { name: 'Página 1' })).toHaveAttribute('aria-current', 'page');
    await auditarA11yTemas(page, testInfo, 'meus-pedidos');

    const filtros = page.getByRole('navigation', { name: 'Filtrar por Status do Pedido' });
    await filtros.getByRole('link', { name: 'Pago', exact: true }).click();
    await expect(page).toHaveURL(/\/pedidos\?status=PAGO$/);
    await expect(itens).toHaveCount(1);
    await expect(itens.first()).toContainText(`#${pedidoPago.numero}`);

    await filtros.getByRole('link', { name: 'Aguardando Pagamento', exact: true }).click();
    await expect(page).toHaveURL(/\/pedidos\?status=AGUARDANDO_PAGAMENTO$/);
    await expect(itens).toHaveCount(1);
    await expect(itens.first()).toContainText(`#${pedidoPendente.numero}`);

    await filtros.getByRole('link', { name: 'Cancelado', exact: true }).click();
    await expect(page).toHaveURL(/\/pedidos\?status=CANCELADO$/);
    await expect(page.getByRole('heading', { level: 2, name: 'Nenhum Pedido encontrado com este filtro' })).toBeVisible();
    await page.getByRole('link', { name: 'Limpar filtro' }).click();
    await expect(page).toHaveURL(/\/pedidos$/);
    await expect(itens).toHaveCount(2);

    await page.getByRole('link', { name: `Ver detalhe do Pedido #${pedidoPendente.numero}` }).click();
    await expect(page).toHaveURL(new RegExp(`/pedidos/${pedidoPendente.id}$`));
    await expect(page.getByRole('link', { name: 'Pagar agora' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Cancelar Pedido' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Política de arrependimento (7 dias)' })).toHaveCount(0);

    await page.getByRole('navigation', { name: 'Caminho de navegação' }).getByRole('link', { name: 'Meus Pedidos' }).click();
    await expect(page).toHaveURL(/\/pedidos$/);
    await page.getByRole('link', { name: `Ver detalhe do Pedido #${pedidoPago.numero}` }).click();
    await expect(page).toHaveURL(new RegExp(`/pedidos/${pedidoPago.id}$`));
    await expect(page.getByRole('link', { name: 'Pagar agora' })).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Cancelar Pedido' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Política de arrependimento (7 dias)' })).toHaveCount(0);

    await page.getByRole('link', { name: 'Ver comprovante' }).click();
    await expect(page).toHaveURL(new RegExp(`/pedidos/${pedidoPago.id}/comprovante$`));
    await expect(page.getByRole('heading', { level: 1, name: `Comprovante do Pedido #${pedidoPago.numero}` })).toBeVisible();
    await expect(page.getByRole('article')).toContainText('Status: Pago');
  });

  test('atualiza Linha do Tempo ao vivo, reconecta SSE com Last-Event-ID sem duplicar, exibe aviso de 7 dias e passa axe', async ({ page, request }, testInfo) => {
    const base = await obterBaseClienteA(request);
    const tokenOp = await loginStub(request, 'operador@loja-eletronicos.local', 'OperadorDev2026!');
    const pedido = await criarPedidoPix(request, base, true);

    let sseConectado = false, bloquearReconexao = true, reconexoesAbortadas = 0, reconexoesOk = 0;
    const controleSse = { cancelar: () => {} };
    await autenticarClienteA(page);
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
      await page.goto(`/pedidos/${pedido.id}`);
      await expect(page.getByRole('heading', { level: 1, name: `Pedido #${pedido.numero}` })).toBeVisible();
      await expect.poll(() => sseConectado, { message: 'Stream SSE inicial deve conectar ao BFF.' }).toBe(true);

      const linha = page.getByRole('list', { name: 'Linha do Tempo do Histórico do Pedido' });
      const anuncio = page.locator('[aria-live="polite"]');
      const avisoArrependimento = page.getByRole('heading', { name: 'Política de arrependimento (7 dias)' });
      await expect(linha.getByRole('listitem')).toHaveCount(2);
      await expect(avisoArrependimento).toHaveCount(0);
      await auditarA11yTemas(page, testInfo, 'pedido-detalhe');

      await page.evaluate(() => { (window as Window & { __semReload?: boolean }).__semReload = true; });
      await avancarOperacao(request, tokenOp, pedido.id, 'separacao');
      await expect(linha.getByRole('listitem')).toHaveCount(3);
      await expect(linha.getByText('Em Separação', { exact: true })).toHaveCount(1);
      await expect(anuncio.filter({ hasText: 'Status do pedido atualizado: Em Separação.' })).toHaveCount(1);
      await expect(page.getByRole('button', { name: 'Cancelar Pedido' })).toBeVisible();
      await expect(page.getByRole('link', { name: 'Pagar agora' })).toHaveCount(0);

      await expect.poll(() => reconexoesAbortadas, { message: 'EventSource deve tentar reconectar enquanto desconectado.' }).toBeGreaterThanOrEqual(1);
      await avancarOperacao(request, tokenOp, pedido.id, 'expedicao', { transportadora: 'CORREIOS', codigoRastreio: 'BR987654321SP' });
      bloquearReconexao = false;
      await expect.poll(() => reconexoesOk, { message: 'EventSource deve reconectar ao BFF após restauração.' }).toBeGreaterThanOrEqual(1);

      // Anúncio de "Enviado" após reconexão só ocorre se o BFF propagou Last-Event-ID e o stub reenviou o evento perdido.
      await expect(anuncio.filter({ hasText: 'Status do pedido atualizado: Enviado.' })).toHaveCount(1);
      await expect(linha.getByRole('listitem')).toHaveCount(4);
      await expect(linha.getByText('Enviado', { exact: true })).toHaveCount(1);
      await expect(linha.getByText('Em Separação', { exact: true })).toHaveCount(1);
      await expect(page.getByText('BR987654321SP', { exact: true })).toBeVisible();
      await expect(page.getByRole('button', { name: 'Cancelar Pedido' })).toHaveCount(0);
      await expect(page.getByRole('link', { name: 'Pagar agora' })).toHaveCount(0);

      await avancarOperacao(request, tokenOp, pedido.id, 'entrega');
      await expect(anuncio.filter({ hasText: 'Status do pedido atualizado: Entregue.' })).toHaveCount(1);
      await expect(linha.getByRole('listitem')).toHaveCount(5);
      await expect(linha.getByText('Entregue', { exact: true })).toHaveCount(1);
      await expect(avisoArrependimento).toBeVisible();
      await expect(page.getByText(/direito de arrependimento em até 7 dias corridos/i)).toBeVisible();
      await expect(page.getByRole('button', { name: 'Cancelar Pedido' })).toHaveCount(0);
      await expect(page.getByRole('link', { name: 'Pagar agora' })).toHaveCount(0);
      expect(await page.evaluate(() => (window as Window & { __semReload?: boolean }).__semReload === true)).toBe(true);
    } finally { controleSse.cancelar(); await page.unroute('**/api/notificacoes/stream'); }
  });
});
