import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '@/lib/api-error';

const mocks = vi.hoisted(() => ({
  exigirPapel: vi.fn(), requisitar: vi.fn(), lerSessao: vi.fn(), gravarSessao: vi.fn(), apagarSessao: vi.fn(),
  renovarSessao: vi.fn(), revalidatePath: vi.fn(), cookieStore: {},
  redirect: vi.fn((d: string): never => { throw new Error(`REDIRECT:${d}`); }),
}));
vi.mock('next/headers', () => ({ cookies: async () => mocks.cookieStore, headers: async () => new Headers() }));
vi.mock('next/cache', () => ({ revalidatePath: mocks.revalidatePath }));
vi.mock('next/navigation', () => ({ redirect: mocks.redirect, notFound: vi.fn() }));
vi.mock('@/lib/dal', () => ({ exigirPapel: mocks.exigirPapel }));
vi.mock('@/lib/cookie', () => ({
  lerSessao: mocks.lerSessao, gravarSessao: mocks.gravarSessao, apagarSessao: mocks.apagarSessao,
}));
vi.mock('@/lib/auth', () => ({ renovarSessao: mocks.renovarSessao }));
vi.mock('@/lib/api', () => ({ requisitarApi: mocks.requisitar }));

import { ListaEnderecos, type EnderecoEntrega } from '@/app/(cliente)/enderecos/lista-enderecos';

const base: EnderecoEntrega = { id: '00000000-0000-4000-8000-000000000001', apelido: 'Casa', destinatario: 'Ana Silva', cep: '01310100', logradouro: 'Av. Paulista', numero: '1000', complemento: null, bairro: 'Bela Vista', cidade: 'São Paulo', uf: 'SP', padrao: true };

async function clicar(u: ReturnType<typeof userEvent.setup>, name: string) {
  const botao = await screen.findByRole('button', { name });
  await waitFor(() => expect(botao).toBeEnabled());
  await u.click(botao);
}

async function preencher(u: ReturnType<typeof userEvent.setup>, campos: Record<string, string>) {
  for (const [rotulo, valor] of Object.entries(campos)) {
    const campo = await screen.findByLabelText(rotulo);
    await waitFor(() => expect(campo).toBeEnabled());
    await u.type(campo, valor);
  }
}

