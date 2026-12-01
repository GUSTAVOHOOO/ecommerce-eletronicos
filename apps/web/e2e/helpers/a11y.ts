import AxeBuilder from '@axe-core/playwright';
import { expect, type Page, type TestInfo } from '@playwright/test';

export const TAGS_WCAG_22_AA = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'] as const;

export const BREAKPOINT_MD_PX = 768;
export const TAMANHO_ALVO_MINIMO_PX = 24;

export type ModoTemaAlvo = 'light' | 'dark';

export type ResultadoAxe = Awaited<ReturnType<AxeBuilder['analyze']>>;

export interface ResumoQuatroEstadosAxe {
  violations: number;
  incomplete: number;
  passes: number;
  inapplicable: number;
}

export interface OpcoesAuditoriaA11y {
  tags?: readonly string[];
  incluir?: readonly string[];
  excluir?: readonly string[];
  exigirRegrasAprovadas?: boolean;
}

export interface ResultadoAuditoriaA11y {
  resultados: ResultadoAxe;
  resumoQuatroEstados: ResumoQuatroEstadosAxe;
  nomeAnexoIncomplete: string;
}

export interface AlvoInsuficiente {
  seletor: string;
  texto: string;
  largura: number;
  altura: number;
}

export interface ElementoFocadoAuditado {
  seletor: string;
  texto: string;
  indicadorFocoVisivel: boolean;
  dentroViewport: boolean;
  desobstruido: boolean;
  cobertoPor: string | null;
}

function normalizarNomeAnexo(nome: string): string {
  const limpo = nome
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '');

  return limpo || 'auditoria';
}

function formatarViolacoes(violacoes: ResultadoAxe['violations']): string {
  if (violacoes.length === 0) return '';

  return violacoes
    .map((violacao) => {
      const alvos = violacao.nodes.map((no) => no.target.join(' ')).join(', ');
      return `- [${violacao.impact ?? 'desconhecido'}] ${violacao.id}: ${violacao.help} (alvos: ${alvos})`;
    })
    .join('\n');
}

/**
 * Aguarda o término de transições e animações CSS finitas (ex.: `transition-colors` de 120ms
 * ao alternar Claro/Escuro) para evitar medições intermediárias de contraste pelo axe-core.
 */
export async function aguardarTransicoesCss(page: Page, limiteMs = 1500): Promise<void> {
  await page.evaluate(async (timeoutMs) => {
    const proximoQuadro = () =>
      new Promise<void>((resolve) => {
        window.requestAnimationFrame(() => resolve());
      });

    // Força flush de estilo e aguarda um frame para iniciar CSSTransitions pendentes.
    void document.documentElement.getBoundingClientRect();
    await proximoQuadro();

    const prazoFinal = performance.now() + timeoutMs;

    for (let rodada = 0; rodada < 6; rodada += 1) {
      const animacoesFinitas = document.getAnimations().filter((animacao) => {
        if (animacao.playState !== 'running' && !animacao.pending) {
          return false;
        }
        const timing = animacao.effect?.getComputedTiming();
        const iteracoes = timing?.iterations ?? 1;
        const fim = timing?.endTime;
        return (
          Number.isFinite(iteracoes) &&
          typeof fim === 'number' &&
          Number.isFinite(fim) &&
          fim > 0
        );
      });

      if (animacoesFinitas.length === 0) {
        break;
      }

      const restanteMs = Math.max(0, prazoFinal - performance.now());
      if (restanteMs === 0) {
        break;
      }

      let idTimeout: number | undefined;
      await Promise.race([
        Promise.allSettled(animacoesFinitas.map((animacao) => animacao.finished)),
        new Promise<void>((resolve) => {
          idTimeout = window.setTimeout(resolve, restanteMs);
        }),
      ]);
      if (idTimeout !== undefined) {
        window.clearTimeout(idTimeout);
      }

      await proximoQuadro();
    }
  }, limiteMs);
}

/**
 * Alterna o tema respeitando o controle exibido por viewport em AlternadorTema.tsx:
 * - desktop (>= 768px): botoes segmentados [data-theme-set="light"|"dark"]
 * - mobile (< 768px): botao de ciclo [data-theme-cycle] (light -> dark -> system -> light)
 */
