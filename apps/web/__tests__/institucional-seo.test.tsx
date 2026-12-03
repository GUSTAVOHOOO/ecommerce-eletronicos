import { render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ requisitarApi: vi.fn() }));
vi.mock('@/lib/api', () => ({ requisitarApi: mocks.requisitarApi }));

import { RodapeInstitucional } from '@/components/RodapeInstitucional';
import PaginaContato, { metadata as contatoMetadata } from '@/app/(loja)/contato/page';
import robots from '@/app/robots';
import sitemap from '@/app/sitemap';

describe('Institucional e SEO (M4-26)', () => {
  beforeEach(() => { mocks.requisitarApi.mockReset(); });
  afterEach(() => { vi.unstubAllEnvs(); });

  it('RodapeInstitucional exibe identificação, CNPJ, atendimento, CDC/LGPD e link acessível para /contato', () => {
    render(<RodapeInstitucional />);
    const rodape = screen.getByRole('contentinfo');
    for (const texto of ['Volt Eletrônicos Comércio de Tecnologia Ltda.', '12.345.678/0001-99', 'Av. Engenharia de Sistemas, 1420', 'atendimento@volteletronicos.exemplo', '90 dias', '7 dias', 'LGPD']) expect(rodape).toHaveTextContent(texto);
    const linkContato = screen.getByRole('link', { name: 'Contato e informações legais' });
    expect(linkContato).toHaveAttribute('href', '/contato');
    expect(linkContato.className).toContain('tap');
  });

  it('PaginaContato (/contato) tem metadata pt-BR, dados completos e nenhum <form>', () => {
    expect(contatoMetadata.title).toBe('Contato e Informações Legais');
    const { container } = render(<PaginaContato />);
    expect(container.querySelectorAll('form')).toHaveLength(0);
    expect(screen.getByRole('heading', { level: 1, name: 'Contato e informações legais' })).toBeInTheDocument();
    for (const texto of ['Volt Eletrônicos Comércio de Tecnologia Ltda.', '12.345.678/0001-99', '(11) 4002-8922']) expect(screen.getByText(texto)).toBeInTheDocument();
    expect(screen.getByText(/Segunda a sexta/)).toBeInTheDocument();
  });

  it('robots() bloqueia rotas privadas e declara sitemap com APP_BASE_URL ou fallback', () => {
    vi.stubEnv('APP_BASE_URL', 'https://loja.volt.exemplo/loja');
    expect(robots()).toEqual({
      rules: { userAgent: '*', allow: '/', disallow: ['/admin', '/operacao', '/conta', '/enderecos', '/pedidos', '/lista-desejos', '/avaliacoes', '/notificacoes', '/checkout', '/api', '/trocar-senha-obrigatoria'] },
      sitemap: 'https://loja.volt.exemplo/sitemap.xml',
    });
    vi.stubEnv('APP_BASE_URL', 'url-invalida');
    expect(robots().sitemap).toBe('http://127.0.0.1:3000/sitemap.xml');
  });

  it('sitemap() retorna URLs públicas da loja, categorias e produtos e tolera falha na API', async () => {
    vi.stubEnv('APP_BASE_URL', 'https://loja.volt.exemplo');
    mocks.requisitarApi.mockImplementation(async (op: { caminho: string }) =>
      op.caminho === '/categorias' ? { dados: { itens: [{ slug: 'audio', subcategorias: [{ slug: 'fones' }] }] } } : { dados: { itens: [{ slug: 'fone-anc' }] } },
    );
    expect((await sitemap()).map((i) => i.url)).toEqual([
      'https://loja.volt.exemplo/', 'https://loja.volt.exemplo/busca', 'https://loja.volt.exemplo/comparar',
      'https://loja.volt.exemplo/contato', 'https://loja.volt.exemplo/categorias/audio',
      'https://loja.volt.exemplo/categorias/fones', 'https://loja.volt.exemplo/produtos/fone-anc',
    ]);
    mocks.requisitarApi.mockRejectedValue(new Error('offline'));
    vi.stubEnv('APP_BASE_URL', '');
    expect((await sitemap()).map((i) => i.url)).toEqual(['http://127.0.0.1:3000/', 'http://127.0.0.1:3000/busca', 'http://127.0.0.1:3000/comparar', 'http://127.0.0.1:3000/contato']);
  });
});
