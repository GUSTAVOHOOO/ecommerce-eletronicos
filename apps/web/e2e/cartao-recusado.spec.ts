import { expect, test, type APIRequestContext, type BrowserContext, type Page } from '@playwright/test';
import { definirTema, executarAuditoriaA11y, verificarSemOverflowHorizontal } from './helpers/a11y';
import { adquirirTravaStub, liberarTravaStub } from './helpers/trava-stub';

const STUB_CONTROL_URL = process.env.STUB_API_URL ?? `http://127.0.0.1:${process.env.STUB_API_PORT ?? '4011'}`;
const EMAIL_CLIENTE_A = 'cliente.a@loja-eletronicos.local';
const SENHA_CLIENTE_A = 'ClienteADev2026!';
const SLUG_TECLADO = 'teclado-mecanico-abnt2-switch-tatil';
const CARTAO_RECUSADO_SALDO = '4000000000000002';
const CARTAO_RECUSADO_BLOQUEADO = '5100000000000008';
const CARTAO_APROVADO = '4242424242424242';
const PRAZO_MAXIMO_MS = 30 * 60 * 1000;

async function resetarStub(request: APIRequestContext): Promise<void> {
  const resposta = await request.post(`${STUB_CONTROL_URL}/__reset`);
  expect(resposta.ok(), `Stub stateful deve estar ativo em ${STUB_CONTROL_URL}.`).toBe(true);
}

async function verificarSemVazamentoCartao(
  page: Page,
  context: BrowserContext,
  numeroCartao: string,
  cvv: string,
): Promise<void> {
  const mascarado = numeroCartao.replace(/(\d{4})(?=\d)/g, '$1 ');
  const url = new URL(page.url());
  const parteUrl = `${url.pathname}${url.search}${url.hash}`;
  expect(parteUrl).not.toContain(numeroCartao);
  expect(parteUrl).not.toContain(mascarado);
  expect(parteUrl).not.toContain(cvv);
  expect(parteUrl).not.toMatch(/cartao|cvv/i);

  for (const cookie of await context.cookies()) {
    expect(cookie.name).not.toMatch(/cartao|card|cvv|pan/i);
    expect(cookie.value).not.toContain(numeroCartao);
    expect(cookie.value).not.toContain(mascarado);
    expect(cookie.value.toLowerCase()).not.toContain('cvv');
    const seg = cookie.value.split('.')[0];
    if (seg && /^[A-Za-z0-9_-]{16,}$/.test(seg)) {
      const decodificado = Buffer.from(seg, 'base64url').toString('utf8');
      expect(decodificado).not.toContain(numeroCartao);
      expect(decodificado.toLowerCase()).not.toContain('cvv');
    }
  }

  const armazenamento = await page.evaluate(() => [
    JSON.stringify(window.localStorage),
    JSON.stringify(window.sessionStorage),
  ]);
  for (const conteudo of armazenamento) {
    expect(conteudo).not.toContain(numeroCartao);
    expect(conteudo).not.toContain(mascarado);
    expect(conteudo).not.toContain(cvv);
    expect(conteudo.toLowerCase()).not.toContain('cvv');
  }

  const textoPrincipal = (await page.locator('main').textContent()) ?? '';
  expect(textoPrincipal).not.toContain(numeroCartao);
  expect(textoPrincipal).not.toContain(mascarado);
}

async function preencherCartao(
  page: Page,
  dados: { numero: string; nomeTitular?: string; validade?: string; cvv: string; parcelas?: string },
): Promise<void> {
  await page.locator('#cc-numero').fill(dados.numero);
  if (dados.nomeTitular !== undefined) await page.locator('#cc-nome').fill(dados.nomeTitular);
  if (dados.validade !== undefined) await page.locator('#cc-validade').fill(dados.validade);
  await page.locator('#cc-cvv').fill(dados.cvv);
  if (dados.parcelas !== undefined) await page.locator('#cc-parcelas').selectOption(dados.parcelas);
}

