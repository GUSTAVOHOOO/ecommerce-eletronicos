import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '@/lib/api-error';

const mocks = vi.hoisted(() => ({
  cookieStore: { tag: 'store' },
  headers: new Headers({ 'x-correlation-id': 'cid-req' }),
  lerSessao: vi.fn(),
  gravarSessao: vi.fn(),
  apagarSessao: vi.fn(),
  renovarSessao: vi.fn(),
  redirect: vi.fn((destino: string): never => {
    throw new Error(`REDIRECT:${destino}`);
  }),
}));

vi.mock('next/headers', () => ({
  cookies: vi.fn(async () => mocks.cookieStore),
  headers: vi.fn(async () => mocks.headers),
}));
vi.mock('next/navigation', () => ({ redirect: mocks.redirect }));
vi.mock('@/lib/cookie', () => ({
  lerSessao: mocks.lerSessao,
  gravarSessao: mocks.gravarSessao,
  apagarSessao: mocks.apagarSessao,
}));
vi.mock('@/lib/auth', () => ({ renovarSessao: mocks.renovarSessao }));

import { executarAcaoComSessao, registrarErroInesperado } from '@/lib/sessao-action';

const erroApi = (
  status: number,
  codigo: string,
  detail = 'detalhe interno',
  erros: { campo: string; mensagem: string }[] = [],
) => new ApiError({ status, codigo, title: codigo, detail, correlationId: 'cid-123', erros });

