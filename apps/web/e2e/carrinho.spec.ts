import { expect, test, type APIRequestContext, type Page } from '@playwright/test';
import { definirTema, executarAuditoriaA11y } from './helpers/a11y';
import { adquirirTravaStub, liberarTravaStub } from './helpers/trava-stub';

const STUB_CONTROL_URL = process.env.STUB_API_URL ?? 'http://127.0.0.1:4011';

async function resetarStub(request: APIRequestContext): Promise<void> {
  const resposta = await request.post(`${STUB_CONTROL_URL}/__reset`);
  expect(
    resposta.ok(),
    `O stub stateful deve estar ativo em ${STUB_CONTROL_URL} (execute "pnpm --filter web e2e:stub" e defina API_BASE_URL=http://127.0.0.1:4010).`,
  ).toBe(true);
}

async function configurarCenarioD25(
  request: APIRequestContext,
  cenario:
    | { tipo: 'PRECO_ALTERADO'; slug: string; novoPrecoCentavos: number }
    | { tipo: 'ESTOQUE_REDUZIDO'; slug: string; estoqueDisponivel: number }
    | { tipo: 'PRODUTO_DESATIVADO'; slug: string },
): Promise<void> {
  const resposta = await request.post(`${STUB_CONTROL_URL}/__cenario`, { data: cenario });
  expect(resposta.ok(), `Falha ao configurar cenário ${cenario.tipo} em ${STUB_CONTROL_URL}/__cenario`).toBe(
    true,
  );
}

