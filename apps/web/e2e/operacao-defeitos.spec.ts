import { randomUUID } from 'node:crypto';
import { expect, test, type APIRequestContext, type Page } from '@playwright/test';
import { adquirirTravaStub, liberarTravaStub } from './helpers/trava-stub';

const STUB_URL = process.env.STUB_API_URL ?? 'http://127.0.0.1:4011';
const PRODUTO_HUB_ID = '40000000-0000-4000-8000-000000000008';
const ENDERECO_A_ID = '20000000-0000-4000-8000-000000000001';

interface PedidoCriado {
  id: string;
  numero: number;
}

const sino = (page: Page) => page.getByRole('button', { name: /^Notificações/ });
const contadorSino = (page: Page) => sino(page).locator('[data-contador-notificacoes]');
const popoverSino = (page: Page) => page.getByRole('dialog', { name: 'Notificações recentes' });

async function resetarStub(request: APIRequestContext): Promise<void> {
  expect((await request.post(`${STUB_URL}/__reset`)).ok(), `Stub indisponível em ${STUB_URL}.`).toBe(true);
}

async function loginApi(request: APIRequestContext, email: string, senha: string): Promise<string> {
  const res = await request.post(`${STUB_URL}/auth/login`, { data: { email, senha } });
  expect(res.ok(), `POST /auth/login falhou (${res.status()}).`).toBe(true);
  return ((await res.json()) as { accessToken: string }).accessToken;
}

async function criarPedidoPixPago(request: APIRequestContext, token: string): Promise<PedidoCriado> {
  const auth = { Authorization: `Bearer ${token}` };
  expect((await request.post(`${STUB_URL}/carrinho/itens`, { headers: auth, data: { produtoId: PRODUTO_HUB_ID, quantidade: 1 } })).ok()).toBe(true);
  const rRev = await request.post(`${STUB_URL}/pedidos/revisao`, {
    headers: auth,
    data: { enderecoEntregaId: ENDERECO_A_ID, formaPagamento: 'PIX', parcelas: 1 },
  });
  expect(rRev.ok()).toBe(true);
  const { revisaoHash } = (await rRev.json()) as { revisaoHash: string };
  const rPed = await request.post(`${STUB_URL}/pedidos`, {
    headers: { ...auth, 'Idempotency-Key': randomUUID() },
    data: { enderecoEntregaId: ENDERECO_A_ID, formaPagamento: 'PIX', parcelas: 1, revisaoHash },
  });
  expect(rPed.status()).toBe(201);
  const pedido = (await rPed.json()) as PedidoCriado;
  expect((await request.post(`${STUB_URL}/pedidos/${pedido.id}/pagamentos`, {
    headers: { ...auth, 'Idempotency-Key': randomUUID() },
    data: { forma: 'PIX', parcelas: 1 },
  })).status()).toBe(201);
  expect((await request.post(`${STUB_URL}/__webhook`, { data: { pedidoId: pedido.id, tipo: 'PAGAMENTO_APROVADO' } })).ok()).toBe(true);
  return pedido;
}

async function entrarComoOperador(page: Page, destino = '/operacao/pedidos'): Promise<void> {
  await page.goto(destino);
  await expect(page).toHaveURL(new RegExp(`/login\\?retorno=${encodeURIComponent(destino)}$`));
  await page.getByLabel('E-mail').fill('operador@loja-eletronicos.local');
  await page.getByLabel('Senha').fill('OperadorDev2026!');
  await page.getByRole('button', { name: 'Entrar' }).click();
  await expect(page).toHaveURL(new RegExp(`${destino.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`));
}

