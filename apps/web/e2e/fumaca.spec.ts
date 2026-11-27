import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';

const TAGS_WCAG_22_AA = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];

test.describe('Fumaça e acessibilidade WCAG 2.2 AA (Marco 0)', () => {
  test('página inicial (/) carrega nos temas Claro e Escuro sem violações axe', async ({
    page,
  }) => {
    await page.goto('/');
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();

    const resultadoClaro = await new AxeBuilder({ page })
      .withTags(TAGS_WCAG_22_AA)
      .analyze();
    expect(resultadoClaro.violations).toEqual([]);

    await page.locator('[data-theme-set="dark"]').click();
    await expect(page.locator('html')).toHaveClass(/dark/);

    const resultadoEscuro = await new AxeBuilder({ page })
      .withTags(TAGS_WCAG_22_AA)
      .analyze();
    expect(resultadoEscuro.violations).toEqual([]);
  });

  test('vitrine (/design-system) exibe primitivos nos temas Claro e Escuro sem violações axe', async ({
    page,
  }) => {
    await page.goto('/design-system');
    await expect(
      page.getByRole('heading', { level: 1, name: 'Vitrine do Design System' }),
    ).toBeVisible();
    await expect(page.getByRole('button', { name: 'Adicionar ao Carrinho' }).first()).toBeVisible();

    const resultadoClaro = await new AxeBuilder({ page })
      .withTags(TAGS_WCAG_22_AA)
      .analyze();
    expect(resultadoClaro.violations).toEqual([]);

    await page.locator('[data-theme-set="dark"]').click();
    await expect(page.locator('html')).toHaveClass(/dark/);

    const resultadoEscuro = await new AxeBuilder({ page })
      .withTags(TAGS_WCAG_22_AA)
      .analyze();
    expect(resultadoEscuro.violations).toEqual([]);
  });
});
