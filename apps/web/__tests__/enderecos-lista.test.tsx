import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '@/lib/api-error';

const mocks = vi.hoisted(() => ({
  exigirPapel: vi.fn(), requisitar: vi.fn(), ler: vi.fn(), revalidatePath: vi.fn(),
  redirect: vi.fn((d: string): never => { throw new Error(`REDIRECT:${d}`); }),
}));
vi.mock('next/headers', () => ({ cookies: vi.fn(async () => ({})), headers: vi.fn(async () => new Headers()) }));
vi.mock('next/cache', () => ({ revalidatePath: mocks.revalidatePath }));
vi.mock('next/navigation', () => ({ redirect: mocks.redirect, notFound: vi.fn() }));
vi.mock('@/lib/dal', () => ({ exigirPapel: mocks.exigirPapel }));
vi.mock('@/lib/cookie', () => ({ lerCookie: mocks.ler }));
vi.mock('@/lib/api', () => ({ requisitarApi: mocks.requisitar }));
vi.mock('@/components/CabecalhoVitrine', () => ({ CabecalhoVitrine: () => null }));

import EnderecosPage from '@/app/(cliente)/enderecos/page';
import { ListaEnderecos, type EnderecoEntrega } from '@/app/(cliente)/enderecos/lista-enderecos';

const criar = (n: number, padrao = false): EnderecoEntrega => ({
  id: `00000000-0000-4000-8000-00000000000${n}`, apelido: `Endereço ${n}`, destinatario: `Ana ${n}`, cep: `0131010${n}`,
  logradouro: 'Av. Paulista', numero: String(100 + n), complemento: n === 1 ? 'Apto 12' : null, bairro: 'Bela Vista', cidade: 'São Paulo', uf: 'SP', padrao,
});

describe('rota /enderecos (listagem, padrão e remoção)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.requisitar.mockReset();
    mocks.exigirPapel.mockResolvedValue({ id: 'u1', papel: 'CLIENTE', nome: 'Ana', email: 'ana@example.com' });
    mocks.ler.mockReturnValue('token-servidor');
  });
  it('exige autenticação via DAL, limita a 5 endereços e desabilita criação no limite', async () => {
    mocks.requisitar.mockResolvedValueOnce({ dados: { itens: [1, 2, 3, 4, 5, 6].map((n) => criar(n, n === 1)) }, status: 200, correlationId: 'cid' });
    render(await EnderecosPage());
    expect(mocks.exigirPapel).toHaveBeenCalledWith('CLIENTE', { retorno: '/enderecos' });
    expect(mocks.requisitar).toHaveBeenCalledWith(expect.objectContaining({ metodo: 'get', caminho: '/conta/enderecos', cache: 'no-store' }));
    expect(screen.getAllByRole('listitem')).toHaveLength(5);
    expect(screen.queryByText('Endereço 6')).not.toBeInTheDocument();
    expect(screen.getByText('Endereço padrão')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Novo endereço' })).toBeDisabled();
    mocks.exigirPapel.mockRejectedValueOnce(new Error('REDIRECT:/login?retorno=%2Fenderecos'));
    await expect(EnderecosPage()).rejects.toThrow('REDIRECT:/login?retorno=%2Fenderecos');
  });
  it('exibe estado vazio acessível com botão de criação habilitado', () => {
    render(<ListaEnderecos enderecosIniciais={[]} />);
    expect(screen.getByRole('heading', { name: 'Nenhum Endereço de Entrega cadastrado' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Novo endereço' })).toBeEnabled();
  });
  it('define padrão, remove endereço promovendo padrão e trata erros RFC 9457', async () => {
    mocks.requisitar.mockResolvedValueOnce({ dados: criar(2, true), status: 200, correlationId: 'cid' });
    const user = userEvent.setup();
    render(<ListaEnderecos enderecosIniciais={[criar(1, true), criar(2, false)]} />);
    await user.click(screen.getByRole('button', { name: 'Definir como padrão' }));
    expect(await screen.findByRole('status')).toHaveTextContent('Endereço padrão atualizado.');
    expect(mocks.requisitar).toHaveBeenCalledWith(expect.objectContaining({ metodo: 'patch', caminho: '/conta/enderecos/{enderecoId}', parametrosCaminho: { enderecoId: criar(2).id }, corpo: { padrao: true } }));
    expect(mocks.revalidatePath).toHaveBeenCalledWith('/enderecos');
    const itens = screen.getAllByRole('listitem');
    expect(within(itens[1]!).getByText('Endereço padrão')).toBeInTheDocument();
    mocks.requisitar.mockRejectedValueOnce(new ApiError({ codigo: 'RECURSO_NAO_ENCONTRADO', status: 404, title: 'Erro', detail: 'stack interna', correlationId: 'cid' }));
    const botaoExcluir = within(itens[1]!).getByRole('button', { name: 'Excluir' });
    await waitFor(() => expect(botaoExcluir).toBeEnabled());
    await user.click(botaoExcluir);
    const botaoConfirmar = await within(itens[1]!).findByRole('button', { name: 'Confirmar exclusão' });
    await waitFor(() => expect(botaoConfirmar).toBeEnabled());
    await user.click(botaoConfirmar);
    const alerta = await screen.findByRole('alert');
    expect(alerta).toHaveTextContent('Este registro não está mais disponível.');
    expect(alerta.textContent).not.toContain('stack interna');
    mocks.requisitar.mockResolvedValueOnce({ dados: undefined, status: 204, correlationId: 'cid' });
    const botaoConfirmarNovamente = await within(itens[1]!).findByRole('button', { name: 'Confirmar exclusão' });
    await waitFor(() => expect(botaoConfirmarNovamente).toBeEnabled());
    await user.click(botaoConfirmarNovamente);
    expect(await screen.findByRole('status')).toHaveTextContent('Endereço excluído com sucesso.');
    await waitFor(() => expect(screen.getAllByRole('listitem')).toHaveLength(1));
    expect(screen.getByText('Endereço padrão')).toBeInTheDocument();
  });
});
