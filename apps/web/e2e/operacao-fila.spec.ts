import { randomUUID } from 'node:crypto';
import { expect, test, type APIRequestContext, type Page, type TestInfo } from '@playwright/test';
import { definirTema, executarAuditoriaA11y, verificarSemOverflowHorizontal } from './helpers/a11y';
import { adquirirTravaStub, liberarTravaStub } from './helpers/trava-stub';

const STUB_URL = process.env.STUB_API_URL ?? 'http://127.0.0.1:4011';
const PRODUTO_HUB_ID = '40000000-0000-4000-8000-000000000008';
const ENDERECO_A_ID = '20000000-0000-4000-8000-000000000001';

interface PedidoCriado {
  id: string;
  numero: number;
}

const linkPedido = (page: Page, numero: number) =>
  page.getByRole('link', { name: new RegExp(`^(?:Abrir|Ver) Pedido #${numero}$`, 'i') });

async function resetarStub(request: APIRequestContext): Promise<void> {
  const res = await request.post(`${STUB_URL}/__reset`);
  expect(res.ok(), `Stub indisponível em ${STUB_URL}.`).toBe(true);
}

async function postarStub(
  request: APIRequestContext,
  rota: '/__webhook' | '/__cenario',
  data: Record<string, unknown>,
): Promise<void> {
  const res = await request.post(`${STUB_URL}${rota}`, { data });
  expect(res.ok(), `POST ${rota} falhou (${res.status()}).`).toBe(true);
}

async function autenticarClienteAApi(request: APIRequestContext): Promise<string> {
  const res = await request.post(`${STUB_URL}/auth/login`, {
    data: { email: 'cliente.a@loja-eletronicos.local', senha: 'ClienteADev2026!' },
  });
  expect(res.ok(), `POST /auth/login falhou (${res.status()}).`).toBe(true);
  const { accessToken } = (await res.json()) as { accessToken?: string };
  expect(accessToken).toBeTruthy();
  return accessToken as string;
}

async function criarPedidoPixApi(
  request: APIRequestContext,
  token: string,
  aprovar: boolean,
): Promise<PedidoCriado> {
  const auth = { Authorization: `Bearer ${token}` };
  const rCar = await request.post(`${STUB_URL}/carrinho/itens`, {
    headers: auth,
    data: { produtoId: PRODUTO_HUB_ID, quantidade: 1 },
  });
  expect(rCar.ok()).toBe(true);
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
  const rPag = await request.post(`${STUB_URL}/pedidos/${pedido.id}/pagamentos`, {
    headers: { ...auth, 'Idempotency-Key': randomUUID() },
    data: { forma: 'PIX', parcelas: 1 },
  });
  expect(rPag.status()).toBe(201);
  if (aprovar) await postarStub(request, '/__webhook', { pedidoId: pedido.id, tipo: 'PAGAMENTO_APROVADO' });
  return pedido;
}

async function preencherLogin(page: Page, email: string, senha: string): Promise<void> {
  await page.getByLabel('E-mail').fill(email);
  await page.getByLabel('Senha').fill(senha);
  await page.getByRole('button', { name: 'Entrar' }).click();
}

async function entrarComoOperador(page: Page, destino = '/operacao/pedidos'): Promise<void> {
  await page.goto(destino);
  await expect(page).toHaveURL(new RegExp(`/login\\?retorno=${encodeURIComponent(destino)}$`));
  await preencherLogin(page, 'operador@loja-eletronicos.local', 'OperadorDev2026!');
  await expect(page).toHaveURL(new RegExp(`${destino.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`));
}

async function auditarTemas(page: Page, testInfo: TestInfo, prefixo: string): Promise<void> {
  await verificarSemOverflowHorizontal(page);
  await executarAuditoriaA11y(page, testInfo, `${prefixo}-claro`);
  await definirTema(page, 'dark');
  await verificarSemOverflowHorizontal(page);
  await executarAuditoriaA11y(page, testInfo, `${prefixo}-escuro`);
  await definirTema(page, 'light');
}

