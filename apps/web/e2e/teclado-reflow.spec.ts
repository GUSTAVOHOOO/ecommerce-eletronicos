import { expect, test } from '@playwright/test';
import {
  BREAKPOINT_MD_PX,
  TAMANHO_ALVO_MINIMO_PX,
  definirTema,
  executarAuditoriaA11y,
  verificarAlvosMinimos,
  verificarNavegacaoTecladoEFocoVisivel,
  verificarSemOverflowHorizontal,
} from './helpers/a11y';

const ROTAS_MARCO_0 = [
  { nome: 'inicio', caminho: '/', minimoFocaveis: 4 },
  { nome: 'design-system', caminho: '/design-system', minimoFocaveis: 8 },
] as const;

test.describe('Teclado, foco visível, reflow, alvos mínimos e alertas (WCAG 2.2 AA)', () => {
  for (const rota of ROTAS_MARCO_0) {
    test(`${rota.caminho} — reflow sem overflow horizontal (1.4.10) e alvos >= ${TAMANHO_ALVO_MINIMO_PX}x${TAMANHO_ALVO_MINIMO_PX}px (2.5.8) nos temas Claro e Escuro`, async ({
      page,
    }) => {
      await page.goto(rota.caminho);
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible();

      await verificarSemOverflowHorizontal(page);
      await verificarAlvosMinimos(page, TAMANHO_ALVO_MINIMO_PX);

      await definirTema(page, 'dark');
      await verificarSemOverflowHorizontal(page);
      await verificarAlvosMinimos(page, TAMANHO_ALVO_MINIMO_PX);
    });

    test(`${rota.caminho} — navegação só por teclado (2.1.1) com foco visível e desobstruído (2.4.7 / 2.4.11)`, async ({
      page,
    }) => {
      await page.goto(rota.caminho);
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible();

      // Primeiro Tab alcança o link de salto ("Pular para o conteúdo") dentro do viewport.
      await page.keyboard.press('Tab');
      const skipLink = page.locator('a.skip-link');
      await expect(skipLink).toBeFocused();
      await expect(skipLink).toBeInViewport();

      // Continua a navegação sequencial por teclado no restante da página.
      await verificarNavegacaoTecladoEFocoVisivel(page, {
        maxPassos: 35,
        minimoFocaveis: rota.minimoFocaveis,
      });

      // Repete validação de foco no tema Escuro a partir do topo do documento.
      await definirTema(page, 'dark');
      await page.reload();
      await expect(page.locator('html')).toHaveClass(/\bdark\b/);

      await verificarNavegacaoTecladoEFocoVisivel(page, {
        maxPassos: 35,
        minimoFocaveis: rota.minimoFocaveis,
      });
    });
  }

  test('alternância de tema operável exclusivamente por teclado (2.1.1)', async ({ page }) => {
    await page.goto('/');
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();

    const larguraViewport = page.viewportSize()?.width ?? 1280;
    const controleTema =
      larguraViewport >= BREAKPOINT_MD_PX
        ? page.locator('[data-theme-set="dark"]')
        : page.locator('[data-theme-cycle]');

    await expect(controleTema).toBeVisible();

    let focado = false;
    for (let passo = 0; passo < 15; passo += 1) {
      await page.keyboard.press('Tab');
      if (await controleTema.evaluate((el) => el === document.activeElement)) {
        focado = true;
        break;
      }
    }

    expect(
      focado,
      'O controle de alternância de tema deve ser alcançável via Tab.',
    ).toBe(true);

    await page.keyboard.press('Enter');
    await expect(page.locator('html')).toHaveClass(/\bdark\b/);
    await expect(page.locator('html')).toHaveAttribute('data-tema', 'dark');
  });

  test('/design-system — região de alerta (role="alert", 4.1.3) vinculada ao campo inválido nos temas Claro e Escuro', async ({
    page,
  }, testInfo) => {
    await page.goto('/design-system');

    const campoCupom = page.locator('#ds-cupom');
    const alertaCupom = page.getByRole('main').getByRole('alert');

    await expect(campoCupom).toHaveAttribute('aria-invalid', 'true');
    await expect(campoCupom).toHaveAttribute('aria-describedby', 'ds-cupom-erro');
    await expect(alertaCupom).toBeVisible();
    await expect(alertaCupom).toHaveAttribute('id', 'ds-cupom-erro');
    await expect(alertaCupom).toContainText('Cupom vencido');

    await executarAuditoriaA11y(page, testInfo, 'design-system-alerta-claro', {
      incluir: ['#ds-cupom', '#ds-cupom-erro'],
    });

    await definirTema(page, 'dark');
    await expect(alertaCupom).toBeVisible();

    await executarAuditoriaA11y(page, testInfo, 'design-system-alerta-escuro', {
      incluir: ['#ds-cupom', '#ds-cupom-erro'],
    });
  });
});
