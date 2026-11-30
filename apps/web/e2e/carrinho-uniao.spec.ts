import { expect, test, type APIRequestContext, type BrowserContext, type Page } from '@playwright/test';
import { executarAuditoriaA11y, verificarSemOverflowHorizontal } from './helpers/a11y';
import { adquirirTravaStub, liberarTravaStub } from './helpers/trava-stub';

const STUB_CONTROL_URL = process.env.STUB_API_URL ?? 'http://127.0.0.1:4011';
const SLUG_HUB = 'hub-usb-c-7-em-1-aluminio';
const NOME_HUB = 'Hub USB-C 7 em 1 Alumínio';
const EMAIL_CLIENTE_A = 'cliente.a@loja-eletronicos.local';
const SENHA_CLIENTE_A = 'ClienteADev2026!';

async function resetarStub(request: APIRequestContext): Promise<void> {
  const resposta = await request.post(`${STUB_CONTROL_URL}/__reset`);
  expect(
    resposta.ok(),
    `O stub stateful deve estar ativo em ${STUB_CONTROL_URL} (execute "pnpm --filter web e2e:stub").`,
  ).toBe(true);
}

async function configurarPrecoAlterado(
  request: APIRequestContext,
  slug: string,
  novoPrecoCentavos: number,
): Promise<void> {
  const resposta = await request.post(`${STUB_CONTROL_URL}/__cenario`, {
    data: { tipo: 'PRECO_ALTERADO', slug, novoPrecoCentavos },
  });
  expect(resposta.ok(), `Falha ao configurar cenário PRECO_ALTERADO em ${STUB_CONTROL_URL}/__cenario`).toBe(true);
}

async function cookiesAutenticacaoECarrinho(context: BrowserContext) {
  const todos = await context.cookies();
  return {
    acesso: todos.find((c) => c.name.endsWith('acesso')),
    renovacao: todos.find((c) => c.name.endsWith('renovacao')),
    carrinho: todos.find((c) => c.name.endsWith('carrinho')),
  };
}

async function adicionarNoCarrinhoEIrParaLogin(page: Page, context: BrowserContext): Promise<void> {
  await page.goto(`/produtos/${SLUG_HUB}`);
  await page.getByRole('button', { name: 'Adicionar ao Carrinho' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Produto adicionado ao Carrinho.' })).toBeVisible();

  const antesDoLogin = await cookiesAutenticacaoECarrinho(context);
  expect(antesDoLogin.carrinho?.httpOnly).toBe(true);
  expect(antesDoLogin.acesso).toBeUndefined();

  await page.getByRole('link', { name: 'Ver Carrinho' }).click();
  await expect(page).toHaveURL(/\/carrinho$/);
  await expect(page.getByRole('heading', { level: 1, name: 'Seu Carrinho' })).toBeVisible();
  await expect(
    page.getByRole('list', { name: 'Produtos no Carrinho' }).getByRole('heading', { level: 2, name: NOME_HUB }),
  ).toBeVisible();

  await page.getByRole('link', { name: 'Finalizar compra' }).click();
  await expect(page).toHaveURL(/\/login\?retorno=%2Fcheckout$/);
}

async function entrarComoClienteA(page: Page): Promise<void> {
  await page.getByLabel('E-mail').fill(EMAIL_CLIENTE_A);
  await page.getByLabel('Senha').fill(SENHA_CLIENTE_A);
  await page.getByRole('button', { name: 'Entrar' }).click();
}

test.describe('TC-CAR-05: Login a partir do carrinho, união e redirecionamento condicional (D-42)', () => {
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

  test('união sem mudanças redireciona para /checkout?etapa=endereco, mantém item no resumo e apaga cookie visitante', async ({
    page,
    context,
  }, testInfo) => {
    await adicionarNoCarrinhoEIrParaLogin(page, context);
    await entrarComoClienteA(page);

    await expect(page).toHaveURL(/\/checkout\?etapa=endereco$/);
    await expect(page.getByRole('heading', { level: 1, name: 'Finalizar Pedido' })).toBeVisible();
    await expect(page.getByRole('heading', { level: 2, name: '2. Endereço de Entrega' })).toBeVisible();

    const resumo = page.getByRole('complementary', { name: 'Resumo do Pedido' });
    await expect(resumo.getByRole('listitem')).toContainText(`1× ${NOME_HUB}`);
    await expect(resumo.getByRole('listitem')).toContainText(/R\$\s*200,00/);

    const depoisDoLogin = await cookiesAutenticacaoECarrinho(context);
    expect(depoisDoLogin.acesso?.httpOnly).toBe(true);
    expect(depoisDoLogin.renovacao?.httpOnly).toBe(true);
    expect(depoisDoLogin.carrinho).toBeUndefined();

    await executarAuditoriaA11y(page, testInfo, 'checkout-pos-uniao-sem-mudancas');
    await verificarSemOverflowHorizontal(page);
  });

  test('união com mudança no carrinho volta para /carrinho exibindo o aviso e apaga cookie visitante', async ({
    page,
    context,
    request,
  }, testInfo) => {
    await adicionarNoCarrinhoEIrParaLogin(page, context);
    await configurarPrecoAlterado(request, SLUG_HUB, 25000);
    await entrarComoClienteA(page);

    await expect(page).toHaveURL(/\/carrinho$/);
    await expect(page.getByRole('heading', { level: 1, name: 'Seu Carrinho' })).toBeVisible();

    const avisos = page.getByRole('status', { name: 'Avisos do Carrinho' });
    await expect(avisos).toBeVisible();
    await expect(avisos).toContainText('Preço alterado');
    await expect(avisos).toContainText('O preço deste produto foi alterado.');

    const lista = page.getByRole('list', { name: 'Produtos no Carrinho' });
    await expect(lista.getByRole('heading', { level: 2, name: NOME_HUB })).toBeVisible();
    await expect(lista).toContainText('Preço atualizado');

    const resumo = page.getByRole('complementary', { name: 'Resumo do Pedido' });
    await expect(resumo.locator('div', { hasText: 'Subtotal dos Produtos' })).toContainText(/R\$\s*250,00/);

    const depoisDoLogin = await cookiesAutenticacaoECarrinho(context);
    expect(depoisDoLogin.acesso?.httpOnly).toBe(true);
    expect(depoisDoLogin.renovacao?.httpOnly).toBe(true);
    expect(depoisDoLogin.carrinho).toBeUndefined();

    await executarAuditoriaA11y(page, testInfo, 'carrinho-pos-uniao-com-aviso');
    await verificarSemOverflowHorizontal(page);
  });
});
