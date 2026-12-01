import { expect, test } from '@playwright/test';
import { definirTema, executarAuditoriaA11y, verificarAlvosMinimos, verificarNavegacaoTecladoEFocoVisivel, verificarSemOverflowHorizontal } from './helpers/a11y';
import { adquirirTravaStub, liberarTravaStub } from './helpers/trava-stub';

const STUB_URL = process.env.STUB_API_URL ?? `http://127.0.0.1:${process.env.STUB_API_PORT ?? '4011'}`;

test.describe('Fluxo e acessibilidade de /cadastro', () => {
  test.describe.configure({ mode: 'serial' });

  test.beforeEach(async ({ request }) => {
    await adquirirTravaStub();
    try {
      const res = await request.post(`${STUB_URL}/__reset`);
      expect(res.ok(), `O stub stateful deve estar ativo em ${STUB_URL}.`).toBe(true);
    } catch (erro) {
      await liberarTravaStub();
      throw erro;
    }
  });

  test.afterEach(async () => {
    await liberarTravaStub();
  });

  test('/cadastro atende WCAG 2.2 AA nos temas Claro/Escuro, alterna senha, mantém marketing desmarcado e sem overflow', async ({ page }, testInfo) => {
    if (testInfo.project.name === 'mobile') await page.setViewportSize({ width: 360, height: 800 });
    await page.goto('/cadastro');
    await expect(page.getByRole('heading', { level: 1, name: 'Criar conta' })).toBeVisible();
    await expect(page.getByRole('checkbox', { name: /marketing/i })).not.toBeChecked();

    const senha = page.getByLabel('Senha', { exact: true });
    await expect(senha).toHaveAttribute('type', 'password');
    await page.getByRole('button', { name: 'Mostrar senha' }).click();
    await expect(senha).toHaveAttribute('type', 'text');
    await page.getByRole('button', { name: 'Ocultar senha' }).click();
    await expect(senha).toHaveAttribute('type', 'password');

    await executarAuditoriaA11y(page, testInfo, 'cadastro-claro');
    await verificarSemOverflowHorizontal(page);
    await verificarAlvosMinimos(page);
    await verificarNavegacaoTecladoEFocoVisivel(page, { maxPassos: 24, minimoFocaveis: 8 });

    await definirTema(page, 'dark');
    await executarAuditoriaA11y(page, testInfo, 'cadastro-escuro');
    await verificarSemOverflowHorizontal(page);
  });

  test('cadastra cliente com sucesso e exibe erro anti-enumeração ao repetir e-mail', async ({ page, context }) => {
    await page.goto('/cadastro');
    await page.getByLabel('Nome completo', { exact: true }).fill('Mariana Alves');
    await page.getByLabel('CPF', { exact: true }).fill('12345678909');
    await expect(page.getByLabel('CPF', { exact: true })).toHaveValue('123.456.789-09');
    await page.getByLabel('Telefone', { exact: true }).fill('11999998888');
    await expect(page.getByLabel('Telefone', { exact: true })).toHaveValue('(11) 99999-8888');
    await page.getByLabel('E-mail', { exact: true }).fill('mariana.nova@loja-eletronicos.local');
    await page.getByLabel('Senha', { exact: true }).fill('SenhaSegura2026!');
    await page.getByRole('button', { name: 'Criar conta' }).click();

    await expect(page).toHaveURL(/\/conta$/);
    const cookies = await context.cookies();
    expect(cookies.find((c) => c.name.endsWith('acesso'))?.httpOnly).toBe(true);

    await context.clearCookies();
    await page.goto('/cadastro');
    await page.getByLabel('Nome completo', { exact: true }).fill('Mariana Alves');
    await page.getByLabel('CPF', { exact: true }).fill('12345678909');
    await page.getByLabel('Telefone', { exact: true }).fill('11999998888');
    await page.getByLabel('E-mail', { exact: true }).fill('mariana.nova@loja-eletronicos.local');
    await page.getByLabel('Senha', { exact: true }).fill('SenhaSegura2026!');
    await page.getByRole('button', { name: 'Criar conta' }).click();

    await expect(page.getByRole('main').getByRole('alert')).toContainText('Não foi possível concluir o cadastro com os dados informados.');
    await expect(page.getByRole('link', { name: 'Recuperar acesso' })).toHaveAttribute('href', '/recuperar-senha');
  });
});
