import { expect, test, type APIRequestContext, type Page } from '@playwright/test';
import {
  definirTema,
  executarAuditoriaA11y,
  verificarAlvosMinimos,
  verificarNavegacaoTecladoEFocoVisivel,
  verificarSemOverflowHorizontal,
} from './helpers/a11y';
import { CREDENCIAIS_CLIENTE_A, entrarComCredenciais } from './helpers/login';
import { adquirirTravaStub, liberarTravaStub } from './helpers/trava-stub';

const STUB_URL = process.env.STUB_API_URL ?? `http://127.0.0.1:${process.env.STUB_API_PORT ?? '4011'}`;

async function resetarStub(request: APIRequestContext): Promise<void> {
  const res = await request.post(`${STUB_URL}/__reset`);
  expect(res.ok(), `O stub stateful deve estar ativo em ${STUB_URL}.`).toBe(true);
}

async function autenticarEIrParaEnderecos(page: Page): Promise<void> {
  await page.goto('/enderecos');
  await expect(page).toHaveURL(/\/login\?retorno=%2Fenderecos$/);
  await entrarComCredenciais(page, CREDENCIAIS_CLIENTE_A.email, CREDENCIAIS_CLIENTE_A.senha, {
    urlEsperada: /\/enderecos$/,
  });
  await expect(page.getByRole('heading', { level: 1, name: 'Endereços de Entrega' })).toBeVisible();
}

