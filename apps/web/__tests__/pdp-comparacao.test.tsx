import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { SelecionarComparacao, lerSelecao } from '@/components/SelecionarComparacao';
import { GET } from '@/app/imagens/[arquivo]/route';
import { calcularFrete } from '@/app/(loja)/produtos/[slug]/actions';
import { carregarComparacao } from '@/app/(loja)/comparar/actions';
vi.mock('@/lib/env', () => ({ obterEnv: () => ({ API_BASE_URL: 'https://api.example/v1' }) }));
vi.mock('@/lib/api', () => ({ requisitarApi: vi.fn() }));
vi.mock('@/app/(loja)/comparar/actions', () => ({ carregarComparacao: vi.fn() }));
const id = '123e4567-e89b-42d3-a456-426614174000';
const id2 = '123e4567-e89b-42d3-a456-426614174001';
const categoria = '123e4567-e89b-42d3-a456-426614174002';
beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  vi.restoreAllMocks();
});
describe('seleção de comparação', () => {
  it('valida categoria no servidor antes de salvar apenas IDs na sessão', async () => {
    sessionStorage.setItem('comparacao-produtos', JSON.stringify([id]));
    vi.mocked(carregarComparacao).mockResolvedValueOnce({
      erro: 'Escolha produtos da mesma categoria.',
    });
    const { unmount } = render(
      <SelecionarComparacao produtoId={id2} categoriaId={id2} nome="B" />,
    );
    fireEvent.click(screen.getByRole('button'));
    expect(await screen.findByRole('alert')).toHaveTextContent('mesma categoria');
    expect(carregarComparacao).toHaveBeenCalledWith([id, id2]);
    expect(lerSelecao()).toEqual([id]);
    unmount();
    vi.mocked(carregarComparacao).mockResolvedValueOnce({
      dados: {
        categoriaId: categoria,
        categoriaNome: 'Categoria',
        produtos: [{ id }, { id: id2 }],
        indisponiveis: [],
      },
    } as never);
    const segundo = render(
      <SelecionarComparacao produtoId={id2} categoriaId={categoria} nome="B" />,
    );
    fireEvent.click(screen.getByRole('button'));
    await waitFor(() => expect(lerSelecao()).toEqual([id, id2]));
    expect(sessionStorage.getItem('comparacao-produtos')).toBe(JSON.stringify([id, id2]));
    expect(localStorage.getItem('comparacao-produtos')).toBeNull();
    segundo.unmount();
  });
  it('impede quinto produto', () => {
    sessionStorage.setItem(
      'comparacao-produtos',
      JSON.stringify([0, 1, 2, 3].map((n) => `123e4567-e89b-42d3-a456-42661417400${n}`)),
    );
    render(
      <SelecionarComparacao
        produtoId="123e4567-e89b-42d3-a456-426614174005"
        categoriaId={categoria}
        nome="E"
      />,
    );
    fireEvent.click(screen.getByRole('button'));
    expect(screen.getByRole('alert')).toHaveTextContent('até 4');
  });
  it('descarta seleção adulterada', () => {
    sessionStorage.setItem('comparacao-produtos', '[{"produtoId":"inválido"}]');
    expect(lerSelecao()).toEqual([]);
  });
});
describe('proxy de imagens', () => {
  it('recusa caminho inválido sem acessar backend', async () => {
    const fetch = vi.spyOn(globalThis, 'fetch');
    const res = await GET(new Request('http://localhost'), {
      params: Promise.resolve({ arquivo: '../x.webp' }),
    });
    expect(res.status).toBe(404);
    expect(fetch).not.toHaveBeenCalled();
  });
  it('repassa bytes intactos e somente cabeçalhos seguros', async () => {
    const bytes = new Uint8Array([1, 2, 3]);
    const fetch = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValue(
        new Response(bytes, { headers: { 'content-type': 'image/webp', 'x-private': 'secret' } }),
      );
    const res = await GET(new Request('http://localhost'), {
      params: Promise.resolve({ arquivo: `${id}.webp` }),
    });
    expect(fetch).toHaveBeenCalledWith(
      `https://api.example/v1/imagens/${id}.webp`,
      expect.objectContaining({ redirect: 'error' }),
    );
    expect([...new Uint8Array(await res.arrayBuffer())]).toEqual([1, 2, 3]);
    expect(res.headers.get('cache-control')).toContain('immutable');
    expect(res.headers.get('x-private')).toBeNull();
  });
  it('recusa tipo incorreto e resposta grande', async () => {
    vi.spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(new Response('x', { headers: { 'content-type': 'text/html' } }))
      .mockResolvedValueOnce(
        new Response('x', {
          headers: { 'content-type': 'image/webp', 'content-length': '6000000' },
        }),
      );
    const args = { params: Promise.resolve({ arquivo: `${id}.webp` }) };
    expect((await GET(new Request('http://localhost'), args)).status).toBe(502);
    expect((await GET(new Request('http://localhost'), args)).status).toBe(502);
  });
});
it('valida CEP antes de consultar frete', async () => {
  const form = new FormData();
  form.set('cep', '123');
  form.set('produtoId', id);
  expect((await calcularFrete({}, form)).erro).toMatch(/CEP válido/);
});
