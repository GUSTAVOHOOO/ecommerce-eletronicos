import { expect, test, type APIRequestContext, type Page } from '@playwright/test';
import { definirTema, executarAuditoriaA11y, verificarSemOverflowHorizontal } from './helpers/a11y';
import { adquirirTravaStub, liberarTravaStub } from './helpers/trava-stub';

const STUB_CONTROL_URL = process.env.STUB_API_URL ?? 'http://127.0.0.1:4011';
const LIMITE_SSE_MS = 2_000;

interface RespostaSseRegistrada {
  status: number;
  contentType: string;
}

async function resetarStub(request: APIRequestContext): Promise<void> {
  const resposta = await request.post(`${STUB_CONTROL_URL}/__reset`);
  expect(
    resposta.ok(),
    `O stub stateful deve estar ativo em ${STUB_CONTROL_URL} (execute "pnpm --filter web e2e:stub").`,
  ).toBe(true);
}

async function autenticarClienteA(page: Page): Promise<void> {
  await page.goto('/login');
  await page.getByLabel('E-mail').fill('cliente.a@loja-eletronicos.local');
  await page.getByLabel('Senha').fill('ClienteADev2026!');
  await page.getByRole('button', { name: 'Entrar' }).click();
  await expect(page).toHaveURL(/\/conta$/);
}