describe('formulário de endereço em /enderecos (ViaCEP e fallback 503)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.requisitar.mockReset();
    mocks.lerSessao.mockReturnValue({ accessToken: 'token-servidor', refreshToken: 'refresh-servidor-123456' });
    mocks.exigirPapel.mockResolvedValue({ id: 'u1', papel: 'CLIENTE', nome: 'Ana', email: 'ana@example.com' });
  });
  it('preenche endereço via ViaCEP e persiste novo cadastro', async () => {
    mocks.requisitar
      .mockResolvedValueOnce({ dados: { cep: '01310100', logradouro: 'Av. Paulista', bairro: 'Bela Vista', cidade: 'São Paulo', uf: 'SP', regiaoFreteDigito: '0' }, status: 200, correlationId: 'cid' })
      .mockResolvedValueOnce({ dados: base, status: 201, correlationId: 'cid' });
    const user = userEvent.setup();
    render(<ListaEnderecos enderecosIniciais={[]} />);
    await clicar(user, 'Novo endereço');
    expect(screen.getByLabelText('CEP')).toHaveAttribute('aria-describedby', 'end-cep-ajuda');
    expect(screen.queryByRole('button', { name: /Simular/i })).not.toBeInTheDocument();
    expect(await screen.findByLabelText('Logradouro')).toBeDisabled();
    await preencher(user, { CEP: '01310-100' });
    await clicar(user, 'Buscar CEP');
    expect(await screen.findByText('Endereço preenchido a partir do CEP.')).toHaveAttribute('role', 'status');
    await waitFor(() => {
      expect(screen.getByLabelText('Logradouro')).toHaveValue('Av. Paulista');
      expect(screen.getByLabelText('Logradouro')).toBeEnabled();
    });
    for (const [r, v] of [['Bairro', 'Bela Vista'], ['Cidade', 'São Paulo'], ['UF', 'SP']] as const) expect(screen.getByLabelText(r)).toHaveValue(v);
    expect(mocks.requisitar).toHaveBeenCalledWith(expect.objectContaining({ metodo: 'get', caminho: '/cep/{cep}', parametrosCaminho: { cep: '01310100' }, next: { revalidate: 86400 } }));
    expect(mocks.requisitar.mock.calls[0]?.[0]).not.toHaveProperty('cache');
    await preencher(user, { Apelido: 'Casa', Destinatário: 'Ana Silva', Número: '1000' });
    await clicar(user, 'Salvar endereço');
    expect(await screen.findByText('Endereço cadastrado com sucesso.')).toHaveAttribute('role', 'status');
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Salvar endereço' })).not.toBeInTheDocument());
    expect(mocks.requisitar).toHaveBeenLastCalledWith(expect.objectContaining({ metodo: 'post', caminho: '/conta/enderecos' }));
    expect(mocks.revalidatePath).toHaveBeenCalledWith('/enderecos');
  });
  it('destrava campos em 503 SERVICO_CEP_INDISPONIVEL e permite preenchimento manual', async () => {
    const spyErro = vi.spyOn(console, 'error').mockImplementation(() => {});
    mocks.requisitar
      .mockRejectedValueOnce(new ApiError({ codigo: 'SERVICO_CEP_INDISPONIVEL', status: 503, title: 'Indisponível', detail: 'ViaCEP timeout 3000ms', correlationId: 'cid-cep' }))
      .mockResolvedValueOnce({ dados: { ...base, logradouro: 'Rua Manual', bairro: 'Centro', cidade: 'Curitiba', uf: 'PR', cep: '80010000' }, status: 201, correlationId: 'cid' });
    const user = userEvent.setup();
    render(<ListaEnderecos enderecosIniciais={[]} />);
    await clicar(user, 'Novo endereço');
    await preencher(user, { CEP: '80010000' });
    await clicar(user, 'Buscar CEP');
    const alerta = await screen.findByRole('alert');
    expect(alerta).toHaveTextContent('Não foi possível consultar o CEP agora. Preencha o endereço manualmente.');
    expect(alerta.textContent).not.toContain('ViaCEP timeout');
    expect(spyErro).toHaveBeenCalledWith('[bff]', { acao: 'consultarCep', status: 503, codigo: 'SERVICO_CEP_INDISPONIVEL', correlationId: 'cid-cep' });
    spyErro.mockRestore();
    await waitFor(() => {
      for (const rotulo of ['Logradouro', 'Bairro', 'Cidade', 'UF'] as const) expect(screen.getByLabelText(rotulo)).toBeEnabled();
    });
    await preencher(user, { Apelido: 'Casa', Destinatário: 'Ana Silva', Logradouro: 'Rua Manual', Número: '1000', Bairro: 'Centro', Cidade: 'Curitiba' });
    await user.selectOptions(await screen.findByLabelText('UF'), 'PR');
    await clicar(user, 'Salvar endereço');
    expect(await screen.findByText('Endereço cadastrado com sucesso.')).toHaveAttribute('role', 'status');
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Salvar endereço' })).not.toBeInTheDocument());
  });
  it('valida campos obrigatórios via Zod antes de persistir e edita endereço existente', async () => {
    const user = userEvent.setup();
    render(<ListaEnderecos enderecosIniciais={[base]} />);
    await clicar(user, 'Novo endereço');
    await clicar(user, 'Salvar endereço');
    expect(await screen.findByText('Informe um apelido para o endereço.')).toHaveAttribute('role', 'alert');
    expect(await screen.findByText('Informe um CEP válido com 8 dígitos.')).toHaveAttribute('role', 'alert');
    expect(mocks.requisitar).not.toHaveBeenCalled();
    mocks.requisitar.mockResolvedValueOnce({ dados: { ...base, apelido: 'Escritório' }, status: 200, correlationId: 'cid' });
    await clicar(user, 'Editar');
    const campoApelido = await screen.findByLabelText('Apelido');
    await waitFor(() => expect(campoApelido).toHaveValue('Casa'));
    await user.clear(campoApelido);
    await preencher(user, { Apelido: 'Escritório' });
    await clicar(user, 'Salvar endereço');
    expect(await screen.findByText('Endereço atualizado com sucesso.')).toHaveAttribute('role', 'status');
    expect(mocks.requisitar).toHaveBeenCalledWith(expect.objectContaining({ metodo: 'patch', caminho: '/conta/enderecos/{enderecoId}', parametrosCaminho: { enderecoId: base.id } }));
  });
});
