import { expect, test, type Page } from '@playwright/test';
import { definirTema, executarAuditoriaA11y, verificarSemOverflowHorizontal } from './helpers/a11y';
import { adquirirTravaStub, liberarTravaStub } from './helpers/trava-stub';

const STUB_API_URL = process.env.STUB_API_URL ?? `http://127.0.0.1:${process.env.STUB_API_PORT ?? '4011'}`;
const SLUG_CATEGORIA = 'informatica';
const SLUG_PRODUTO = 'notebook-eletronico-pro-14-16gb';

const TRECHOS_RODAPE = [
  'Volt Eletrônicos Comércio de Tecnologia Ltda.',
  '12.345.678/0001-99',
  'fictício',
  'Av. Engenharia de Sistemas, 1420',
  'atendimento@volteletronicos.exemplo',
  'Garantia legal de 90 dias (CDC art. 26, II)',
  'Arrependimento em até 7 dias corridos',
  'CDC art. 49',
  'Cancelamento com Estorno automático',
  'LGPD',
] as const;

const ROTAS_VITRINE = [
  { nome: 'home', caminho: '/' },
  { nome: 'busca', caminho: '/busca' },
  { nome: 'categoria', caminho: `/categorias/${SLUG_CATEGORIA}` },
  { nome: 'pdp', caminho: `/produtos/${SLUG_PRODUTO}` },
] as const;

async function verificarRodapeInstitucional(page: Page): Promise<void> {
  const rodape = page.getByRole('contentinfo');
  await expect(rodape).toBeVisible();
  for (const trecho of TRECHOS_RODAPE) {
    await expect(rodape).toContainText(trecho);
  }
  const linkContato = rodape.getByRole('link', { name: 'Contato e informações legais' });
  await expect(linkContato).toBeVisible();
  await expect(linkContato).toHaveAttribute('href', '/contato');
}

async function verificarLabelInName(page: Page): Promise<void> {
  const falhas = await page.evaluate(() => {
    const normalizar = (texto: string) => texto.normalize('NFKC').replace(/\s+/g, ' ').trim().toLowerCase();
    const extrairTextoVisivel = (raiz: Element): string => {
      let acumulado = '';
      for (const no of Array.from(raiz.childNodes)) {
        if (no.nodeType === Node.TEXT_NODE) {
          acumulado += ` ${no.textContent ?? ''}`;
        } else if (no instanceof HTMLElement) {
          const estilo = window.getComputedStyle(no);
          if (
            no.hasAttribute('hidden') ||
            no.getAttribute('aria-hidden') === 'true' ||
            no.classList.contains('sr-only') ||
            estilo.display === 'none' ||
            estilo.visibility === 'hidden'
          ) {
            continue;
          }
          acumulado += ` ${extrairTextoVisivel(no)}`;
        }
      }
      return normalizar(acumulado);
    };

    const violacoes: Array<{ seletor: string; ariaLabel: string; textoVisivel: string }> = [];
    const controles = document.querySelectorAll<HTMLElement>(
      'a[aria-label], button[aria-label], [role="link"][aria-label], [role="button"][aria-label]',
    );
    for (const el of Array.from(controles)) {
      if (el.closest('[hidden], [inert], [aria-hidden="true"]')) continue;
      const estilo = window.getComputedStyle(el);
      if (estilo.display === 'none' || estilo.visibility === 'hidden' || el.getClientRects().length === 0) continue;
      const textoVisivel = extrairTextoVisivel(el);
      const ariaLabel = normalizar(el.getAttribute('aria-label') ?? '');
      if (textoVisivel && !ariaLabel.includes(textoVisivel)) {
        violacoes.push({ seletor: el.tagName.toLowerCase(), ariaLabel, textoVisivel });
      }
    }
    return violacoes;
  });

  expect(falhas, `Violação WCAG 2.5.3 (aria-label deve conter o texto visível): ${JSON.stringify(falhas)}`).toEqual([]);
}