export async function definirTema(page: Page, modoAlvo: ModoTemaAlvo): Promise<void> {
  const html = page.locator('html');
  const larguraViewport = page.viewportSize()?.width ?? 1280;

  if (larguraViewport >= BREAKPOINT_MD_PX) {
    const botaoTema = page.locator(`[data-theme-set="${modoAlvo}"]`);
    await expect(botaoTema).toBeVisible();
    await botaoTema.click();
    await expect(botaoTema).toHaveAttribute('aria-pressed', 'true');
  } else {
    const botaoCiclo = page.locator('[data-theme-cycle]');
    await expect(botaoCiclo).toBeVisible();

    for (let tentativa = 0; tentativa < 3; tentativa += 1) {
      const temaAtual = await html.getAttribute('data-tema');
      if (temaAtual === modoAlvo) {
        break;
      }
      await botaoCiclo.click();
    }

    const rotuloEsperado = modoAlvo === 'dark' ? /Escuro/ : /Claro/;
    await expect(botaoCiclo).toHaveAttribute('aria-label', rotuloEsperado);
  }

  await expect(html).toHaveAttribute('data-tema', modoAlvo);
  if (modoAlvo === 'dark') {
    await expect(html).toHaveClass(/\bdark\b/);
  } else {
    await expect(html).not.toHaveClass(/\bdark\b/);
  }

  await aguardarTransicoesCss(page);
}

const PROPS_REFLEXAO_ARIA_FIREFOX = [
  'ariaActionsElements',
  'ariaActiveDescendantElement',
  'ariaControlsElements',
  'ariaDescribedByElements',
  'ariaDetailsElements',
  'ariaErrorMessageElements',
  'ariaFlowToElements',
  'ariaLabelledByElements',
  'ariaOwnsElements',
] as const;

/**
 * Contorno para bug de engine no Gecko (Mozilla Bug 2090055 / Playwright #44135):
 * acessar getters de reflexão ARIA no mundo principal (axe-core) e no mundo utilitário
 * (locators do Playwright) derruba o processo de conteúdo no Firefox; o axe-core faz
 * fallback integral para atributos HTML (`aria-labelledby`, `aria-describedby`, etc.).
 */
async function executarAnaliseAxe(page: Page, builder: AxeBuilder): Promise<ResultadoAxe> {
  if (page.context().browser()?.browserType().name() !== 'firefox') {
    return builder.analyze();
  }

  await page.evaluate((props) => {
    const prototipo = Element.prototype as unknown as Record<string, unknown>;
    const originais = new Map<string, PropertyDescriptor>();
    for (const prop of props) {
      const desc = Object.getOwnPropertyDescriptor(prototipo, prop);
      if (desc?.configurable) {
        originais.set(prop, desc);
        Object.defineProperty(prototipo, prop, {
          configurable: true,
          enumerable: desc.enumerable ?? true,
          get: () => undefined,
        });
      }
    }
    (window as unknown as { __axeAriaOriginais?: Map<string, PropertyDescriptor> }).__axeAriaOriginais = originais;
  }, [...PROPS_REFLEXAO_ARIA_FIREFOX]);

  try {
    return await builder.analyze();
  } finally {
    await page
      .evaluate(() => {
        const w = window as unknown as { __axeAriaOriginais?: Map<string, PropertyDescriptor> };
        const originais = w.__axeAriaOriginais;
        if (!originais) return;
        const prototipo = Element.prototype as unknown as Record<string, unknown>;
        for (const [prop, desc] of originais) {
          Object.defineProperty(prototipo, prop, desc);
        }
        delete w.__axeAriaOriginais;
      })
      .catch(() => {});
  }
}

/**
 * Executa auditoria WCAG 2.2 AA com axe-core avaliando os quatro estados da API
 * (passes, violations, incomplete, inapplicable), serializando `incomplete` em
 * `axe-incomplete-<nome>.json` via `testInfo.attach()` e bloqueando em `violations`.
 */
