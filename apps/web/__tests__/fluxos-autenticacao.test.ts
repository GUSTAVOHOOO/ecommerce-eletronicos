import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '@/lib/api-error';
import { destinoAutenticado, destinoPadraoPorPapel } from '@/lib/schemas/auth';
const mocks = vi.hoisted(() => ({
  autenticar: vi.fn(),
  gravar: vi.fn(),
  verificar: vi.fn(),
  requisitar: vi.fn(),
  ler: vi.fn(),
  flattenError: vi.fn(),
  redirect: vi.fn((destino: string): never => {
    throw new Error(`REDIRECT:${destino}`);
  }),
}));
vi.mock('zod', async (importOriginal) => {
  const atual = await importOriginal<typeof import('zod')>();
  return {
    ...atual,
    z: {
      ...atual.z,
      flattenError: (...args: Parameters<typeof atual.z.flattenError>) => {
        mocks.flattenError(...args);
        return atual.z.flattenError(...args);
      },
    },
  };
});
vi.mock('next/headers', () => ({
  cookies: vi.fn(async () => ({})),
  headers: vi.fn(async () => new Headers()),
}));
vi.mock('next/navigation', () => ({ redirect: mocks.redirect }));
vi.mock('@/lib/auth', () => ({ autenticarUsuario: mocks.autenticar }));
vi.mock('@/lib/cookie', () => ({ gravarSessao: mocks.gravar, lerCookie: mocks.ler }));
vi.mock('@/lib/dal', () => ({ verificarSessao: mocks.verificar }));
vi.mock('@/lib/api', () => ({ requisitarApi: mocks.requisitar }));
vi.mock('@/lib/carrinho', () => ({ unirCarrinhoVisitante: vi.fn(async () => ({ unido: false, mudou: false, avisos: [] })) }));
import { entrar } from '@/app/(auth)/login/actions';
import { trocarSenha } from '@/app/(auth)/trocar-senha-obrigatoria/actions';
const dados = { email: 'ana@example.com', senha: 'senha-secreta' };
const troca = { novaSenha: 'senha-segura-123', confirmacao: 'senha-segura-123' };
function problema(codigo: string, status: number, detail = '', retryAfterSegundos?: number) {
  return new ApiError({
    codigo,
    status,
    detail,
    title: '',
    correlationId: 'id',
    retryAfterSegundos,
  });
}
beforeEach(() => {
  vi.clearAllMocks();
  mocks.ler.mockReturnValue('token-servidor');
});
describe('autenticação', () => {
  it('valida entrada no servidor com z.flattenError e não devolve a senha', async () => {
    const resultado = await entrar({ email: 'inválido', senha: 'segredo' });
    expect(mocks.flattenError).toHaveBeenCalledTimes(1);
    expect(resultado.errors?.email).toBeDefined();
    expect(JSON.stringify(resultado)).not.toContain('segredo');
    expect(mocks.autenticar).not.toHaveBeenCalled();
  });
  it('grava sessão e força troca para qualquer papel interno', async () => {
    for (const papel of ['ADMINISTRADOR', 'OPERADOR_LOGISTICO']) {
      const sessao = {
        usuario: { papel, trocaSenhaObrigatoria: true },
        accessToken: 'token',
        refreshToken: 'refresh',
      };
      mocks.autenticar.mockResolvedValueOnce(sessao);
      await expect(entrar(dados, '/conta')).rejects.toThrow(
        'REDIRECT:/trocar-senha-obrigatoria?retorno=%2Fconta',
      );
      expect(mocks.gravar).toHaveBeenCalledWith(expect.anything(), sessao);
    }
  });
  it('mostra credenciais genéricas e tempo de espera sem detalhes técnicos', async () => {
    mocks.autenticar.mockRejectedValueOnce(
      problema('CREDENCIAIS_INVALIDAS', 401, 'detalhe secreto'),
    );
    expect(await entrar(dados)).toEqual({ erro: 'E-mail ou senha incorretos.' });
    mocks.autenticar.mockRejectedValueOnce(problema('LIMITE_REQUISICOES_EXCEDIDO', 429, '', 42));
    expect((await entrar(dados)).erro).toContain('42 segundos');
  });
  it('só aceita retornos internos sem ciclos e aplica destino padrão e isolamento por papel', () => {
    expect(destinoPadraoPorPapel('CLIENTE')).toBe('/conta');
    expect(destinoPadraoPorPapel('ADMINISTRADOR')).toBe('/admin');
    expect(destinoPadraoPorPapel('OPERADOR_LOGISTICO')).toBe('/operacao/pedidos');

    expect(destinoAutenticado(undefined, 'CLIENTE')).toBe('/conta');
    expect(destinoAutenticado(undefined, 'ADMINISTRADOR')).toBe('/admin');
    expect(destinoAutenticado(undefined, 'OPERADOR_LOGISTICO')).toBe('/operacao/pedidos');

    expect(destinoAutenticado('//evil.test')).toBe('/conta');
    expect(destinoAutenticado('//evil.test', 'ADMINISTRADOR')).toBe('/admin');
    expect(destinoAutenticado('/%256cogin?x=1', 'OPERADOR_LOGISTICO')).toBe('/operacao/pedidos');
    expect(destinoAutenticado('/trocar-senha-obrigatoria', 'ADMINISTRADOR')).toBe('/admin');
    expect(destinoAutenticado('/conta?aba=perfil')).toBe('/conta?aba=perfil');
    expect(destinoAutenticado('/admin/produtos?ativo=true', 'ADMINISTRADOR')).toBe('/admin/produtos?ativo=true');
    expect(destinoAutenticado('/operacao/pedidos/1', 'OPERADOR_LOGISTICO')).toBe('/operacao/pedidos/1');
    expect(destinoAutenticado('/conta', 'ADMINISTRADOR')).toBe('/conta');

    expect(destinoAutenticado('/pedidos', 'ADMINISTRADOR')).toBe('/admin');
    expect(destinoAutenticado('/pedidos/123', 'ADMINISTRADOR')).toBe('/admin');
    expect(destinoAutenticado('/carrinho', 'ADMINISTRADOR')).toBe('/admin');
    expect(destinoAutenticado('/operacao/pedidos', 'ADMINISTRADOR')).toBe('/admin');
    expect(destinoAutenticado('/admin/produtos', 'OPERADOR_LOGISTICO')).toBe('/operacao/pedidos');
    expect(destinoAutenticado('/lista-desejos', 'OPERADOR_LOGISTICO')).toBe('/operacao/pedidos');
    expect(destinoAutenticado('/admin', 'CLIENTE')).toBe('/admin');
  });
  it('redireciona cada papel para o seu destino padrão no login e na troca obrigatória', async () => {
    for (const [papel, esperado] of [
      ['ADMINISTRADOR', '/admin'],
      ['OPERADOR_LOGISTICO', '/operacao/pedidos'],
      ['CLIENTE', '/conta'],
    ] as const) {
      mocks.autenticar.mockResolvedValueOnce({
        usuario: { papel, trocaSenhaObrigatoria: false },
        accessToken: 'token',
        refreshToken: 'refresh',
      });
      await expect(entrar(dados)).rejects.toThrow(`REDIRECT:${esperado}`);
    }
    mocks.autenticar.mockResolvedValueOnce({
      usuario: { papel: 'ADMINISTRADOR', trocaSenhaObrigatoria: false },
      accessToken: 'token',
      refreshToken: 'refresh',
    });
    await expect(entrar(dados, '/pedidos')).rejects.toThrow('REDIRECT:/admin');

    mocks.verificar.mockResolvedValueOnce({ papel: 'OPERADOR_LOGISTICO', trocaSenhaObrigatoria: true });
    mocks.requisitar.mockResolvedValueOnce({});
    await expect(trocarSenha(troca)).rejects.toThrow('REDIRECT:/operacao/pedidos');
  });
  it('exige sessão interna e troca pendente antes do PUT', async () => {
    mocks.verificar.mockResolvedValueOnce({ papel: 'CLIENTE', trocaSenhaObrigatoria: true });
    await expect(trocarSenha(troca)).rejects.toThrow('REDIRECT:/acesso-negado');
    mocks.verificar.mockResolvedValueOnce({
      papel: 'ADMINISTRADOR',
      trocaSenhaObrigatoria: false,
    });
    await expect(trocarSenha(troca)).rejects.toThrow('REDIRECT:/admin');
    expect(mocks.requisitar).not.toHaveBeenCalled();
  });
  it('valida confirma??o com z.flattenError e envia apenas novaSenha com token do servidor', async () => {
    mocks.verificar.mockResolvedValue({ papel: 'ADMINISTRADOR', trocaSenhaObrigatoria: true });
    expect(
      (await trocarSenha({ ...troca, confirmacao: 'diferente' })).errors?.confirmacao,
    ).toBeDefined();
    expect(mocks.flattenError).toHaveBeenCalledTimes(1);
    expect(mocks.requisitar).not.toHaveBeenCalled();
    mocks.requisitar.mockResolvedValue({});
    await expect(trocarSenha(troca, '/conta')).rejects.toThrow('REDIRECT:/conta');
    expect(mocks.requisitar).toHaveBeenCalledWith(
      expect.objectContaining({
        caminho: '/conta/senha',
        metodo: 'put',
        corpo: { novaSenha: troca.novaSenha },
        tokenAcesso: 'token-servidor',
        cache: 'no-store',
      }),
    );
  });
  it('mostra detalhe de senha vazada sem retornar a senha', async () => {
    mocks.verificar.mockResolvedValue({ papel: 'ADMINISTRADOR', trocaSenhaObrigatoria: true });
    mocks.requisitar.mockRejectedValue(
      problema('SENHA_VAZADA', 422, 'Esta senha apareceu em vazamentos.'),
    );
    const resultado = await trocarSenha(troca);
    expect(resultado.errors?.novaSenha).toEqual(['Esta senha apareceu em vazamentos.']);
    expect(JSON.stringify(resultado)).not.toContain(troca.novaSenha);
  });
});
