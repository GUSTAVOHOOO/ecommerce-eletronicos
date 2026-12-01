import { expect, test, type APIRequestContext, type Page } from '@playwright/test';
import { definirTema, executarAuditoriaA11y, verificarSemOverflowHorizontal } from './helpers/a11y';
import { adquirirTravaStub, liberarTravaStub } from './helpers/trava-stub';

const STUB_CONTROL_URL = process.env.STUB_API_URL ?? 'http://127.0.0.1:4011';
const SLUG_PRODUTO = 'hub-usb-c-7-em-1-aluminio';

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

async function postarStub(
  request: APIRequestContext,
  rota: '/__webhook' | '/__cenario',
  data: Record<string, unknown>,
): Promise<Record<string, unknown>> {
  const resposta = await request.post(`${STUB_CONTROL_URL}${rota}`, { data });
  expect(resposta.ok(), `POST ${rota} falhou com status ${resposta.status()}.`).toBe(true);
  return (await resposta.json()) as Record<string, unknown>;
}

async function obterEstoqueProduto(request: APIRequestContext): Promise<number> {
  const resposta = await request.get(`${STUB_CONTROL_URL}/produtos/${SLUG_PRODUTO}`);
  expect(resposta.ok(), `GET /produtos/${SLUG_PRODUTO} falhou com status ${resposta.status()}.`).toBe(true);
  const corpo = (await resposta.json()) as { estoqueDisponivel?: unknown };
  expect(typeof corpo.estoqueDisponivel, 'Stub deve retornar estoqueDisponivel numérico.').toBe('number');
  return corpo.estoqueDisponivel as number;
}

async function autenticarClienteA(page: Page): Promise<void> {
  await page.goto('/login');
  await page.getByLabel('E-mail').fill('cliente.a@loja-eletronicos.local');
  await page.getByLabel('Senha').fill('ClienteADev2026!');
  await page.getByRole('button', { name: 'Entrar' }).click();
  await expect(page).toHaveURL(/\/conta$/);
}