export async function executarAuditoriaA11y(
  page: Page,
  testInfo: TestInfo,
  nome: string,
  opcoes: OpcoesAuditoriaA11y = {},
): Promise<ResultadoAuditoriaA11y> {
  const tags = [...(opcoes.tags ?? TAGS_WCAG_22_AA)];
  let builder = new AxeBuilder({ page }).withTags(tags);

  for (const seletor of opcoes.incluir ?? []) {
    builder = builder.include(seletor);
  }
  for (const seletor of opcoes.excluir ?? []) {
    builder = builder.exclude(seletor);
  }

  await aguardarTransicoesCss(page);

  const resultados = await executarAnaliseAxe(page, builder);

  const resumoQuatroEstados: ResumoQuatroEstadosAxe = {
    violations: resultados.violations.length,
    incomplete: resultados.incomplete.length,
    passes: resultados.passes.length,
    inapplicable: resultados.inapplicable.length,
  };

  const nomeNormalizado = normalizarNomeAnexo(nome);
  const nomeAnexoIncomplete = `axe-incomplete-${nomeNormalizado}.json`;

  const relatorioIncomplete = {
    nome: nomeNormalizado,
    projeto: testInfo.project.name,
    url: resultados.url,
    timestamp: resultados.timestamp,
    tags,
    quatroEstados: resumoQuatroEstados,
    incomplete: resultados.incomplete.map((item) => ({
      id: item.id,
      impact: item.impact ?? null,
      description: item.description,
      help: item.help,
      helpUrl: item.helpUrl,
      tags: item.tags,
      nodes: item.nodes.map((no) => ({
        target: no.target,
        html: no.html,
        failureSummary: no.failureSummary ?? null,
      })),
    })),
  };

  await testInfo.attach(nomeAnexoIncomplete, {
    body: Buffer.from(JSON.stringify(relatorioIncomplete, null, 2), 'utf-8'),
    contentType: 'application/json',
  });

  if (opcoes.exigirRegrasAprovadas ?? true) {
    expect(
      resumoQuatroEstados.passes,
      `axe-core (${nomeNormalizado}) deve validar regras aplicáveis no DOM renderizado.`,
    ).toBeGreaterThan(0);
  }

  expect(
    resultados.violations,
    `Violações WCAG 2.2 AA em "${nomeNormalizado}" (${testInfo.project.name}):\n${formatarViolacoes(resultados.violations)}`,
  ).toEqual([]);

  return {
    resultados,
    resumoQuatroEstados,
    nomeAnexoIncomplete,
  };
}

/**
 * WCAG 2.2 SC 1.4.10 (Reflow): garante ausência de overflow horizontal no viewport ativo.
 */
export async function verificarSemOverflowHorizontal(page: Page): Promise<void> {
  const medicao = await page.evaluate(() => {
    const innerWidth = window.innerWidth;
    const scrollWidth = document.documentElement.scrollWidth;
    const bodyScrollWidth = document.body.scrollWidth;

    const transbordamentos: Array<{ tag: string; id: string; classes: string; right: number }> = [];
    if (scrollWidth > innerWidth || bodyScrollWidth > innerWidth) {
      for (const el of Array.from(document.querySelectorAll('*'))) {
        const rect = el.getBoundingClientRect();
        if (rect.width > 0 && rect.height > 0 && rect.right > innerWidth + 0.5) {
          transbordamentos.push({
            tag: el.tagName.toLowerCase(),
            id: el.id,
            classes: typeof el.className === 'string' ? el.className.slice(0, 80) : '',
            right: Math.round(rect.right * 100) / 100,
          });
          if (transbordamentos.length >= 10) break;
        }
      }
    }

    return { innerWidth, scrollWidth, bodyScrollWidth, transbordamentos };
  });

  expect(
    medicao.scrollWidth,
    `Overflow horizontal detectado (scrollWidth=${medicao.scrollWidth}px > innerWidth=${medicao.innerWidth}px). Elementos: ${JSON.stringify(medicao.transbordamentos)}`,
  ).toBeLessThanOrEqual(medicao.innerWidth);

  expect(
    medicao.bodyScrollWidth,
    `Overflow horizontal no body (body.scrollWidth=${medicao.bodyScrollWidth}px > innerWidth=${medicao.innerWidth}px).`,
  ).toBeLessThanOrEqual(medicao.innerWidth);
}

/**
 * WCAG 2.2 SC 2.5.8 (Target Size - Minimum): garante que todo controle interativo visível
 * possua caixa de clique >= 24x24 px.
 */