test.describe('TC-LOG-01: Fila FIFO do Operador Logístico, atrasados, SSE, ocorrência, expedição e RBAC', () => {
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

  test('aplica RBAC em /operacao/pedidos para visitante e Cliente A', async ({ page }) => {
    await page.goto('/operacao/pedidos');
    await expect(page).toHaveURL(/\/login\?retorno=%2Foperacao%2Fpedidos$/);
    await page.goto('/login');
    await preencherLogin(page, 'cliente.a@loja-eletronicos.local', 'ClienteADev2026!');
    await expect(page).toHaveURL(/\/conta$/);
    await page.goto('/operacao/pedidos');
    await expect(page).toHaveURL(/\/acesso-negado$/);
    await expect(page.getByRole('heading', { level: 1, name: 'Acesso negado' })).toBeVisible();
  });

  test('exibe fila FIFO com atrasado, atualiza ao vivo via SSE, bloqueia ocorrência, expede e confirma entrega', async ({
    page,
    request,
  }) => {
    const token = await autenticarClienteAApi(request);
    const pedido1 = await criarPedidoPixApi(request, token, true);
    const pedido2 = await criarPedidoPixApi(request, token, true);
    await postarStub(request, '/__cenario', { tipo: 'PEDIDO_ATRASADO', pedidoId: pedido1.id, diasUteis: 3 });

    const respostasSse: Array<{ status: number; contentType: string }> = [];
    page.on('response', (res) => {
      if (new URL(res.url()).pathname === '/api/notificacoes/stream') {
        respostasSse.push({ status: res.status(), contentType: res.headers()['content-type'] ?? '' });
      }
    });

    await entrarComoOperador(page);
    await expect(page.getByRole('heading', { level: 1, name: 'Fila de Pedidos' })).toBeVisible();
    const itensFila = page.getByRole('list', { name: 'Fila FIFO de Pedidos' }).getByRole('listitem');
    await expect(itensFila).toHaveCount(2);
    await expect(itensFila.nth(0)).toContainText(`#${pedido1.numero}`);
    await expect(itensFila.nth(0)).toContainText('Atrasado: mais de 2 dias úteis');
    await expect(itensFila.nth(1)).toContainText(`#${pedido2.numero}`);
    await expect(itensFila.nth(1)).not.toContainText('Atrasado');

    await expect.poll(() => respostasSse.length).toBeGreaterThanOrEqual(1);
    expect(respostasSse[0]?.status).toBe(200);
    expect(respostasSse[0]?.contentType).toContain('text/event-stream');

    await page.evaluate(() => {
      (window as Window & { __marcadorSemReload?: boolean }).__marcadorSemReload = true;
    });
    const pedido3 = await criarPedidoPixApi(request, token, false);
    await postarStub(request, '/__webhook', { pedidoId: pedido3.id, tipo: 'PAGAMENTO_APROVADO' });

    await expect(itensFila).toHaveCount(3, { timeout: 5_000 });
    await expect(itensFila.nth(2)).toContainText(`#${pedido3.numero}`);
    await expect(
      page.locator('[aria-live="polite"]').filter({ hasText: `Novo pedido pago na fila: #${pedido3.numero}.` }),
    ).toHaveCount(1);
    expect(
      await page.evaluate(() => (window as Window & { __marcadorSemReload?: boolean }).__marcadorSemReload === true),
    ).toBe(true);

    // Ocorrência em pedido1 (Avaria + descrição) e conferência do bloqueio na fila.
    await linkPedido(page, pedido1.numero).click();
    await expect(page).toHaveURL(new RegExp(`/operacao/pedidos/${pedido1.id}$`));
    await page.getByLabel('Tipo da Ocorrência').selectOption('AVARIA');
    await page.getByLabel('Descrição do problema').fill('Caixa violada com avaria na carcaça durante conferência.');
    await page.getByRole('button', { name: 'Registrar Ocorrência' }).click();
    await expect(page.getByRole('heading', { level: 2, name: 'Ocorrência aberta: Avaria' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Iniciar separação' })).toHaveCount(0);

    await page.getByRole('link', { name: 'Voltar para a fila' }).click();
    await expect(page).toHaveURL(/\/operacao\/pedidos$/);
    const cardPedido1 = itensFila.filter({ hasText: `#${pedido1.numero}` });
    await expect(cardPedido1).toContainText('Ocorrência aberta — separação bloqueada');
    await expect(cardPedido1.getByRole('button', { name: 'Iniciar separação' })).toHaveCount(0);

    // Fluxo no pedido2: separar -> expedir (aviso + 2 passos) -> confirmar entrega.
    await linkPedido(page, pedido2.numero).click();
    await expect(page).toHaveURL(new RegExp(`/operacao/pedidos/${pedido2.id}$`));
    const cabecalho = page.getByRole('heading', { level: 1, name: `Pedido #${pedido2.numero}` }).locator('..');
    await expect(cabecalho).toContainText('Pago');

    await page.getByRole('button', { name: 'Iniciar separação' }).click();
    await expect(cabecalho).toContainText('Em Separação');
    await expect(
      page.getByText('Depois de expedir, a transportadora e o código de rastreio não podem ser alterados.'),
    ).toBeVisible();

    await page.getByLabel('Transportadora').selectOption('CORREIOS');
    await page.getByLabel('Código de Rastreio').fill('BR928374651BR');
    await page.getByRole('button', { name: 'Expedir pedido' }).click();
    const dlgExp = page.getByRole('alertdialog');
    await expect(dlgExp).toContainText('Depois de expedir, a transportadora e o código de rastreio não podem ser alterados.');
    await expect(dlgExp).toContainText('Correios');
    await expect(dlgExp).toContainText('BR928374651BR');
    await dlgExp.getByRole('button', { name: 'Confirmar expedição' }).click();
    await expect(dlgExp).toBeHidden();

    await expect(cabecalho).toContainText('Enviado');
    const rastreio = page.getByRole('region', { name: 'Transporte e Rastreio' });
    await expect(rastreio).toContainText('Correios');
    await expect(rastreio).toContainText('BR928374651BR');
    await expect(page.getByLabel('Transportadora')).toHaveCount(0);
    await expect(page.getByLabel('Código de Rastreio')).toHaveCount(0);

    await page.getByRole('button', { name: 'Confirmar entrega' }).click();
    const dlgEnt = page.getByRole('alertdialog');
    await expect(dlgEnt).toContainText('Entregue é um status final');
    await dlgEnt.getByRole('button', { name: 'Sim, confirmar entrega' }).click();
    await expect(dlgEnt).toBeHidden();
    await expect(cabecalho).toContainText('Entregue');
    await expect(page.getByText('Entrega confirmada (status final)')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Confirmar entrega' })).toHaveCount(0);
  });

  test('atende WCAG 2.2 AA (axe Claro e Escuro) no detalhe do pedido operacional', async ({ page, request }, testInfo) => {
    const token = await autenticarClienteAApi(request);
    const pedido = await criarPedidoPixApi(request, token, true);
    await postarStub(request, '/__cenario', { tipo: 'PEDIDO_ATRASADO', pedidoId: pedido.id, diasUteis: 3 });
    await entrarComoOperador(page, `/operacao/pedidos/${pedido.id}`);
    await page.getByRole('button', { name: 'Iniciar separação' }).click();
    await expect(page.getByRole('heading', { level: 2, name: 'Expedir Pedido' })).toBeVisible();
    await auditarTemas(page, testInfo, 'operacao-pedido-detalhe');
  });

  test('atende WCAG 2.2 AA (axe Claro e Escuro) na fila de pedidos operacional', async ({ page, request }, testInfo) => {
    const token = await autenticarClienteAApi(request);
    const pedido = await criarPedidoPixApi(request, token, true);
    await postarStub(request, '/__cenario', { tipo: 'PEDIDO_ATRASADO', pedidoId: pedido.id, diasUteis: 3 });
    await entrarComoOperador(page);
    await expect(page.getByRole('list', { name: 'Fila FIFO de Pedidos' }).getByRole('listitem')).toHaveCount(1);
    await auditarTemas(page, testInfo, 'operacao-fila');
  });
});
