import os from 'node:os';
import path from 'node:path';
import { expect, test, type APIRequestContext, type Page } from '@playwright/test';
import { executarAuditoriaA11y, verificarSemOverflowHorizontal } from './helpers/a11y';
import { adquirirTravaStub, liberarTravaStub } from './helpers/trava-stub';

const STUB_CONTROL_URL = process.env.STUB_API_URL ?? `http://127.0.0.1:${process.env.STUB_API_PORT ?? '4011'}`;
const PORTA_STUB = new URL(STUB_CONTROL_URL).port || '4011';
const CAMINHO_TRAVA_PORTA = path.join(os.tmpdir(), `loja-eletronicos-stub-${PORTA_STUB}.lock`);
const SLUG_SSD = 'ssd-nvme-2tb-pcie-4-0-edicao-limitada';
const NOME_SSD = 'SSD NVMe 2TB PCIe 4.0 Edição Limitada';
const SLUG_HUB = 'hub-usb-c-7-em-1-aluminio';
const DESVIO_RELOGIO_MS = 10 * 60 * 1000;
const CLIENTE_A = { email: 'cliente.a@loja-eletronicos.local', senha: 'ClienteADev2026!' } as const;
const CLIENTE_B = { email: 'cliente.b@loja-eletronicos.local', senha: 'ClienteBDev2026!' } as const;

async function resetarStub(request: APIRequestContext): Promise<void> {
  const resposta = await request.post(`${STUB_CONTROL_URL}/__reset`);
  expect(resposta.ok(), `Stub stateful indisponível em ${STUB_CONTROL_URL}`).toBe(true);
}

