import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '@/lib/api-error';
import { cadastroSchema } from '@/lib/schemas/cadastro-recuperacao';
const mocks = vi.hoisted(() => ({
  api: vi.fn(),
  gravar: vi.fn(),
  ler: vi.fn(),
  redirect: vi.fn((destino: string): never => {
    throw new Error(`REDIRECT:${destino}`);
  }),
}));
vi.mock('next/headers', () => ({
  cookies: vi.fn(async () => ({})),
  headers: vi.fn(async () => new Headers()),
}));
vi.mock('next/navigation', () => ({ redirect: mocks.redirect }));
vi.mock('@/lib/api', () => ({ requisitarApi: mocks.api }));
vi.mock('@/lib/cookie', () => ({ gravarSessao: mocks.gravar, lerCookie: mocks.ler }));
import { cadastrar } from '@/app/(auth)/cadastro/actions';
import { confirmarEmail, reenviarEmail } from '@/app/(auth)/verificar-email/actions';
import { solicitarRecuperacao, redefinirSenha } from '@/app/(auth)/recuperar-senha/actions';
const dados = {
  nome: 'Ana Silva',
  cpf: '529.982.247-25',
  email: 'ana@example.com',
  telefone: '(11) 99999-9999',
  senha: 'senha123',
  confirmacao: 'senha123',
  consentimentoMarketing: false,
};
const problema = (codigo: string, status: number, detail = '', retryAfterSegundos?: number) =>
  new ApiError({ codigo, status, detail, title: '', correlationId: 'id', retryAfterSegundos });
beforeEach(() => {
  vi.clearAllMocks();
  mocks.ler.mockReturnValue('acesso');
});
describe('cadastro e recuperação', () => {
  it('valida CPF e normaliza senha e telefone', () => {
    expect(cadastroSchema.safeParse({ ...dados, cpf: '11111111111' }).success).toBe(false);
    const r = cadastroSchema.parse({ ...dados, senha: '1234567e\u0301', confirmacao: '1234567é' });
    expect(r.senha).toBe('1234567é');
    expect(r.telefone).toBe('11999999999');
  });
  it('grava sessão e não devolve tokens', async () => {
    const sessao = {
      usuario: {
        id: 'd416fa46-3d36-4a15-a314-1af564e87889',
        papel: 'CLIENTE',
        nome: 'Ana',
        email: 'ana@example.com',
        cpf: null,
        telefone: null,
        emailVerificado: false,
        consentimentoMarketing: false,
        trocaSenhaObrigatoria: false,
        criadoEm: '2026-01-01T00:00:00Z',
      },
      accessToken: 'access',
      refreshToken: 'refresh',
      accessTokenExpiraEm: '2026-01-01T00:00:00Z',
      refreshTokenExpiraEm: '2026-01-01T00:00:00Z',
    };
    mocks.api.mockResolvedValue({ dados: sessao });
    await expect(cadastrar(dados)).rejects.toThrow('REDIRECT:/verificar-email?pendente=1');
    expect(mocks.gravar).toHaveBeenCalled();
    expect(mocks.api.mock.calls[0]![0].corpo).not.toHaveProperty('confirmacao');
  });
  it('uniformiza conflitos de cadastro', async () => {
    for (const codigo of ['CADASTRO_NAO_CONCLUIDO', 'EMAIL_JA_CADASTRADO']) {
      mocks.api.mockRejectedValueOnce(problema(codigo, 422));
      expect(await cadastrar(dados)).toEqual({
        erro: 'Não foi possível concluir o cadastro com os dados informados.',
      });
    }
  });
  it('valida token antes de chamar API e respeita Retry-After', async () => {
    expect((await confirmarEmail('curto')).erro).toBeDefined();
    expect(mocks.api).not.toHaveBeenCalled();
    mocks.api.mockRejectedValueOnce(problema('LIMITE_REQUISICOES_EXCEDIDO', 429, '', 34));
    expect(await reenviarEmail()).toEqual({
      erro: 'Aguarde antes de solicitar outro link.',
      segundos: 34,
    });
  });
  it('envia recuperação e apresenta detalhe seguro de senha vazada', async () => {
    mocks.api.mockResolvedValueOnce({});
    expect(await solicitarRecuperacao({ email: dados.email })).toEqual({ ok: true });
    mocks.api.mockRejectedValueOnce(
      problema('SENHA_VAZADA', 422, 'Esta senha apareceu em vazamentos.'),
    );
    const r = await redefinirSenha({
      token: 'a'.repeat(32),
      novaSenha: 'senha123',
      confirmacao: 'senha123',
    });
    expect(r.errors?.novaSenha).toEqual(['Esta senha apareceu em vazamentos.']);
    expect(JSON.stringify(r)).not.toContain('senha123');
  });
});
