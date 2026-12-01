import { expect, test, type APIRequestContext, type Page } from '@playwright/test';
import { definirTema, executarAuditoriaA11y, verificarSemOverflowHorizontal } from './helpers/a11y';
import { adquirirTravaStub, liberarTravaStub } from './helpers/trava-stub';

const STUB_CONTROL_URL = process.env.STUB_API_URL ?? 'http://127.0.0.1:4011';
const SLUG_PRODUTO_CARO = 'notebook-eletronico-pro-14-16gb';
const SLUG_PRODUTO_HUB = 'hub-usb-c-7-em-1-aluminio';

async function postarStub(
  request: APIRequestContext,
  rota: '/__reset' | '/__webhook' | '/__cenario',
  data?: Record<string, unknown>,
): Promise<void> {
  const resposta = await request.post(`${STUB_CONTROL_URL}${rota}`, data ? { data } : undefined);
  expect(resposta.ok(), `POST ${rota} falhou com status ${resposta.status()}.`).toBe(true);
}

async function comprarHubPixEAprovar(page: Page, request: APIRequestContext): Promise<string> {
  await page.goto('/login');
  await page.getByLabel('E-mail').fill('cliente.a@loja-eletronicos.local');
  await page.getByLabel('Senha').fill('ClienteADev2026!');
  await page.getByRole('button', { name: 'Entrar' }).click();
  await expect(page).toHaveURL(/\/conta$/);

  await page.goto(`/produtos/${SLUG_PRODUTO_HUB}`);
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
  await revisao.getByRole('button', { name: 'Confirmar Pedido' }).click();

  await expect(page).toHaveURL(/\/checkout\/[0-9a-f-]+\/pagamento$/i);
  const pedidoId = new URL(page.url()).pathname.match(/^\/checkout\/([0-9a-f-]+)\/pagamento$/i)?.[1];
  expect(pedidoId, `URL de pagamento inesperada: ${page.url()}`).toBeTruthy();
  if (!pedidoId) throw new Error(`URL de pagamento inesperada: ${page.url()}`);

  await postarStub(request, '/__webhook', { pedidoId, tipo: 'PAGAMENTO_APROVADO' });
  return pedidoId;
}