test.describe('M4-FIX-06: Sino operacional, alertas 409 persistentes, filtros, paginação e PEDIDO_PAGO', () => {
  test.describe.configure({ mode: 'serial' });

  test.beforeEach(async ({ request }) => {
    await adquirirTravaStub();
    try { await resetarStub(request); } catch (erro) { await liberarTravaStub(); throw erro; }
  });

  test.afterEach(async () => { await liberarTravaStub(); });

  test('exibe sino em /operacao/pedidos com SSE ao vivo e lista PEDIDO_PAGO em /operacao/notificacoes', async ({ page, request }) => {
    const tokenCliente = await loginApi(request, 'cliente.a@loja-eletronicos.local', 'ClienteADev2026!');
    const sseStatus: number[] = [];
    page.on('response', (res) => {
      if (new URL(res.url()).pathname === '/api/notificacoes/stream') sseStatus.push(res.status());
    });

    await entrarComoOperador(page);
    await expect(page.getByRole('link', { name: 'Ver pedidos Enviados' })).toHaveAttribute('href', '/operacao/pedidos?status=ENVIADO');
    await expect(sino(page)).toHaveAttribute('aria-haspopup', 'dialog');
    await expect(contadorSino(page)).toHaveText('0');
    await expect.poll(() => sseStatus.length).toBeGreaterThanOrEqual(1);
    expect(sseStatus[0]).toBe(200);

    const pedido = await criarPedidoPixPago(request, tokenCliente);
    await expect(contadorSino(page)).toHaveText('1', { timeout: 5_000 });

    await sino(page).click();
    const popover = popoverSino(page);
    await expect(popover).toBeVisible();
    await expect(popover).toContainText(`#${pedido.numero}`);
    await expect(popover.getByRole('link', { name: 'Ver todas' })).toHaveAttribute('href', '/operacao/notificacoes');
    await popover.getByRole('link', { name: 'Ver todas' }).click();

    await expect(page).toHaveURL(/\/operacao\/notificacoes$/);
    await expect(page.getByText(`Novo pedido pago #${pedido.numero}`)).toBeVisible();
    await expect(page.getByRole('link', { name: 'Abrir Pedido' })).toHaveAttribute('href', `/operacao/pedidos/${pedido.id}`);
    await page.getByRole('button', { name: 'Marcar todas como lidas' }).click();
    await expect(contadorSino(page)).toHaveText('0');
  });

  test('mantém alerta 409 de pedido cancelado visível após refresh na expedição e na ocorrência', async ({ page, request }) => {
    const tokenCliente = await loginApi(request, 'cliente.a@loja-eletronicos.local', 'ClienteADev2026!');
    const pedExp = await criarPedidoPixPago(request, tokenCliente);
    const pedOc = await criarPedidoPixPago(request, tokenCliente);

    await entrarComoOperador(page, `/operacao/pedidos/${pedExp.id}`);
    await page.getByRole('button', { name: 'Iniciar separação' }).click();
    await expect(page.getByRole('heading', { level: 2, name: 'Expedir Pedido' })).toBeVisible();

    expect((await request.post(`${STUB_URL}/pedidos/${pedExp.id}/cancelamento`, {
      headers: { Authorization: `Bearer ${tokenCliente}` },
    })).ok()).toBe(true);

    await page.getByLabel('Transportadora').selectOption('CORREIOS');
    await page.getByLabel('Código de Rastreio').fill('BR999888777BR');
    await page.getByRole('button', { name: 'Expedir pedido' }).click();
    await page.getByRole('alertdialog').getByRole('button', { name: 'Confirmar expedição' }).click();

    await expect(page).toHaveURL(new RegExp(`/operacao/pedidos/${pedExp.id}\\?conflito=expedicao-cancelado$`));
    const alertaExp = page.getByRole('alert').filter({ hasText: /cancelado durante a separação/i });
    await expect(alertaExp).toBeVisible();
    await expect(alertaExp).toContainText(/não despache.*devolva os produtos à prateleira/i);

    await page.reload();
    await expect(alertaExp).toBeVisible();
    await expect(alertaExp).toContainText(/não despache.*devolva os produtos à prateleira/i);
    await expect(page.getByLabel('Transportadora')).toHaveCount(0);

    await page.goto(`/operacao/pedidos/${pedOc.id}`);
    await expect(page.getByRole('heading', { level: 2, name: 'Registrar Ocorrência' })).toBeVisible();
    expect((await request.post(`${STUB_URL}/pedidos/${pedOc.id}/cancelamento`, {
      headers: { Authorization: `Bearer ${tokenCliente}` },
    })).ok()).toBe(true);

    await page.getByLabel('Tipo da Ocorrência').selectOption('AVARIA');
    await page.getByLabel('Descrição do problema').fill('Embalagem avariada durante a separação.');
    await page.getByRole('button', { name: 'Registrar Ocorrência' }).click();

    await expect(page).toHaveURL(new RegExp(`/operacao/pedidos/${pedOc.id}\\?conflito=ocorrencia-cancelado$`));
    const alertaOc = page.getByRole('alert').filter({ hasText: /pedido foi cancelado e a ocorrência não foi gravada/i });
    await expect(alertaOc).toBeVisible();

    await page.reload();
    await expect(alertaOc).toBeVisible();
    await expect(page.getByLabel('Tipo da Ocorrência')).toHaveCount(0);
  });

  test('filtra Atrasados e Com ocorrência aberta e redireciona ?page=99 para última página válida', async ({ page, request }) => {
    const tokenCliente = await loginApi(request, 'cliente.a@loja-eletronicos.local', 'ClienteADev2026!');
    const tokenOp = await loginApi(request, 'operador@loja-eletronicos.local', 'OperadorDev2026!');
    const pedAtr = await criarPedidoPixPago(request, tokenCliente);
    const pedOc = await criarPedidoPixPago(request, tokenCliente);
    await criarPedidoPixPago(request, tokenCliente);

    expect((await request.post(`${STUB_URL}/__cenario`, { data: { tipo: 'PEDIDO_ATRASADO', pedidoId: pedAtr.id, diasUteis: 3 } })).ok()).toBe(true);
    expect((await request.post(`${STUB_URL}/operacao/pedidos/${pedOc.id}/ocorrencias`, {
      headers: { Authorization: `Bearer ${tokenOp}` },
      data: { tipo: 'ESTOQUE_DIVERGENTE', descricao: 'Faltando uma unidade na prateleira.' },
    })).status()).toBe(201);

    await entrarComoOperador(page);
    await page.goto('/operacao/pedidos?page=99');
    await expect(page).toHaveURL(/\/operacao\/pedidos\?page=1$/);
    const itens = page.getByRole('list', { name: 'Fila FIFO de Pedidos' }).getByRole('listitem');
    await expect(itens).toHaveCount(3);

    await page.getByRole('link', { name: 'Atrasados' }).click();
    await expect(page).toHaveURL(/\/operacao\/pedidos\?atrasado=true$/);
    await expect(itens).toHaveCount(1);
    await expect(itens.first()).toContainText(`#${pedAtr.numero}`);

    await page.getByRole('link', { name: 'Fila ativa' }).click();
    await page.getByRole('link', { name: 'Com ocorrência aberta' }).click();
    await expect(page).toHaveURL(/\/operacao\/pedidos\?ocorrenciaAberta=true$/);
    await expect(itens).toHaveCount(1);
    await expect(itens.first()).toContainText(`#${pedOc.numero}`);
  });
});
