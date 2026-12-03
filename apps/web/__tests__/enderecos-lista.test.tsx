import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '@/lib/api-error';

const mocks = vi.hoisted(() => ({
  exigirPapel: vi.fn(), requisitar: vi.fn(), ler: vi.fn(), lerSessao: vi.fn(), gravarSessao: vi.fn(),
  apagarSessao: vi.fn(), renovarSessao: vi.fn(), revalidatePath: vi.fn(), cookieStore: {},
  redirect: vi.fn((d: string): never => { throw new Error(`REDIRECT:${d}`); }),
}));
vi.mock('next/headers', () => ({ cookies: vi.fn(async () => mocks.cookieStore), headers: vi.fn(async () => new Headers()) }));
vi.mock('next/cache', () => ({ revalidatePath: mocks.revalidatePath }));
vi.mock('next/navigation', () => ({ redirect: mocks.redirect, notFound: vi.fn(), usePathname: () => '/enderecos' }));
vi.mock('@/lib/dal', () => ({ exigirPapel: mocks.exigirPapel }));
vi.mock('@/lib/cookie', () => ({
  lerCookie: mocks.ler, lerSessao: mocks.lerSessao, gravarSessao: mocks.gravarSessao, apagarSessao: mocks.apagarSessao,
}));
vi.mock('@/lib/auth', () => ({ renovarSessao: mocks.renovarSessao }));
vi.mock('@/lib/api', () => ({ requisitarApi: mocks.requisitar }));
vi.mock('@/components/CabecalhoVitrine', () => ({ CabecalhoVitrine: () => null }));

import { definirEnderecoPadrao } from '@/app/(cliente)/enderecos/actions';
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
    mocks.lerSessao.mockReturnValue({ accessToken: 'token-servidor', refreshToken: 'refresh-servidor-123456' });
  });
  it('exige autenticação via DAL, limita a 5 endereços e desabilita criação no limite', async () => {
    mocks.requisitar.mockResolvedValueOnce({ dados: { itens: [1, 2, 3, 4, 5, 6].map((n) => criar(n, n === 1)) }, status: 200, correlationId: 'cid' });
    render(await EnderecosPage());
    expect(mocks.exigirPapel).toHaveBeenCalledWith('CLIENTE', { retorno: '/enderecos' });
    expect(mocks.requisitar).toHaveBeenCalledWith(expect.objectContaining({ metodo: 'get', caminho: '/conta/enderecos', cache: 'no-store' }));
    expect(screen.getByRole('heading', { level: 1, name: 'Endereços de Entrega' })).toBeInTheDocument();
    const linkEnderecos = within(screen.getByRole('navigation', { name: 'Menu da conta' })).getByRole('link', { name: /Endereços.*5\/5/i });
    expect(linkEnderecos).toHaveAttribute('aria-current', 'page');
    expect(screen.getByRole('list', { name: 'Endereços de Entrega cadastrados' })).toBeInTheDocument();
    expect(screen.getAllByRole('listitem')).toHaveLength(5);
    expect(screen.getByText('5 de 5 endereços')).toBeInTheDocument();
    expect(screen.getByText('01310-101')).toBeInTheDocument();
    expect(screen.queryByText('Endereço 6')).not.toBeInTheDocument();
    expect(screen.getByText('Endereço padrão')).toBeInTheDocument();
    const btnNovo = screen.getByRole('button', { name: 'Novo endereço' });
    expect(btnNovo).toBeDisabled();
    expect(btnNovo).toHaveAttribute('aria-describedby', 'aviso-limite-enderecos');
    expect(screen.getByText('Você atingiu o limite de 5 Endereços de Entrega. Exclua um endereço para cadastrar outro.')).toHaveAttribute('id', 'aviso-limite-enderecos');
    mocks.exigirPapel.mockRejectedValueOnce(new Error('REDIRECT:/login?retorno=%2Fenderecos'));
    await expect(EnderecosPage()).rejects.toThrow('REDIRECT:/login?retorno=%2Fenderecos');
  });
  it('renderiza endereços pré-existentes da conta (Casa e Trabalho) com contagem 2 de 5 e menu 2/5', async () => {
    const casa = { ...criar(1, true), apelido: 'Casa' };
    const trabalho = { ...criar(2, false), apelido: 'Trabalho' };
    mocks.requisitar.mockResolvedValueOnce({ dados: { itens: [casa, trabalho] }, status: 200, correlationId: 'cid-2' });
    render(await EnderecosPage());
    expect(screen.getByText('2 de 5 endereços')).toBeInTheDocument();
    expect(within(screen.getByRole('navigation', { name: 'Menu da conta' })).getByRole('link', { name: /Endereços.*2\/5/i })).toBeInTheDocument();
    expect(screen.getAllByRole('listitem')).toHaveLength(2);
    expect(screen.getByRole('heading', { level: 2, name: 'Casa' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 2, name: 'Trabalho' })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Nenhum Endereço de Entrega cadastrado' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Novo endereço' })).toBeEnabled();
  });
  it('exibe estado vazio acessível com botão de criação habilitado', async () => {
    const user = userEvent.setup();
    render(<ListaEnderecos enderecosIniciais={[]} />);
    expect(screen.getByText('0 de 5 endereços')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Nenhum Endereço de Entrega cadastrado' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Novo endereço' })).toBeEnabled();
    await user.click(screen.getByRole('button', { name: 'Cadastrar primeiro endereço' }));
    expect(screen.getByRole('heading', { name: 'Novo endereço' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Fechar formulário' }));
    expect(screen.queryByRole('heading', { name: 'Novo endereço' })).not.toBeInTheDocument();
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

  it('renova sessão em 401 NAO_AUTENTICADO nas ações de endereço e redireciona só se renovação falhar', async () => {
    mocks.requisitar
      .mockRejectedValueOnce(new ApiError({ codigo: 'NAO_AUTENTICADO', status: 401, title: 'Expirada', detail: '', correlationId: 'cid' }))
      .mockResolvedValueOnce({ dados: criar(2, true), status: 200, correlationId: 'cid-2' });
    mocks.renovarSessao.mockResolvedValueOnce({ accessToken: 'jwt-novo', refreshToken: 'refresh-novo-123456' });

    const res = await definirEnderecoPadrao(criar(2).id);
    expect(res.ok).toBe(true);
    expect(mocks.gravarSessao).toHaveBeenCalledWith(mocks.cookieStore, { accessToken: 'jwt-novo', refreshToken: 'refresh-novo-123456' });
    expect(mocks.requisitar).toHaveBeenLastCalledWith(expect.objectContaining({ tokenAcesso: 'jwt-novo' }));

    mocks.requisitar.mockRejectedValueOnce(new ApiError({ codigo: 'NAO_AUTENTICADO', status: 401, title: 'Expirada', detail: '', correlationId: 'cid' }));
    mocks.renovarSessao.mockRejectedValueOnce(new ApiError({ codigo: 'TOKEN_RENOVACAO_INVALIDO', status: 401, title: 'Inválido', detail: '', correlationId: 'cid-r' }));
    await expect(definirEnderecoPadrao(criar(2).id)).rejects.toThrow('REDIRECT:/login?expirou=1&retorno=%2Fenderecos');
    expect(mocks.apagarSessao).toHaveBeenCalledWith(mocks.cookieStore);
  });
});