async function criarPedidoComCartaoRecusado(
  page: Page,
  context: BrowserContext,
): Promise<{ pedidoId: string; antesConfirmacaoMs: number; aposConfirmacaoMs: number }> {
  await page.goto('/login');
  await page.getByLabel('E-mail').fill(EMAIL_CLIENTE_A);
  await page.getByLabel('Senha').fill(SENHA_CLIENTE_A);
  await page.getByRole('button', { name: 'Entrar' }).click();
  await expect(page).toHaveURL(/\/conta$/);

  await page.goto(`/produtos/${SLUG_TECLADO}`);
  await page.getByRole('button', { name: 'Adicionar ao Carrinho' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Produto adicionado ao Carrinho.' })).toBeVisible();
  await page.getByRole('link', { name: 'Ver Carrinho' }).click();
  await expect(page).toHaveURL(/\/carrinho$/);
  await page.getByRole('link', { name: 'Finalizar compra' }).click();

  await expect(page).toHaveURL(/\/checkout$/);
  await page.getByRole('link', { name: 'Continuar para Endereço' }).click();
  await expect(page).toHaveURL(/\/checkout\?etapa=endereco$/);
  await expect(page.getByText('Casa — Ana Oliveira')).toBeVisible();
  await page.getByRole('button', { name: 'Continuar para Pagamento' }).click();

  await expect(page.getByRole('heading', { level: 2, name: '3. Forma de Pagamento' })).toBeVisible();
  await page.locator('input[name="forma-pagamento"][value="CARTAO_CREDITO"]').check();
  await preencherCartao(page, {
    numero: CARTAO_RECUSADO_SALDO,
    nomeTitular: 'ANA OLIVEIRA',
    validade: '12/30',
    cvv: '123',
    parcelas: '3',
  });
  await expect(page.locator('#cc-numero')).toHaveValue('4000 0000 0000 0002');
  await expect(page.getByRole('status').filter({ hasText: 'Bandeira: VISA' })).toBeVisible();
  await page.getByRole('button', { name: 'Continuar para Revisão' }).click();

  await expect(page.getByRole('heading', { level: 2, name: '4. Revisão do Pedido' })).toBeVisible();
  await expect(page.getByText('Cartão de crédito (VISA · final 0002)')).toBeVisible();
  await expect(page.getByText(/3x de R\$\s*116,66 sem juros/)).toBeVisible();
  await verificarSemVazamentoCartao(page, context, CARTAO_RECUSADO_SALDO, '123');

  const antesConfirmacaoMs = Date.now();
  await page.getByRole('button', { name: 'Confirmar Pedido' }).click();
  await expect(page).toHaveURL(/\/checkout\/([0-9a-f-]+)\/pagamento$/i);
  const aposConfirmacaoMs = Date.now();
  const pedidoId = page.url().match(/\/checkout\/([0-9a-f-]+)\/pagamento$/i)?.[1];
  expect(pedidoId).toBeTruthy();
  return { pedidoId: pedidoId!, antesConfirmacaoMs, aposConfirmacaoMs };
}

test.describe('TC-PAG-03: Cartão recusado preservando dados e prazo, retentativa aprovada e troca para PIX', () => {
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

  test('recusa preserva parcelas, nova recusa preserva dados (exceto número/CVV) e cartão aprovado conclui com comprovante', async ({
    page,
    context,
  }) => {
    const { pedidoId } = await criarPedidoComCartaoRecusado(page, context);

    await expect(page.getByText('Aguardando Pagamento')).toBeVisible();
    const alertaRecusa = page.getByRole('main').getByRole('alert').filter({ hasText: 'Pagamento recusado' });
    await expect(alertaRecusa).toContainText('Pagamento recusado (VISA final 0002)');
    await expect(alertaRecusa).toContainText('Saldo insuficiente');
    await expect(page.locator('#cc-numero')).toHaveValue('');
    await expect(page.locator('#cc-cvv')).toHaveValue('');
    await expect(page.locator('#cc-parcelas')).toHaveValue('3');
    await verificarSemVazamentoCartao(page, context, CARTAO_RECUSADO_SALDO, '123');

    await preencherCartao(page, {
      numero: CARTAO_RECUSADO_BLOQUEADO,
      nomeTitular: 'ANA OLIVEIRA',
      validade: '12/30',
      cvv: '456',
    });
    await page.getByRole('button', { name: 'Tentar com outro cartão' }).click();

    await expect(alertaRecusa).toContainText('Pagamento recusado (MASTERCARD final 0008)');
    await expect(alertaRecusa).toContainText('Cartão bloqueado pelo emissor');
    await expect(page.locator('#cc-numero')).toHaveValue('');
    await expect(page.locator('#cc-cvv')).toHaveValue('');
    await expect(page.locator('#cc-nome')).toHaveValue('ANA OLIVEIRA');
    await expect(page.locator('#cc-validade')).toHaveValue('12/30');
    await expect(page.locator('#cc-parcelas')).toHaveValue('3');

    await preencherCartao(page, { numero: CARTAO_APROVADO, cvv: '789' });
    await page.getByRole('button', { name: 'Tentar com outro cartão' }).click();

    const secaoPago = page.locator('section[aria-labelledby="titulo-pago"]');
    await expect(secaoPago.getByText('Pagamento aprovado')).toBeVisible();
    await expect(secaoPago.getByRole('heading', { level: 2, name: 'Tudo certo! Seu Pedido está Pago' })).toBeVisible();
    await expect(page.getByText('Pago', { exact: true })).toBeVisible();

    const linkComprovante = page.getByRole('link', { name: 'Ver comprovante' });
    await expect(linkComprovante).toHaveAttribute('href', `/pedidos/${pedidoId}/comprovante`);
    await linkComprovante.click();

    await expect(page).toHaveURL(new RegExp(`/pedidos/${pedidoId}/comprovante$`));
    await expect(page.getByRole('heading', { level: 1, name: /Comprovante do Pedido #\d+/ })).toBeVisible();
    await expect(page.getByText('Cartão de crédito (VISA) •••• 4242 — 3x sem juros')).toBeVisible();
  });

  test('após recusa do cartão, troca para PIX exibe QR Code/copia-e-cola sem renovar prazo (D-08) e passa no axe (Claro e Escuro)', async ({
    page,
    context,
  }, testInfo) => {
    const { antesConfirmacaoMs, aposConfirmacaoMs } = await criarPedidoComCartaoRecusado(page, context);

    await expect(page.getByRole('main').getByRole('alert')).toContainText('Saldo insuficiente');
    await page.getByRole('button', { name: 'Trocar para PIX' }).click();
    await expect(page.getByRole('heading', { level: 2, name: 'Pague com PIX' })).toBeVisible();
    await expect(page.getByRole('img', { name: /QR Code PIX do Pedido #\d+/ })).toBeVisible();
    await expect(page.getByLabel('Pix Copia e Cola')).toHaveValue(/^000201/);
    await expect(page.getByRole('button', { name: 'Copiar código PIX' })).toBeVisible();

    const cronometro = page.locator('[data-expires-at]');
    await expect(cronometro).toBeVisible();
    const expiraEm = await cronometro.getAttribute('data-expires-at');
    const agoraServidor = await cronometro.getAttribute('data-server-now');
    expect(expiraEm && agoraServidor).toBeTruthy();

    const expiraMs = Date.parse(expiraEm!);
    const servidorMs = Date.parse(agoraServidor!);
    expect(expiraMs).toBeLessThanOrEqual(aposConfirmacaoMs + PRAZO_MAXIMO_MS + 1000);
    expect(expiraMs).toBeGreaterThanOrEqual(antesConfirmacaoMs + PRAZO_MAXIMO_MS - 5000);
    expect(expiraMs - servidorMs).toBeGreaterThan(0);
    expect(expiraMs - servidorMs).toBeLessThanOrEqual(PRAZO_MAXIMO_MS);

    const matchTempo = ((await cronometro.textContent()) ?? '').match(/(\d{2}):(\d{2})/);
    expect(matchTempo).not.toBeNull();
    const segundosRestantes = Number(matchTempo![1]) * 60 + Number(matchTempo![2]);
    expect(segundosRestantes).toBeGreaterThan(0);
    expect(segundosRestantes).toBeLessThanOrEqual(30 * 60);

    await page.reload();
    await expect(page.getByRole('heading', { level: 2, name: 'Pague com PIX' })).toBeVisible();
    await expect(page.locator('[data-expires-at]')).toHaveAttribute('data-expires-at', expiraEm!);

    await executarAuditoriaA11y(page, testInfo, 'pagamento-pix-apos-recusa-claro');
    await verificarSemOverflowHorizontal(page);
    await definirTema(page, 'dark');
    await executarAuditoriaA11y(page, testInfo, 'pagamento-pix-apos-recusa-escuro');
  });
});
