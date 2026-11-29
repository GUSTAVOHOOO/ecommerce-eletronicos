import { expect, test, type Page } from '@playwright/test';
import { definirTema, verificarSemOverflowHorizontal } from '../helpers/a11y';

/**
 * Suíte holdout de regressão visual canônica (Cadência 3 — protegida por T01).
 *
 * Viewports canônicos configurados em playwright.config.ts:
 * - holdout-mobile:  375x812
 * - holdout-tablet:  768x1024
 * - holdout-desktop: 1280x800
 *
 * Execução canônica em Docker Linux (baselines em apps/web/e2e/__screenshots__/):
 * - Validar:
 *   pnpm --filter web run test:e2e:docker -- --project=holdout-mobile --project=holdout-tablet --project=holdout-desktop
 * - Gerar/atualizar baselines (somente revisão humana em Docker Linux; nunca no Windows):
 *   pnpm --filter web run test:e2e:docker -- --project=holdout-mobile --project=holdout-tablet --project=holdout-desktop --update-snapshots
 */

const OPCOES_SCREENSHOT = {
  animations: 'disabled' as const,
  fullPage: true,
  threshold: 0.2,
  maxDiffPixelRatio: 0.01,
};

async function estabilizarParaCaptura(page: Page): Promise<void> {
  await page.evaluate(async () => {
    if (document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }
    window.scrollTo(0, 0);
    if (document.fonts) {
      await document.fonts.ready;
    }
  });
  await page.mouse.move(-1, -1);
}

test.describe('Holdout visual canônico — Design System (/design-system)', () => {
  test('tema Claro — captura estável sem overflow horizontal', async ({ page }) => {
    await page.goto('/design-system');
    await expect(
      page.getByRole('heading', { level: 1, name: 'Vitrine do Design System' }),
    ).toBeVisible();

    await definirTema(page, 'light');
    await verificarSemOverflowHorizontal(page);
    await estabilizarParaCaptura(page);

    await expect(page).toHaveScreenshot('design-system-claro.png', OPCOES_SCREENSHOT);
  });

  test('tema Escuro — captura estável sem overflow horizontal', async ({ page }) => {
    await page.goto('/design-system');
    await expect(
      page.getByRole('heading', { level: 1, name: 'Vitrine do Design System' }),
    ).toBeVisible();

    await definirTema(page, 'dark');
    await verificarSemOverflowHorizontal(page);
    await estabilizarParaCaptura(page);

    await expect(page).toHaveScreenshot('design-system-escuro.png', OPCOES_SCREENSHOT);
  });
});