test.describe('Tela /enderecos — visual do protótipo, fluxos e WCAG 2.2 AA', () => {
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

  test('atende WCAG 2.2 AA nos temas Claro/Escuro, 360px/1280px, teclado e sem controles de protótipo', async ({
    page,
  }, testInfo) => {
    if (testInfo.project.name === 'mobile') {
      await page.setViewportSize({ width: 360, height: 800 });
    }
    await autenticarEIrParaEnderecos(page);

    await expect(page.getByText('2 de 5 endereços')).toBeVisible();
    await expect(page.getByRole('list', { name: 'Endereços de Entrega cadastrados' })).toBeVisible();
    await expect(page.getByRole('heading', { level: 2, name: 'Casa' })).toBeVisible();
    await expect(page.getByRole('heading', { level: 2, name: 'Trabalho' })).toBeVisible();
    await expect(page.getByText('Endereço padrão', { exact: true })).toBeVisible();
    await page.reload();
    await expect(page.getByText('2 de 5 endereços')).toBeVisible();
    await expect(page.getByRole('heading', { level: 2, name: 'Casa' })).toBeVisible();
    await expect(page.getByRole('heading', { level: 2, name: 'Trabalho' })).toBeVisible();
    await expect(page.getByText(/Estados do protótipo/i)).toHaveCount(0);
    await expect(page.getByRole('button', { name: /Simular/i })).toHaveCount(0);

    await executarAuditoriaA11y(page, testInfo, 'enderecos-claro');
    await verificarSemOverflowHorizontal(page);
    await verificarAlvosMinimos(page);
    await verificarNavegacaoTecladoEFocoVisivel(page, { maxPassos: 28, minimoFocaveis: 8 });

    await definirTema(page, 'dark');
    await executarAuditoriaA11y(page, testInfo, 'enderecos-escuro');
    await verificarSemOverflowHorizontal(page);
    await verificarAlvosMinimos(page);
  });

  test('executa ViaCEP, fallback manual 503, limite 5/5, troca de padrão e estado vazio', async ({
    page,
    request,
  }, testInfo) => {
    await autenticarEIrParaEnderecos(page);

    // 1. Novo endereço via ViaCEP (3/5)
    await page.getByRole('button', { name: 'Novo endereço' }).click();
    await expect(page.getByLabel('Logradouro')).toBeDisabled();
    await page.evaluate(() => window.scrollTo(0, 0));
    await executarAuditoriaA11y(page, testInfo, 'enderecos-formulario-claro');
    await verificarAlvosMinimos(page);

    await page.getByLabel('CEP').fill('30130-010');
    await page.getByRole('button', { name: 'Buscar CEP' }).click();
    await expect(page.getByText('Endereço preenchido a partir do CEP.')).toBeVisible();
    await expect(page.getByLabel('Logradouro')).toHaveValue('Praça Sete de Setembro');
    await expect(page.getByLabel('UF')).toHaveValue('MG');

    await page.getByLabel('Apelido').fill('BH Centro');
    await page.getByLabel('Destinatário').fill('Ana Oliveira');
    await page.getByLabel('Número').fill('240');
    await page.getByRole('button', { name: 'Salvar endereço' }).click();
    await expect(page.getByText('3 de 5 endereços')).toBeVisible();

    // 2. Fallback manual em 503 no ViaCEP (4/5)
    const cenarioRes = await request.post(`${STUB_URL}/__cenario`, {
      data: { rota: '/cep/90010000', metodo: 'GET', status: 503, codigo: 'SERVICO_CEP_INDISPONIVEL' },
    });
    expect(cenarioRes.ok()).toBe(true);

    await page.getByRole('button', { name: 'Novo endereço' }).click();
    await page.getByLabel('CEP').fill('90010-000');
    await page.getByRole('button', { name: 'Buscar CEP' }).click();
    await expect(page.getByRole('main').getByRole('alert')).toContainText('Preencha o endereço manualmente');
    await expect(page.getByLabel('Logradouro')).toBeEnabled();

    await page.getByLabel('Apelido').fill('Sul');
    await page.getByLabel('Destinatário').fill('Ana Oliveira');
    await page.getByLabel('Logradouro').fill('Rua dos Andradas');
    await page.getByLabel('Número').fill('500');
    await page.getByLabel('Bairro').fill('Centro');
    await page.getByLabel('Cidade').fill('Porto Alegre');
    await page.getByLabel('UF').selectOption('RS');
    await page.getByRole('button', { name: 'Salvar endereço' }).click();
    await expect(page.getByText('4 de 5 endereços')).toBeVisible();

    // 3. Quinto endereço -> limite 5/5 com botão desabilitado e aviso
    await page.getByRole('button', { name: 'Novo endereço' }).click();
    await page.getByLabel('CEP').fill('30130-010');
    await page.getByRole('button', { name: 'Buscar CEP' }).click();
    await expect(page.getByLabel('Logradouro')).toBeEnabled();
    await page.getByLabel('Apelido').fill('Estúdio');
    await page.getByLabel('Destinatário').fill('Ana Oliveira');
    await page.getByLabel('Número').fill('12');
    await page.getByRole('button', { name: 'Salvar endereço' }).click();

    await expect(page.getByText('5 de 5 endereços')).toBeVisible();
    const btnNovo = page.getByRole('button', { name: 'Novo endereço' });
    await expect(btnNovo).toBeDisabled();
    await expect(btnNovo).toHaveAttribute('aria-describedby', 'aviso-limite-enderecos');
    await expect(page.locator('#aviso-limite-enderecos')).toBeVisible();

    // 4. Definir outro como padrão e excluir todos até o estado vazio
    await page.getByRole('button', { name: 'Definir como padrão' }).first().click();
    await expect(
      page.getByRole('status').filter({ hasText: 'Endereço padrão atualizado.' }),
    ).toBeVisible();
    await expect(page.getByText('Endereço padrão', { exact: true })).toBeVisible();

    for (let restantes = 5; restantes > 0; restantes -= 1) {
      await page.getByRole('button', { name: 'Excluir' }).first().click();
      await page.getByRole('button', { name: 'Confirmar exclusão' }).click();
      await expect(page.getByText(`${restantes - 1} de 5 endereços`)).toBeVisible();
    }

    await expect(page.getByRole('heading', { name: 'Nenhum Endereço de Entrega cadastrado' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Cadastrar primeiro endereço' })).toBeEnabled();
  });
});