export async function verificarAlvosMinimos(
  page: Page,
  tamanhoMinimoPx = TAMANHO_ALVO_MINIMO_PX,
): Promise<number> {
  const resultado = await page.evaluate((minimoPx) => {
    const seletorInterativos = [
      'a[href]',
      'button',
      'input:not([type="hidden"])',
      'select',
      'textarea',
      'summary',
      '[role="button"]',
      '[role="link"]',
      '[role="checkbox"]',
      '[role="radio"]',
      '[role="switch"]',
      '[role="tab"]',
      '[tabindex]:not([tabindex="-1"])',
    ].join(', ');

    const candidatos = Array.from(document.querySelectorAll<HTMLElement>(seletorInterativos));
    let totalVisiveis = 0;
    const insuficientes: Array<{
      seletor: string;
      texto: string;
      largura: number;
      altura: number;
    }> = [];

    for (const el of candidatos) {
      if (el.closest('[hidden], [inert], [aria-hidden="true"]')) {
        continue;
      }

      const estilo = window.getComputedStyle(el);
      if (
        estilo.display === 'none' ||
        estilo.visibility === 'hidden' ||
        Number(estilo.opacity) === 0
      ) {
        continue;
      }

      if (el.getClientRects().length === 0) {
        continue;
      }

      const rect = el.getBoundingClientRect();
      if (rect.width === 0 && rect.height === 0) {
        continue;
      }

      totalVisiveis += 1;

      if (rect.width < minimoPx || rect.height < minimoPx) {
        const tag = el.tagName.toLowerCase();
        const id = el.id ? `#${el.id}` : '';
        const attrTema =
          el.getAttribute('data-theme-set') !== null
            ? `[data-theme-set="${el.getAttribute('data-theme-set')}"]`
            : el.hasAttribute('data-theme-cycle')
              ? '[data-theme-cycle]'
              : '';
        const texto = (el.getAttribute('aria-label') || el.textContent || '')
          .replace(/\s+/g, ' ')
          .trim()
          .slice(0, 60);

        insuficientes.push({
          seletor: `${tag}${id}${attrTema}`,
          texto,
          largura: Math.round(rect.width * 100) / 100,
          altura: Math.round(rect.height * 100) / 100,
        });
      }
    }

    return { totalVisiveis, insuficientes };
  }, tamanhoMinimoPx);

  expect(
    resultado.totalVisiveis,
    'A página deve conter controles interativos visíveis para validação de tamanho de alvo (WCAG 2.5.8).',
  ).toBeGreaterThan(0);

  expect(
    resultado.insuficientes,
    `Controles interativos com alvo menor que ${tamanhoMinimoPx}x${tamanhoMinimoPx}px (WCAG 2.5.8): ${JSON.stringify(resultado.insuficientes, null, 2)}`,
  ).toEqual([]);

  return resultado.totalVisiveis;
}

/**
 * WCAG 2.2 SC 2.1.1 (Keyboard), 2.4.7 (Focus Visible) e 2.4.11 (Focus Not Obscured - Minimum):
 * percorre elementos interativos via Tab e valida foco visível e não obstruído por overlays/sticky.
 */