async function entrarEIrParaRevisaoPix(page: Page, credenciais: { email: string; senha: string }, slug: string): Promise<void> {
  await page.goto('/login');
  await page.getByLabel('E-mail').fill(credenciais.email);
  await page.getByLabel('Senha').fill(credenciais.senha);
  await page.getByRole('button', { name: 'Entrar' }).click();
  await expect(page).toHaveURL(/\/conta$/);

  await page.goto(`/produtos/${slug}`);
  await page.getByRole('button', { name: 'Adicionar ao Carrinho' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Produto adicionado ao Carrinho.' })).toBeVisible();

  await page.getByRole('link', { name: 'Ver Carrinho' }).click();
  await expect(page).toHaveURL(/\/carrinho$/);
  await page.getByRole('link', { name: 'Finalizar compra' }).click();
  await expect(page).toHaveURL(/\/checkout$/);

  await page.getByRole('link', { name: 'Continuar para Endereço' }).click();
  await expect(page.getByRole('heading', { level: 2, name: '2. Endereço de Entrega' })).toBeVisible();
  const botaoPagamento = page.getByRole('button', { name: 'Continuar para Pagamento' });
  await expect(botaoPagamento).toBeEnabled();
  await botaoPagamento.click();
  await expect(page.getByRole('heading', { level: 2, name: '3. Forma de Pagamento' })).toBeVisible();
  await page.getByRole('button', { name: 'Continuar para Revisão' }).click();
  await expect(page.getByRole('heading', { level: 2, name: '4. Revisão do Pedido' })).toBeVisible();
  await expect(page.getByRole('heading', { level: 3, name: 'Produtos do Pedido' })).toBeVisible();
}

function extrairSegundosMmSs(texto: string): number {
  const match = texto.trim().match(/^(\d{2}):(\d{2})$/);
  expect(match, `Formato esperado MM:SS no cronômetro PIX, recebido: "${texto}"`).not.toBeNull();
  return Number(match![1]) * 60 + Number(match![2]);
}

async function lerCronometroPix(page: Page) {
  const cronometro = page.locator('[data-expires-at][data-server-now]');
  await expect(cronometro).toBeVisible();
  const expiraEm = await cronometro.getAttribute('data-expires-at');
  const agoraServidor = await cronometro.getAttribute('data-server-now');
  expect(expiraEm).toBeTruthy();
  expect(agoraServidor).toBeTruthy();

  const textoTempo = (await cronometro.locator('[aria-live="off"]').textContent()) ?? '';
  const esperadoRealSeg = Math.max(0, Math.floor((Date.parse(expiraEm!) - Date.now()) / 1000));
  return { expiraEm: expiraEm!, agoraServidor: agoraServidor!, exibidoSeg: extrairSegundosMmSs(textoTempo), esperadoRealSeg };
}

test.describe('TC-PED-11 e TC-PAG-01: Concorrência pela última unidade, PIX pendente e relógio', () => {
  test.describe.configure({ mode: 'serial' });
  test.setTimeout(60_000);

  test.beforeEach(async ({ request }) => {
    await adquirirTravaStub(CAMINHO_TRAVA_PORTA);
    try {
      await resetarStub(request);
    } catch (erro) {
      await liberarTravaStub(CAMINHO_TRAVA_PORTA);
      throw erro;
    }
  });

  test.afterEach(async () => {
    await liberarTravaStub(CAMINHO_TRAVA_PORTA);
  });

  test('TC-PED-11: dois contextos disputam última unidade — um avança ao pagamento e o outro vê alerta de esgotado', async ({
    browser, request, baseURL, viewport, isMobile, hasTouch,
  }, testInfo) => {
    const opcoes = { baseURL, viewport, isMobile, hasTouch };
    const ctxA = await browser.newContext(opcoes);
    const ctxB = await browser.newContext(opcoes);

    try {
      const pageA = await ctxA.newPage();
      const pageB = await ctxB.newPage();

      await entrarEIrParaRevisaoPix(pageA, CLIENTE_A, SLUG_SSD);
      await entrarEIrParaRevisaoPix(pageB, CLIENTE_B, SLUG_SSD);

      await Promise.all([
        pageA.getByRole('button', { name: 'Confirmar Pedido' }).click(),
        pageB.getByRole('button', { name: 'Confirmar Pedido' }).click(),
      ]);

      const aguardarDesfecho = async (page: Page): Promise<'vencedor' | 'esgotado'> => {
        const alerta = page.getByRole('alert').filter({ hasText: NOME_SSD });
        return Promise.race([
          page.waitForURL(/\/checkout\/[0-9a-f-]+\/pagamento$/i, { timeout: 15_000 }).then(() => 'vencedor' as const),
          alerta.waitFor({ state: 'visible', timeout: 15_000 }).then(() => 'esgotado' as const),
        ]);
      };

      const [desfechoA, desfechoB] = await Promise.all([aguardarDesfecho(pageA), aguardarDesfecho(pageB)]);
      expect([desfechoA, desfechoB].sort()).toEqual(['esgotado', 'vencedor']);

      const paginaVencedora = desfechoA === 'vencedor' ? pageA : pageB;
      const paginaPerdedora = desfechoA === 'esgotado' ? pageA : pageB;

      await expect(paginaVencedora).toHaveURL(/\/checkout\/[0-9a-f-]+\/pagamento$/i);
      await expect(paginaVencedora.getByRole('heading', { level: 2, name: 'Pague com PIX' })).toBeVisible();
      await expect(paginaVencedora.getByLabel('Pix Copia e Cola')).toHaveValue(/BR\.GOV\.BCB\.PIX/);

      await expect(paginaPerdedora).toHaveURL(/\/checkout(\?etapa=revisao)?$/);
      const alertaEsgotado = paginaPerdedora.getByRole('alert').filter({ hasText: NOME_SSD });
      await expect(alertaEsgotado).toBeVisible();
      await expect(alertaEsgotado).toContainText(/quantidade disponível mudou|estoque insuficiente/i);
      await expect(alertaEsgotado).toContainText(/esgotado/i);

      const linkCarrinho = alertaEsgotado.getByRole('link', { name: 'Voltar ao Carrinho' });
      await expect(linkCarrinho).toHaveAttribute('href', '/carrinho');

      await executarAuditoriaA11y(paginaPerdedora, testInfo, 'tc-ped-11-alerta-esgotado');
      await verificarSemOverflowHorizontal(paginaPerdedora);

      await linkCarrinho.click();
      await expect(paginaPerdedora).toHaveURL(/\/carrinho$/);
      await expect(paginaPerdedora.getByRole('status', { name: 'Avisos do Carrinho' })).toContainText(/Apenas 0 unidade/i);

      const respProduto = await request.get(`${STUB_CONTROL_URL}/produtos/${SLUG_SSD}`);
      expect(respProduto.ok()).toBe(true);
      const produto = (await respProduto.json()) as { estoqueDisponivel: number };
      expect(produto.estoqueDisponivel).toBe(0);
    } finally {
      await Promise.all([ctxA.close(), ctxB.close()]);
    }
  });

  test('TC-PAG-01: reutiliza PIX pendente, mantém cronômetro com erro <= 1 s sob relógio +10 min e exibe CTA ao expirar', async ({
    page, request,
  }, testInfo) => {
    await page.clock.install({ time: Date.now() + DESVIO_RELOGIO_MS });

    await entrarEIrParaRevisaoPix(page, CLIENTE_A, SLUG_HUB);
    await page.getByRole('button', { name: 'Confirmar Pedido' }).click();
    await expect(page).toHaveURL(/\/checkout\/[0-9a-f-]+\/pagamento$/i);

    const urlPagamento = page.url();
    const pedidoId = urlPagamento.match(/\/checkout\/([0-9a-f-]+)\/pagamento$/i)?.[1];
    expect(pedidoId).toBeTruthy();

    await expect(page.getByRole('heading', { level: 2, name: 'Pague com PIX' })).toBeVisible();
    await expect(page.getByRole('img', { name: /QR Code PIX do Pedido #/ })).toBeVisible();

    const codigoPixInicial = await page.getByLabel('Pix Copia e Cola').inputValue();
    expect(codigoPixInicial).toMatch(/BR\.GOV\.BCB\.PIX/);

    const leituraInicial = await lerCronometroPix(page);
    const agoraNavegadorMs = await page.evaluate(() => Date.now());
    expect(agoraNavegadorMs - Date.parse(leituraInicial.agoraServidor)).toBeGreaterThanOrEqual(9 * 60 * 1000);
    expect(leituraInicial.exibidoSeg).toBeGreaterThanOrEqual(28 * 60);
    expect(Math.abs(leituraInicial.exibidoSeg - leituraInicial.esperadoRealSeg)).toBeLessThanOrEqual(1);

    await expect
      .poll(async () => (await lerCronometroPix(page)).exibidoSeg, { timeout: 5_000 })
      .toBeLessThan(leituraInicial.exibidoSeg);

    const leituraAposTick = await lerCronometroPix(page);
    expect(leituraAposTick.exibidoSeg).toBeGreaterThanOrEqual(28 * 60);
    expect(Math.abs(leituraAposTick.exibidoSeg - leituraAposTick.esperadoRealSeg)).toBeLessThanOrEqual(1);

    await page.goto('/conta');
    await expect(page).toHaveURL(/\/conta$/);
    await page.goto(urlPagamento);
    await expect(page.getByRole('heading', { level: 2, name: 'Pague com PIX' })).toBeVisible();

    await expect(page.getByLabel('Pix Copia e Cola')).toHaveValue(codigoPixInicial);
    const leituraReaberta = await lerCronometroPix(page);
    expect(leituraReaberta.expiraEm).toBe(leituraInicial.expiraEm);
    expect(leituraReaberta.exibidoSeg).toBeGreaterThanOrEqual(28 * 60);
    expect(Math.abs(leituraReaberta.exibidoSeg - leituraReaberta.esperadoRealSeg)).toBeLessThanOrEqual(1);

    await page.reload();
    await expect(page.getByLabel('Pix Copia e Cola')).toHaveValue(codigoPixInicial);
    const leituraRecarregada = await lerCronometroPix(page);
    expect(leituraRecarregada.expiraEm).toBe(leituraInicial.expiraEm);
    expect(Math.abs(leituraRecarregada.exibidoSeg - leituraRecarregada.esperadoRealSeg)).toBeLessThanOrEqual(1);

    await executarAuditoriaA11y(page, testInfo, 'tc-pag-01-pix-reutilizado');
    await verificarSemOverflowHorizontal(page);

    const respExpirar = await request.post(`${STUB_CONTROL_URL}/__webhook`, {
      data: { pedidoId, tipo: 'PAGAMENTO_EXPIRADO' },
    });
    expect(respExpirar.ok()).toBe(true);

    await expect(page.getByRole('heading', { level: 2, name: 'Prazo esgotado' })).toBeVisible({ timeout: 5_000 });
    await expect(page.getByRole('img', { name: /QR Code PIX do Pedido #/ })).toHaveCount(0);
    await expect(page.getByRole('link', { name: 'Refazer Pedido' })).toHaveAttribute('href', '/carrinho');
  });
});