async function adicionarProdutoEIrAoCheckout(page: Page): Promise<void> {
  await page.goto('/produtos/hub-usb-c-7-em-1-aluminio');
  await page.getByRole('button', { name: 'Adicionar ao Carrinho' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Produto adicionado ao Carrinho.' })).toBeVisible();
  await page.getByRole('link', { name: 'Ver Carrinho' }).click();
  await expect(page).toHaveURL(/\/carrinho$/);
  await expect(page.getByRole('heading', { level: 1, name: 'Seu Carrinho' })).toBeVisible();
  await page.getByRole('link', { name: 'Finalizar compra' }).click();
  await expect(page).toHaveURL(/\/checkout$/);
}

async function concluirCheckoutPix(page: Page): Promise<string> {
  await expect(page.getByRole('heading', { level: 2, name: '1. Identificação do Cliente' })).toBeVisible();
  await expect(page.getByText('E-mail verificado')).toBeVisible();
  await page.getByRole('link', { name: 'Continuar para Endereço' }).click();

  await expect(page.getByRole('heading', { level: 2, name: '2. Endereço de Entrega' })).toBeVisible();
  await expect(page.getByRole('radio', { name: /Casa — Ana Oliveira/ })).toBeChecked();
  await expect(page.getByText(/Frete para o CEP/)).toBeVisible();
  await page.getByRole('button', { name: 'Continuar para Pagamento' }).click();

  await expect(page.getByRole('heading', { level: 2, name: '3. Forma de Pagamento' })).toBeVisible();
  await expect(page.getByRole('radio', { name: /PIX — à vista/ })).toBeChecked();
  await page.getByRole('button', { name: 'Continuar para Revisão' }).click();

  const secaoRevisao = page.getByRole('region', { name: '4. Revisão do Pedido' });
  await expect(secaoRevisao.getByRole('heading', { level: 2, name: '4. Revisão do Pedido' })).toBeVisible();
  await expect(secaoRevisao.getByText('Hub USB-C 7 em 1 Alumínio')).toBeVisible();
  await expect(secaoRevisao.getByText('PIX — à vista')).toBeVisible();
  await expect(secaoRevisao.locator('dl > div').filter({ hasText: /^Total à vista/ })).toContainText(/R\$\s*214,90/);
  await expect(secaoRevisao.getByRole('button', { name: 'Confirmar Pedido' })).toBeEnabled();
  await secaoRevisao.getByRole('button', { name: 'Confirmar Pedido' }).click();

  await expect(page).toHaveURL(/\/checkout\/[0-9a-f-]+\/pagamento$/i);
  const pedidoId = new URL(page.url()).pathname.match(/^\/checkout\/([0-9a-f-]+)\/pagamento$/i)?.[1];
  expect(pedidoId, `URL de pagamento inesperada: ${page.url()}`).toBeTruthy();
  if (!pedidoId) throw new Error(`URL de pagamento inesperada: ${page.url()}`);
  return pedidoId;
}

test.describe('TC-PED-10: Compra completa com PIX, webhook, SSE em <= 2 s, comprovante e axe', () => {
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

  test('conclui compra PIX, recebe confirmação SSE sem reload em <= 2 s, valida comprovante e auditoria axe', async ({
    page,
    request,
  }, testInfo) => {
    const requisicoesSse: string[] = [];
    const respostasSse: RespostaSseRegistrada[] = [];
    page.on('request', (req) => {
      if (new URL(req.url()).pathname === '/api/notificacoes/stream') {
        requisicoesSse.push(req.url());
      }
    });
    page.on('response', (res) => {
      if (new URL(res.url()).pathname === '/api/notificacoes/stream') {
        respostasSse.push({
          status: res.status(),
          contentType: res.headers()['content-type'] ?? '',
        });
      }
    });

    await autenticarClienteA(page);
    await adicionarProdutoEIrAoCheckout(page);
    const pedidoId = await concluirCheckoutPix(page);

    const tituloPedido = page.getByRole('heading', { level: 1, name: /Pedido #\d+/ });
    await expect(tituloPedido).toBeVisible();
    const numeroPedido = (await tituloPedido.textContent())?.match(/#(\d+)/)?.[1];
    expect(numeroPedido, 'Número do pedido deve ser exibido no título.').toBeTruthy();

    const cartaoStatus = page.getByText('Status do Pedido', { exact: true }).locator('..');
    await expect(cartaoStatus).toContainText('Aguardando Pagamento');

    await expect(page.getByRole('img', { name: `QR Code PIX do Pedido #${numeroPedido}` })).toBeVisible();
    const campoCopiaECola = page.getByLabel('Pix Copia e Cola');
    await expect(campoCopiaECola).toHaveValue(/^000201/);
    await page.getByRole('button', { name: 'Copiar código PIX' }).click();
    await expect(page.getByRole('status').filter({ hasText: 'Código copiado' })).toBeVisible();

    const cronometro = page.locator('[data-expires-at]');
    await expect(cronometro).toBeVisible();
    await expect(cronometro).toContainText(/Prazo restante:\s*[0-2]\d:[0-5]\d/);
    await expect(cronometro).not.toContainText('00:00');

    await expect
      .poll(() => respostasSse.length, { message: 'Conexão SSE /api/notificacoes/stream deve abrir.' })
      .toBeGreaterThanOrEqual(1);
    expect(respostasSse[0]?.status, 'Stream SSE deve responder HTTP 200.').toBe(200);
    expect(respostasSse[0]?.contentType).toContain('text/event-stream');
    expect(requisicoesSse, 'Deve abrir uma única conexão SSE na mesma aba.').toHaveLength(1);

    await verificarSemOverflowHorizontal(page);
    await executarAuditoriaA11y(page, testInfo, 'checkout-pagamento-pix-claro');
    await definirTema(page, 'dark');
    await executarAuditoriaA11y(page, testInfo, 'checkout-pagamento-pix-escuro');
    await definirTema(page, 'light');
    expect(requisicoesSse, 'Alternar tema não deve abrir nova conexão SSE.').toHaveLength(1);

    await page.evaluate(() => {
      (window as Window & { __marcadorSemReload?: boolean }).__marcadorSemReload = true;
    });

    const inicioMs = performance.now();
    const respWebhook = await request.post(`${STUB_CONTROL_URL}/__webhook`, {
      data: { pedidoId, tipo: 'PAGAMENTO_APROVADO' },
    });
    expect(respWebhook.ok(), 'Webhook PAGAMENTO_APROVADO deve responder 200 no stub.').toBe(true);

    const secaoPago = page.getByRole('region', { name: 'Tudo certo! Seu Pedido está Pago' });
    await expect(secaoPago).toBeVisible({ timeout: 5_000 });
    const duracaoSseMs = performance.now() - inicioMs;

    expect(
      duracaoSseMs,
      `Confirmação SSE excedeu o teto RNF-DES-04 de ${LIMITE_SSE_MS} ms (levou ${Math.round(duracaoSseMs)} ms).`,
    ).toBeLessThanOrEqual(LIMITE_SSE_MS);
    await expect(cartaoStatus.getByText('Pago', { exact: true })).toBeVisible();
    await expect(secaoPago).toContainText('Pagamento aprovado');
    await expect(page.locator('[aria-live="polite"]').filter({ hasText: 'Pagamento aprovado' })).toHaveCount(1);

    const semReload = await page.evaluate(
      () => (window as Window & { __marcadorSemReload?: boolean }).__marcadorSemReload === true,
    );
    expect(semReload, 'A confirmação do PIX deve ocorrer via SSE sem recarregar a página.').toBe(true);
    expect(requisicoesSse, 'A aba deve manter uma única conexão SSE após a aprovação.').toHaveLength(1);

    await secaoPago.getByRole('link', { name: 'Ver comprovante' }).click();
    await expect(page).toHaveURL(new RegExp(`/pedidos/${pedidoId}/comprovante$`));

    const comprovante = page.getByRole('article');
    await expect(
      comprovante.getByRole('heading', { level: 1, name: `Comprovante do Pedido #${numeroPedido}` }),
    ).toBeVisible();
    await expect(comprovante).toContainText('Status: Pago');
    await expect(comprovante).toContainText('Volt Eletrônicos Ltda.');
    await expect(comprovante).toContainText('12.345.678/0001-99');
    await expect(comprovante).toContainText('atendimento@volteletronicos.exemplo');
    await expect(comprovante).toContainText('(11) 3000-4000');

    await expect(comprovante).toContainText('Ana Oliveira');
    await expect(comprovante).toContainText('Av. Paulista, 1000 — Apto 101');
    await expect(comprovante).toContainText('Bela Vista — São Paulo/SP');
    await expect(comprovante).toContainText('01310-100');

    const tabelaItens = comprovante.getByRole('table');
    await expect(tabelaItens).toContainText('Hub USB-C 7 em 1 Alumínio');
    await expect(tabelaItens).toContainText('TechLab');
    await expect(tabelaItens).toContainText(/R\$\s*200,00/);

    await expect(comprovante.locator('dl > div').filter({ hasText: /^Subtotal/ })).toContainText(/R\$\s*200,00/);
    await expect(comprovante.locator('dl > div').filter({ hasText: /^Frete/ })).toContainText(/R\$\s*14,90/);
    await expect(comprovante.locator('dl > div').filter({ hasText: /^Total/ })).toContainText(/R\$\s*214,90/);
    await expect(comprovante).toContainText('PIX à vista');

    await expect(comprovante).toContainText('Garantia legal de 90 dias para produtos duráveis (CDC, art. 26, II).');
    await expect(comprovante).toContainText(
      'Direito de arrependimento em até 7 dias corridos após o recebimento (CDC, art. 49).',
    );

    await verificarSemOverflowHorizontal(page);
    await executarAuditoriaA11y(page, testInfo, 'comprovante-pedido-claro');
    await definirTema(page, 'dark');
    await executarAuditoriaA11y(page, testInfo, 'comprovante-pedido-escuro');
  });
});