export async function verificarNavegacaoTecladoEFocoVisivel(
  page: Page,
  opcoes: { maxPassos?: number; minimoFocaveis?: number } = {},
): Promise<ElementoFocadoAuditado[]> {
  const maxPassos = opcoes.maxPassos ?? 30;
  const minimoFocaveis = opcoes.minimoFocaveis ?? 3;

  const visitados: ElementoFocadoAuditado[] = [];
  const assinaturasVistas = new Set<string>();

  for (let passo = 0; passo < maxPassos; passo += 1) {
    await page.keyboard.press('Tab');

    const estado = await page.evaluate(() => {
      const ativo = document.activeElement;
      if (
        !ativo ||
        !(ativo instanceof HTMLElement) ||
        ativo === document.body ||
        ativo === document.documentElement
      ) {
        return null;
      }

      const tag = ativo.tagName.toLowerCase();
      const id = ativo.id ? `#${ativo.id}` : '';
      const href = ativo.getAttribute('href') ? `[href="${ativo.getAttribute('href')}"]` : '';
      const tema =
        ativo.getAttribute('data-theme-set') !== null
          ? `[data-theme-set="${ativo.getAttribute('data-theme-set')}"]`
          : ativo.hasAttribute('data-theme-cycle')
            ? '[data-theme-cycle]'
            : '';
      const texto = (ativo.getAttribute('aria-label') || ativo.textContent || '')
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, 60);
      const seletor = `${tag}${id}${href}${tema}`;

      const estilo = window.getComputedStyle(ativo);
      const larguraOutline = Number.parseFloat(estilo.outlineWidth) || 0;
      const temOutline = estilo.outlineStyle !== 'none' && larguraOutline >= 1;
      const temBoxShadow = estilo.boxShadow !== 'none' && estilo.boxShadow.trim().length > 0;
      const indicadorFocoVisivel = temOutline || temBoxShadow;

      const rect = ativo.getBoundingClientRect();
      const dentroViewport =
        rect.width > 0 &&
        rect.height > 0 &&
        rect.bottom > 0 &&
        rect.top < window.innerHeight &&
        rect.right > 0 &&
        rect.left < window.innerWidth;

      let desobstruido = false;
      let cobertoPor: string | null = null;

      if (dentroViewport) {
        const left = Math.max(0, rect.left);
        const right = Math.min(window.innerWidth - 1, rect.right);
        const top = Math.max(0, rect.top);
        const bottom = Math.min(window.innerHeight - 1, rect.bottom);

        const margemX = Math.min(4, Math.max(0.5, (right - left) / 4));
        const margemY = Math.min(4, Math.max(0.5, (bottom - top) / 4));

        const pontos: Array<[number, number]> = [
          [(left + right) / 2, (top + bottom) / 2],
          [left + margemX, top + margemY],
          [right - margemX, top + margemY],
          [left + margemX, bottom - margemY],
          [right - margemX, bottom - margemY],
        ];

        for (const [x, y] of pontos) {
          const topo = document.elementFromPoint(x, y);
          if (!topo) continue;
          const pertenceAoAlvo =
            topo === ativo ||
            ativo.contains(topo) ||
            (topo instanceof HTMLLabelElement && topo.control === ativo);

          if (pertenceAoAlvo) {
            desobstruido = true;
            cobertoPor = null;
            break;
          }

          if (!cobertoPor) {
            cobertoPor = `${topo.tagName.toLowerCase()}${topo.id ? `#${topo.id}` : ''}`;
          }
        }
      }

      const assinatura = `${seletor}::${texto}::${Math.round(rect.left)}x${Math.round(rect.top)}`;

      return {
        assinatura,
        item: {
          seletor,
          texto,
          indicadorFocoVisivel,
          dentroViewport,
          desobstruido,
          cobertoPor,
        },
      };
    });

    if (!estado) {
      if (visitados.length >= minimoFocaveis) {
        break;
      }
      continue;
    }

    if (assinaturasVistas.has(estado.assinatura)) {
      break;
    }

    assinaturasVistas.add(estado.assinatura);
    visitados.push(estado.item);
  }

  expect(
    visitados.length,
    `Navegação via Tab alcançou apenas ${visitados.length} elemento(s) focável(is); mínimo esperado: ${minimoFocaveis}.`,
  ).toBeGreaterThanOrEqual(minimoFocaveis);

  const semIndicador = visitados.filter((item) => !item.indicadorFocoVisivel);
  expect(
    semIndicador,
    `Elementos focados sem indicador visível de foco (WCAG 2.4.7): ${JSON.stringify(semIndicador, null, 2)}`,
  ).toEqual([]);

  const foraViewport = visitados.filter((item) => !item.dentroViewport);
  expect(
    foraViewport,
    `Elementos focados fora do viewport (WCAG 2.4.11): ${JSON.stringify(foraViewport, null, 2)}`,
  ).toEqual([]);

  const obstruidos = visitados.filter((item) => !item.desobstruido);
  expect(
    obstruidos,
    `Elementos focados completamente obstruídos por outro elemento/header sticky (WCAG 2.4.11): ${JSON.stringify(obstruidos, null, 2)}`,
  ).toEqual([]);

  return visitados;
}