test.describe('TC-LEG-01: Rodapé institucional, /contato estática e SEO', () => {
  test.describe.configure({ mode: 'serial' });

  test.beforeEach(async ({ request }) => {
    await adquirirTravaStub();
    try {
      const resposta = await request.post(`${STUB_API_URL}/__reset`);
      expect(resposta.ok(), `POST ${STUB_API_URL}/__reset falhou com status ${resposta.status()}.`).toBe(true);
    } catch (erro) {
      await liberarTravaStub();
      throw erro;
    }
  });

  test.afterEach(async () => {
    await liberarTravaStub();
  });

  test('exibe rodapé institucional em Home, listagem e PDP, navega para /contato sem formulário e cumpre WCAG 2.5.3', async ({
    page,
  }) => {
    for (const rota of ROTAS_VITRINE) {
      await page.goto(rota.caminho);
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
      await verificarRodapeInstitucional(page);
      await verificarLabelInName(page);
      await verificarSemOverflowHorizontal(page);
    }

    await page.getByRole('contentinfo').getByRole('link', { name: 'Contato e informações legais' }).click();
    await expect(page).toHaveURL(/\/contato$/);
    await expect(page.getByRole('heading', { level: 1, name: 'Contato e informações legais' })).toBeVisible();

    await verificarRodapeInstitucional(page);
    await verificarLabelInName(page);
    await verificarSemOverflowHorizontal(page);

    const conteudoPrincipal = page.getByRole('main');
    await expect(conteudoPrincipal.locator('form')).toHaveCount(0);
    for (const texto of [
      'Volt Eletrônicos Comércio de Tecnologia Ltda.',
      '12.345.678/0001-99',
      'Av. Engenharia de Sistemas, 1420, Bloco B — São Paulo/SP',
      '04538-132',
      'atendimento@volteletronicos.exemplo',
      '(11) 4002-8922',
      'Segunda a sexta, das 8h às 18h (horário de Brasília).',
      'Garantia legal de 90 dias (CDC art. 26, II)',
      'Arrependimento em até 7 dias corridos',
      'LGPD: exportação de dados e exclusão de conta com retenção fiscal de Pedidos por 5 anos.',
    ]) {
      await expect(conteudoPrincipal).toContainText(texto);
    }
  });

  test('responde HTTP 200 com conteúdo válido em /robots.txt e /sitemap.xml', async ({ request }) => {
    const resRobots = await request.get('/robots.txt');
    expect(resRobots.status()).toBe(200);
    expect(resRobots.headers()['content-type']).toContain('text/plain');
    const bodyRobots = await resRobots.text();
    expect(bodyRobots).toMatch(/User-Agent:\s*\*/i);
    expect(bodyRobots).toMatch(/Allow:\s*\//i);
    expect(bodyRobots).toContain('Disallow: /admin');
    expect(bodyRobots).toContain('Disallow: /conta');
    expect(bodyRobots).toMatch(/Sitemap:\s*https?:\/\/.+\/sitemap\.xml/i);

    const resSitemap = await request.get('/sitemap.xml');
    expect(resSitemap.status()).toBe(200);
    expect(resSitemap.headers()['content-type']).toContain('xml');
    const bodySitemap = await resSitemap.text();
    expect(bodySitemap).toContain('<urlset');
    expect(bodySitemap).toContain('<loc>');
    expect(bodySitemap).toContain('/busca</loc>');
    expect(bodySitemap).toContain('/contato</loc>');
    expect(bodySitemap).toContain(`/categorias/${SLUG_CATEGORIA}</loc>`);
    expect(bodySitemap).toContain(`/produtos/${SLUG_PRODUTO}</loc>`);
  });

  test('passa na auditoria @axe-core/playwright em Claro e Escuro sem overflow horizontal', async ({
    page,
  }, testInfo) => {
    const rotasAuditoria = [
      ...ROTAS_VITRINE,
      { nome: 'contato', caminho: '/contato' },
    ] as const;

    for (const rota of rotasAuditoria) {
      await page.goto(rota.caminho);
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
      await verificarSemOverflowHorizontal(page);
      await executarAuditoriaA11y(page, testInfo, `institucional-${rota.nome}-claro`);

      await definirTema(page, 'dark');
      await verificarSemOverflowHorizontal(page);
      await executarAuditoriaA11y(page, testInfo, `institucional-${rota.nome}-escuro`);
      await definirTema(page, 'light');
    }
  });
});