test.describe('TC-LEG-02 (PDP): Preço à vista, parcelamento e garantias em modo somente leitura', () => {
  test('exibe preço à vista, tabela de parcelamento até 12x, garantia legal separada da contratual e passa no axe', async ({
    page,
  }, testInfo) => {
    await page.goto(`/produtos/${SLUG_PRODUTO_CARO}`);
    await expect(page.locator('html')).toHaveAttribute('lang', 'pt-BR');

    const detalhes = page.getByRole('region', { name: 'Detalhes comerciais do Produto' });
    await expect(detalhes.getByRole('heading', { level: 1, name: 'Notebook Eletrônico Pro 14" 16GB' })).toBeVisible();
    await expect(detalhes.getByText(/^R\$\s*4\.499,00$/)).toBeVisible();
    await expect(detalhes.getByText('à vista no PIX, boleto ou cartão de crédito')).toBeVisible();
    await expect(detalhes.getByText(/ou até 12x de R\$\s*374,91 sem juros no cartão/i)).toBeVisible();

    const resumoParcelas = detalhes.locator('details > summary');
    await expect(resumoParcelas).toContainText('Ver tabela de parcelas (até 12x sem juros, parcela mín. R$ 50,00)');
    await resumoParcelas.click();
    const listaParcelas = detalhes.locator('details > ul > li');
    await expect(listaParcelas).toHaveCount(12);
    await expect(listaParcelas.last()).toContainText(/12x de R\$\s*374,91 sem juros/);

    const garantiaLegal = detalhes.locator('span', { hasText: /^Garantia legal:\s*90 dias\s*\(CDC art\. 26, II\)$/ });
    const garantiaContratual = detalhes.locator('span', { hasText: /Garantia contratual:\s*12 meses\s*\(fabricante\)/ });
    await expect(garantiaLegal).toBeVisible();
    await expect(garantiaContratual).toBeVisible();
    await expect(garantiaLegal).not.toContainText('Garantia contratual');

    await verificarSemOverflowHorizontal(page);
    await executarAuditoriaA11y(page, testInfo, 'pdp-exibicao-legal-claro');
    await definirTema(page, 'dark');
    await executarAuditoriaA11y(page, testInfo, 'pdp-exibicao-legal-escuro');
    await definirTema(page, 'light');
  });

  test('exibe garantia legal de 90 dias separada da contratual em segundo produto ativo com 4x sem juros', async ({
    page,
  }) => {
    await page.goto(`/produtos/${SLUG_PRODUTO_HUB}`);
    const detalhes = page.getByRole('region', { name: 'Detalhes comerciais do Produto' });
    await expect(detalhes.getByText(/^R\$\s*200,00$/)).toBeVisible();
    await expect(detalhes.getByText('à vista no PIX, boleto ou cartão de crédito')).toBeVisible();
    await expect(detalhes.getByText(/ou até 4x de R\$\s*50,00 sem juros no cartão/i)).toBeVisible();

    await detalhes.locator('details > summary').click();
    const listaParcelas = detalhes.locator('details > ul > li');
    await expect(listaParcelas).toHaveCount(4);
    await expect(listaParcelas.last()).toContainText(/4x de R\$\s*50,00 sem juros/);

    const garantiaLegal = detalhes.locator('span', { hasText: /^Garantia legal:\s*90 dias\s*\(CDC art\. 26, II\)$/ });
    const garantiaContratual = detalhes.locator('span', { hasText: /Garantia contratual:\s*6 meses\s*\(fabricante\)/ });
    await expect(garantiaLegal).toBeVisible();
    await expect(garantiaContratual).toBeVisible();
    await expect(garantiaLegal).not.toContainText('Garantia contratual');
  });
});

test.describe('TC-LEG-02 (Pedido): Política de arrependimento de 7 dias em ENTREGUE e ausente em PAGO', () => {
  test.describe.configure({ mode: 'serial' });

  test.beforeEach(async ({ request }) => {
    await adquirirTravaStub();
    try {
      await postarStub(request, '/__reset');
    } catch (erro) {
      await liberarTravaStub();
      throw erro;
    }
  });

  test.afterEach(async () => {
    await liberarTravaStub();
  });

  test('oculta aviso de arrependimento em pedido PAGO, exibe em ENTREGUE e passa no axe Claro e Escuro', async ({
    page,
    request,
  }, testInfo) => {
    const pedidoId = await comprarHubPixEAprovar(page, request);

    await page.goto(`/pedidos/${pedidoId}`);
    const tituloPedido = page.getByRole('heading', { level: 1, name: /Pedido #\d+/ });
    await expect(tituloPedido).toBeVisible();
    await expect(tituloPedido.locator('..')).toContainText('Pago');

    const regiaoArrependimento = page.getByRole('region', { name: 'Política de arrependimento (7 dias)' });
    await expect(regiaoArrependimento).toHaveCount(0);

    await postarStub(request, '/__cenario', { tipo: 'PEDIDO_STATUS', pedidoId, status: 'ENTREGUE', diasAtras: 2 });
    await page.goto(`/pedidos/${pedidoId}`);
    await expect(tituloPedido.locator('..')).toContainText('Entregue');
    await expect(regiaoArrependimento).toBeVisible();
    await expect(regiaoArrependimento).toContainText('7 dias corridos');
    await expect(regiaoArrependimento).toContainText('Art. 49 do CDC');

    await verificarSemOverflowHorizontal(page);
    await executarAuditoriaA11y(page, testInfo, 'pedido-entregue-arrependimento-claro');
    await definirTema(page, 'dark');
    await executarAuditoriaA11y(page, testInfo, 'pedido-entregue-arrependimento-escuro');
    await definirTema(page, 'light');
  });
});