async function comprarUnidadePixEAprovar(page: Page, request: APIRequestContext): Promise<string> {
  await page.goto(`/produtos/${SLUG_PRODUTO}`);
  await page.getByRole('button', { name: 'Adicionar ao Carrinho' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Produto adicionado ao Carrinho.' })).toBeVisible();
  await page.getByRole('link', { name: 'Ver Carrinho' }).click();
  await expect(page).toHaveURL(/\/carrinho$/);
  await page.getByRole('link', { name: 'Finalizar compra' }).click();
  await expect(page).toHaveURL(/\/checkout$/);

  await expect(page.getByRole('heading', { level: 2, name: '1. Identificação do Cliente' })).toBeVisible();
  await page.getByRole('link', { name: 'Continuar para Endereço' }).click();
  await expect(page.getByRole('radio', { name: /Casa — Ana Oliveira/ })).toBeChecked();
  await expect(page.getByText(/Frete para o CEP/)).toBeVisible();
  await page.getByRole('button', { name: 'Continuar para Pagamento' }).click();
  await expect(page.getByRole('radio', { name: /PIX — à vista/ })).toBeChecked();
  await page.getByRole('button', { name: 'Continuar para Revisão' }).click();

  const revisao = page.getByRole('region', { name: '4. Revisão do Pedido' });
  await expect(revisao.getByText('Hub USB-C 7 em 1 Alumínio')).toBeVisible();
  await expect(revisao.locator('dl > div').filter({ hasText: /^Total à vista/ })).toContainText(/R\$\s*214,90/);
  await expect(revisao.getByRole('button', { name: 'Confirmar Pedido' })).toBeEnabled();
  await revisao.getByRole('button', { name: 'Confirmar Pedido' }).click();

  await expect(page).toHaveURL(/\/checkout\/[0-9a-f-]+\/pagamento$/i);
  const pedidoId = new URL(page.url()).pathname.match(/^\/checkout\/([0-9a-f-]+)\/pagamento$/i)?.[1];
  expect(pedidoId, `URL de pagamento inesperada: ${page.url()}`).toBeTruthy();
  if (!pedidoId) throw new Error(`URL de pagamento inesperada: ${page.url()}`);

  await postarStub(request, '/__webhook', { pedidoId, tipo: 'PAGAMENTO_APROVADO' });
  return pedidoId;
}

test.describe('TC-CAN-01: Cancelamento pelo Cliente em 2 cliques, devolução de estoque, estorno ao vivo e a11y', () => {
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

  test('cancela pedido pago em 2 cliques, devolve estoque, conclui estorno via SSE sem duplicar notificação e passa no axe', async ({
    page,
    request,
  }, testInfo) => {
    const estoqueAntes = await obterEstoqueProduto(request);
    expect(estoqueAntes, 'Produto deve iniciar com estoque disponível.').toBeGreaterThan(0);

    await autenticarClienteA(page);
    const pedidoId = await comprarUnidadePixEAprovar(page, request);
    await expect.poll(() => obterEstoqueProduto(request)).toBe(estoqueAntes - 1);

    const respostasSse: RespostaSseRegistrada[] = [];
    page.on('response', (res) => {
      if (new URL(res.url()).pathname === '/api/notificacoes/stream') {
        respostasSse.push({ status: res.status(), contentType: res.headers()['content-type'] ?? '' });
      }
    });

    await page.goto(`/pedidos/${pedidoId}`);
    const tituloPedido = page.getByRole('heading', { level: 1, name: /Pedido #\d+/ });
    await expect(tituloPedido).toBeVisible();
    const numeroPedido = (await tituloPedido.textContent())?.match(/#(\d+)/)?.[1];
    expect(numeroPedido, 'Número do pedido deve aparecer no cabeçalho.').toBeTruthy();

    const cabecalho = tituloPedido.locator('..');
    await expect(cabecalho).toContainText('Pago');

    await expect
      .poll(() => respostasSse.length, { message: 'Stream SSE /api/notificacoes/stream deve abrir em /pedidos/[id].' })
      .toBeGreaterThanOrEqual(1);
    expect(respostasSse[0]?.status).toBe(200);
    expect(respostasSse[0]?.contentType).toContain('text/event-stream');

    const linhaDoTempo = page.getByRole('list', { name: 'Linha do Tempo do Histórico do Pedido' });
    const entradasAntes = await linhaDoTempo.getByRole('listitem').count();
    expect(entradasAntes).toBeGreaterThanOrEqual(2);

    await verificarSemOverflowHorizontal(page);
    await executarAuditoriaA11y(page, testInfo, 'pedido-detalhe-antes-cancelamento-claro');
    await definirTema(page, 'dark');
    await executarAuditoriaA11y(page, testInfo, 'pedido-detalhe-antes-cancelamento-escuro');
    await definirTema(page, 'light');

    // Exatamente 2 cliques para cancelar (RNF-INT-15): gatilho + confirmação.
    await page.getByRole('button', { name: 'Cancelar Pedido' }).click();
    const dialogo = page.getByRole('alertdialog');
    await expect(dialogo).toBeVisible();
    await expect(dialogo).toContainText('Estorno automático:');
    await dialogo.getByRole('button', { name: 'Confirmar cancelamento' }).click();
    await expect(dialogo).toBeHidden();

    await expect(
      page.locator('[aria-live="polite"]').filter({ hasText: `Pedido #${numeroPedido} cancelado.` }),
    ).toHaveCount(1);
    await expect(cabecalho).toContainText('Cancelado');
    await expect(page.getByRole('button', { name: 'Cancelar Pedido' })).toHaveCount(0);
    await expect(linhaDoTempo.getByRole('listitem')).toHaveCount(entradasAntes + 1);
    await expect(linhaDoTempo.getByRole('listitem').last()).toContainText('Cancelado');
    await expect(linhaDoTempo.getByRole('listitem').last()).toContainText('Autor: Cliente');

    const secaoEstorno = page.getByRole('region', { name: 'Estorno do Pagamento' });
    await expect(secaoEstorno).toBeVisible();
    await expect(secaoEstorno).toContainText('Solicitado');
    await expect(secaoEstorno).toContainText(/R\$\s*214,90/);

    await expect.poll(() => obterEstoqueProduto(request)).toBe(estoqueAntes);

    await page.evaluate(() => {
      (window as Window & { __marcadorSemReload?: boolean }).__marcadorSemReload = true;
    });
    await postarStub(request, '/__cenario', { tipo: 'ESTORNO_CONCLUIDO', pedidoId });

    await expect(secaoEstorno).toContainText('Concluído', { timeout: 5_000 });
    await expect(
      page.locator('[aria-live="polite"]').filter({ hasText: 'Estorno do pedido concluído.' }),
    ).toHaveCount(1);
    const semReload = await page.evaluate(
      () => (window as Window & { __marcadorSemReload?: boolean }).__marcadorSemReload === true,
    );
    expect(semReload, 'Atualização do estorno deve ocorrer ao vivo via SSE sem reload manual.').toBe(true);

    await verificarSemOverflowHorizontal(page);
    await executarAuditoriaA11y(page, testInfo, 'pedido-detalhe-depois-cancelamento-claro');
    await definirTema(page, 'dark');
    await executarAuditoriaA11y(page, testInfo, 'pedido-detalhe-depois-cancelamento-escuro');
    await definirTema(page, 'light');

    const reenvioEstorno = await postarStub(request, '/__cenario', { tipo: 'ESTORNO_CONCLUIDO', pedidoId });
    expect(reenvioEstorno.duplicado).toBe(true);

    await page.goto('/notificacoes');
    await expect(page.getByRole('heading', { level: 1, name: 'Central de Notificações' })).toBeVisible();
    const listaNotificacoes = page.getByRole('list', { name: 'Lista de notificações' });
    const notificacaoEstorno = listaNotificacoes
      .getByRole('listitem')
      .filter({ hasText: `Estorno do Pedido #${numeroPedido} concluído` });
    await expect(notificacaoEstorno).toHaveCount(1);
    await expect(notificacaoEstorno).toContainText(
      'O Estorno do seu Pedido foi concluído pelo mesmo meio de pagamento.',
    );
  });

  test('não exibe botão Cancelar Pedido em pedido Enviado e mostra política de arrependimento', async ({
    page,
    request,
  }) => {
    await autenticarClienteA(page);
    const pedidoId = await comprarUnidadePixEAprovar(page, request);
    await postarStub(request, '/__cenario', { tipo: 'PEDIDO_STATUS', pedidoId, status: 'ENVIADO' });

    await page.goto(`/pedidos/${pedidoId}`);
    const tituloPedido = page.getByRole('heading', { level: 1, name: /Pedido #\d+/ });
    await expect(tituloPedido).toBeVisible();
    await expect(tituloPedido.locator('..')).toContainText('Enviado');
    await expect(page.getByRole('button', { name: 'Cancelar Pedido' })).toHaveCount(0);
    await expect(page.getByRole('region', { name: 'Política de arrependimento (7 dias)' })).toBeVisible();
  });
});