describe('lib/sessao-action (renovação reativa e log seguro)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.lerSessao.mockReturnValue({ accessToken: 'jwt-antigo', refreshToken: 'refresh-antigo-123456' });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('renova UMA vez em 401 NAO_AUTENTICADO, atualiza cookies e repete a operação original', async () => {
    mocks.renovarSessao.mockResolvedValueOnce({
      accessToken: 'jwt-novo',
      refreshToken: 'refresh-novo-123456',
    });
    const operacao = vi
      .fn()
      .mockRejectedValueOnce(erroApi(401, 'NAO_AUTENTICADO'))
      .mockResolvedValueOnce({ ok: 'repetido' });

    const res = await executarAcaoComSessao({ acao: 'salvar', retorno: '/conta' }, operacao);

    expect(res).toEqual({ ok: true, dados: { ok: 'repetido' } });
    expect(mocks.renovarSessao).toHaveBeenCalledTimes(1);
    expect(mocks.renovarSessao).toHaveBeenCalledWith('refresh-antigo-123456', mocks.headers);
    expect(mocks.gravarSessao).toHaveBeenCalledWith(mocks.cookieStore, {
      accessToken: 'jwt-novo',
      refreshToken: 'refresh-novo-123456',
    });
    expect(operacao).toHaveBeenCalledTimes(2);
    expect(operacao.mock.calls[0]?.[0]).toMatchObject({ tokenAcesso: 'jwt-antigo' });
    expect(operacao.mock.calls[1]?.[0]).toMatchObject({ tokenAcesso: 'jwt-novo' });
    expect(mocks.apagarSessao).not.toHaveBeenCalled();
    expect(mocks.redirect).not.toHaveBeenCalled();
  });

  it('limpa cookies e redireciona para /login?expirou=1 se a renovação falhar com 401', async () => {
    mocks.renovarSessao.mockRejectedValueOnce(erroApi(401, 'TOKEN_RENOVACAO_INVALIDO'));
    const operacao = vi.fn().mockRejectedValueOnce(erroApi(401, 'NAO_AUTENTICADO'));

    await expect(
      executarAcaoComSessao({ acao: 'salvar', retorno: '/conta' }, operacao),
    ).rejects.toThrow('REDIRECT:/login?expirou=1&retorno=%2Fconta');

    expect(mocks.renovarSessao).toHaveBeenCalledTimes(1);
    expect(operacao).toHaveBeenCalledTimes(1);
    expect(mocks.apagarSessao).toHaveBeenCalledWith(mocks.cookieStore);
  });

  it('não entra em loop se a repetição após renovar também retornar 401', async () => {
    mocks.renovarSessao.mockResolvedValueOnce({
      accessToken: 'jwt-novo',
      refreshToken: 'refresh-novo-123456',
    });
    const operacao = vi.fn().mockRejectedValue(erroApi(401, 'NAO_AUTENTICADO'));

    await expect(
      executarAcaoComSessao({ acao: 'salvar', retorno: '//evil.example' }, operacao),
    ).rejects.toThrow('REDIRECT:/login?expirou=1&retorno=%2F');

    expect(mocks.renovarSessao).toHaveBeenCalledTimes(1);
    expect(operacao).toHaveBeenCalledTimes(2);
    expect(mocks.apagarSessao).toHaveBeenCalledWith(mocks.cookieStore);
  });

  it('renova quando falta cookie de acesso mas há refreshToken; sem ambos redireciona', async () => {
    mocks.lerSessao.mockReturnValueOnce({ refreshToken: 'refresh-ativo-123456' });
    mocks.renovarSessao.mockResolvedValueOnce({
      accessToken: 'jwt-renovado',
      refreshToken: 'refresh-rotacionado-123456',
    });
    const operacao = vi.fn().mockResolvedValueOnce('feito');

    expect(await executarAcaoComSessao({ acao: 'salvar', retorno: '/enderecos' }, operacao)).toEqual({
      ok: true,
      dados: 'feito',
    });
    expect(mocks.gravarSessao).toHaveBeenCalledTimes(1);

    mocks.lerSessao.mockReturnValueOnce({});
    await expect(
      executarAcaoComSessao({ acao: 'salvar', retorno: '/enderecos' }, operacao),
    ).rejects.toThrow('REDIRECT:/login?expirou=1&retorno=%2Fenderecos');
    expect(mocks.apagarSessao).toHaveBeenCalledWith(mocks.cookieStore);
  });

  it('preserva sessão em 401 CREDENCIAIS_INVALIDAS e em falha transitória da renovação', async () => {
    const spyErro = vi.spyOn(console, 'error').mockImplementation(() => {});
    const credenciais = erroApi(401, 'CREDENCIAIS_INVALIDAS');
    const operacaoCred = vi.fn().mockRejectedValueOnce(credenciais);

    expect(await executarAcaoComSessao({ acao: 'alterarSenha', retorno: '/conta' }, operacaoCred)).toEqual({
      ok: false,
      erro: credenciais,
    });
    expect(mocks.renovarSessao).not.toHaveBeenCalled();
    expect(mocks.apagarSessao).not.toHaveBeenCalled();
    expect(spyErro).not.toHaveBeenCalled();

    const falha500 = erroApi(500, 'ERRO_INTERNO', 'Bearer segredo-jwt');
    mocks.renovarSessao.mockRejectedValueOnce(falha500);
    const operacao401 = vi.fn().mockRejectedValueOnce(erroApi(401, 'NAO_AUTENTICADO'));

    expect(await executarAcaoComSessao({ acao: 'atualizarPerfil', retorno: '/conta' }, operacao401)).toEqual({
      ok: false,
      erro: falha500,
    });
    expect(mocks.apagarSessao).not.toHaveBeenCalled();
    expect(spyErro).toHaveBeenCalledWith('[bff]', {
      acao: 'atualizarPerfil',
      status: 500,
      codigo: 'ERRO_INTERNO',
      correlationId: 'cid-123',
    });
  });

  it('roteia 403 conforme o código e expira imediatamente em 401 SESSAO_REVOGADA', async () => {
    await expect(
      executarAcaoComSessao({ acao: 'a', retorno: '/conta' }, async () => {
        throw erroApi(401, 'SESSAO_REVOGADA');
      }),
    ).rejects.toThrow('REDIRECT:/login?expirou=1&retorno=%2Fconta');
    expect(mocks.renovarSessao).not.toHaveBeenCalled();
    expect(mocks.apagarSessao).toHaveBeenCalledWith(mocks.cookieStore);

    await expect(
      executarAcaoComSessao({ acao: 'a' }, async () => {
        throw erroApi(403, 'TROCA_SENHA_OBRIGATORIA');
      }),
    ).rejects.toThrow('REDIRECT:/trocar-senha-obrigatoria');

    await expect(
      executarAcaoComSessao({ acao: 'a' }, async () => {
        throw erroApi(403, 'EMAIL_NAO_VERIFICADO');
      }),
    ).rejects.toThrow('REDIRECT:/verificar-email?pendente=1');

    await expect(
      executarAcaoComSessao({ acao: 'a' }, async () => {
        throw erroApi(403, 'ACESSO_NEGADO');
      }),
    ).rejects.toThrow('REDIRECT:/acesso-negado');
  });

  it('registrarErroInesperado loga 5xx, 400 sem campos e erros de rede sem vazar segredos', () => {
    const spyErro = vi.spyOn(console, 'error').mockImplementation(() => {});

    registrarErroInesperado('acao', erroApi(422, 'SENHA_VAZADA', 'senha-secreta'));
    registrarErroInesperado(
      'acao',
      erroApi(400, 'VALIDACAO_ENTRADA', 'campo', [{ campo: 'nome', mensagem: 'Inválido' }]),
    );
    expect(spyErro).not.toHaveBeenCalled();

    registrarErroInesperado('acao', erroApi(400, 'IDEMPOTENCY_KEY_AUSENTE', 'Bearer token-secreto'));
    registrarErroInesperado('acao', new TypeError('fetch failed with Bearer secret-token'));

    expect(spyErro).toHaveBeenNthCalledWith(1, '[bff]', {
      acao: 'acao',
      status: 400,
      codigo: 'IDEMPOTENCY_KEY_AUSENTE',
      correlationId: 'cid-123',
    });
    expect(spyErro).toHaveBeenNthCalledWith(2, '[bff]', {
      acao: 'acao',
      erro: 'TypeError',
    });
    const serializado = JSON.stringify(spyErro.mock.calls);
    expect(serializado).not.toContain('token-secreto');
    expect(serializado).not.toContain('secret-token');
  });
});
