import { expect, test } from '@playwright/test';
import { definirTema, executarAuditoriaA11y } from './helpers/a11y';

test.describe('Fumaça e acessibilidade WCAG 2.2 AA (Marco 0)', () => {
  test('página inicial (/) carrega nos temas Claro e Escuro sem violações axe', async ({
    page,
  }, testInfo) => {
    await page.goto('/');
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();

    await executarAuditoriaA11y(page, testInfo, 'inicio-claro');

    await definirTema(page, 'dark');
    await executarAuditoriaA11y(page, testInfo, 'inicio-escuro');
  });

  test('vitrine (/design-system) exibe primitivos nos temas Claro e Escuro sem violações axe', async ({
    page,
  }, testInfo) => {
    await page.goto('/design-system');
    await expect(
      page.getByRole('heading', { level: 1, name: 'Vitrine do Design System' }),
    ).toBeVisible();
    await expect(page.getByRole('button', { name: 'Adicionar ao Carrinho' }).first()).toBeVisible();

    await executarAuditoriaA11y(page, testInfo, 'design-system-claro');

    await definirTema(page, 'dark');
    await executarAuditoriaA11y(page, testInfo, 'design-system-escuro');
  });
});