async function adicionarPelaPdp(page: Page, slug: string): Promise<void> {
  await page.goto(`/produtos/${slug}`);
  await page.getByRole('button', { name: 'Adicionar ao Carrinho' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Produto adicionado ao Carrinho.' })).toBeVisible();
}

test.describe('TC-CAR-03: Carrinho sem botão "Atualizar", avisos D-25 e acessibilidade', () => {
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

  test('visitante adiciona pela PDP, altera quantidade sem botão "Atualizar" e remove até estado vazio', async ({
    page,
  }) => {
    await adicionarPelaPdp(page, 'hub-usb-c-7-em-1-aluminio');
    await page.getByRole('link', { name: 'Ver Carrinho' }).click();
    await expect(page).toHaveURL(/\/carrinho$/);
    await expect(page.getByRole('heading', { level: 1, name: 'Seu Carrinho' })).toBeVisible();

    const lista = page.getByRole('list', { name: 'Produtos no Carrinho' });
    await expect(lista.getByRole('heading', { level: 2, name: 'Hub USB-C 7 em 1 Alumínio' })).toBeVisible();

    const resumo = page.getByRole('complementary', { name: 'Resumo do Pedido' });
    await expect(resumo.locator('div', { hasText: 'Subtotal dos Produtos' })).toContainText(/R\$\s*200,00/);
    await expect(resumo.locator('div', { hasText: 'Total estimado' })).toContainText(/R\$\s*200,00/);
    await expect(page.getByRole('button', { name: /atualizar/i })).toHaveCount(0);

    await page.getByRole('button', { name: 'Aumentar quantidade de Hub USB-C 7 em 1 Alumínio' }).click();
    await expect(
      page.getByRole('spinbutton', { name: 'Alterar quantidade de Hub USB-C 7 em 1 Alumínio' }),
    ).toHaveValue('2');
    await expect(resumo.locator('div', { hasText: 'Subtotal dos Produtos' })).toContainText(/R\$\s*400,00/);
    await expect(resumo.locator('div', { hasText: 'Total estimado' })).toContainText(/R\$\s*400,00/);
    await expect(page.getByRole('button', { name: /atualizar/i })).toHaveCount(0);

    await page.getByRole('button', { name: 'Remover Hub USB-C 7 em 1 Alumínio' }).click();
    await expect(page.getByRole('heading', { level: 2, name: 'Seu Carrinho está vazio' })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Explorar vitrine' })).toBeVisible();
  });

  test('exibe os três avisos D-25 via /__cenario e recalcula ao ajustar estoque e remover item desativado', async ({
    page,
    request,
  }) => {
    await adicionarPelaPdp(page, 'hub-usb-c-7-em-1-aluminio');
    await adicionarPelaPdp(page, 'teclado-mecanico-abnt2-switch-tatil');
    await adicionarPelaPdp(page, 'mouse-optico-sem-fio-precision');

    await page.goto('/carrinho');
    const resumo = page.getByRole('complementary', { name: 'Resumo do Pedido' });
    const grupoTeclado = page.getByRole('group', {
      name: 'Quantidade de Teclado Mecânico ABNT2 Switch Tátil',
    });
    const campoTeclado = page.getByRole('spinbutton', {
      name: 'Alterar quantidade de Teclado Mecânico ABNT2 Switch Tátil',
    });
    const aumentarTeclado = page.getByRole('button', {
      name: 'Aumentar quantidade de Teclado Mecânico ABNT2 Switch Tátil',
    });
    await aumentarTeclado.click();
    await expect(campoTeclado).toHaveValue('2');
    await expect(grupoTeclado).toContainText('Quantidade: 2');
    await expect(resumo.locator('div', { hasText: 'Subtotal dos Produtos' })).toContainText(/R\$\s*1\.199,00/);
    await aumentarTeclado.click();
    await expect(campoTeclado).toHaveValue('3');
    await expect(grupoTeclado).toContainText('Quantidade: 3');
    await expect(resumo.locator('div', { hasText: 'Subtotal dos Produtos' })).toContainText(/R\$\s*1\.549,00/);

    await configurarCenarioD25(request, {
      tipo: 'PRECO_ALTERADO',
      slug: 'hub-usb-c-7-em-1-aluminio',
      novoPrecoCentavos: 25000,
    });
    await configurarCenarioD25(request, {
      tipo: 'ESTOQUE_REDUZIDO',
      slug: 'teclado-mecanico-abnt2-switch-tatil',
      estoqueDisponivel: 2,
    });
    await configurarCenarioD25(request, {
      tipo: 'PRODUTO_DESATIVADO',
      slug: 'mouse-optico-sem-fio-precision',
    });

    await page.reload();

    const avisos = page.getByRole('status', { name: 'Avisos do Carrinho' });
    await expect(avisos).toBeVisible();
    await expect(avisos).toContainText('Preço alterado');
    await expect(avisos).toContainText('O preço deste produto foi alterado.');
    await expect(avisos).toContainText('Estoque reduzido');
    await expect(avisos).toContainText('Apenas 2 unidade(s) disponível(is).');
    await expect(avisos).toContainText('Produto desativado');
    await expect(avisos).toContainText('Produto desativado e indisponível.');

    const lista = page.getByRole('list', { name: 'Produtos no Carrinho' });
    await expect(lista).toContainText('Preço atualizado');
    await expect(lista).toContainText('Apenas 2 em Estoque');
    await expect(lista).toContainText('Produto indisponível');
    await expect(lista).toContainText('Não incluído');

    await page.getByRole('button', { name: 'Diminuir quantidade de Teclado Mecânico ABNT2 Switch Tátil' }).click();
    await expect(campoTeclado).toHaveValue('2');
    await expect(grupoTeclado).toContainText('Quantidade: 2');
    await expect(avisos).not.toContainText('Estoque reduzido');
    await page.getByRole('button', { name: 'Remover Mouse Óptico Sem Fio Precision' }).click();
    await expect(
      lista.getByRole('heading', { level: 2, name: 'Mouse Óptico Sem Fio Precision' }),
    ).toHaveCount(0);

    await expect(avisos).not.toContainText('Produto desativado');

    await expect(resumo.locator('div', { hasText: 'Subtotal dos Produtos' })).toContainText(/R\$\s*950,00/);
    await expect(resumo.locator('div', { hasText: 'Total estimado' })).toContainText(/R\$\s*950,00/);
    await expect(page.getByRole('button', { name: /atualizar/i })).toHaveCount(0);
  });

  test('tela do carrinho com itens possui zero violações axe bloqueantes nos temas Claro e Escuro', async ({
    page,
  }, testInfo) => {
    await adicionarPelaPdp(page, 'hub-usb-c-7-em-1-aluminio');
    await page.goto('/carrinho');
    await expect(page.getByRole('heading', { level: 1, name: 'Seu Carrinho' })).toBeVisible();
    await expect(page.getByRole('list', { name: 'Produtos no Carrinho' })).toBeVisible();

    await executarAuditoriaA11y(page, testInfo, 'carrinho-com-itens-claro');
    await definirTema(page, 'dark');
    await executarAuditoriaA11y(page, testInfo, 'carrinho-com-itens-escuro');
  });
});
