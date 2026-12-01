import { describe, expect, it } from 'vitest';
import { ApiError } from '@/lib/api-error';
import { ERROS_API, resultadoDeErro } from '@/lib/erros-api';
import { retornoSeguro } from '@/lib/retorno';

function apiError(
  status: number,
  codigo: string,
  detail = 'DETALHE TÉCNICO NÃO DEVE APARECER',
  extras: Partial<ConstructorParameters<typeof ApiError>[0]> = {},
): ApiError {
  return new ApiError({
    status,
    codigo,
    title: 'Erro',
    detail,
    correlationId: 'correlation-id',
    ...extras,
  });
}

describe('resultadoDeErro', () => {
  it('mantém dicionário cobrindo o CodigoErro completo do contrato', () => {
    expect(Object.keys(ERROS_API)).toHaveLength(64);
  });

  it('usa mensagem genérica no login sem revelar detail', () => {
    expect(resultadoDeErro(apiError(401, 'CREDENCIAIS_INVALIDAS'), { contexto: 'login' })).toEqual(
      {
        ok: false,
        erro: 'E-mail ou senha incorretos.',
      },
    );
  });

  it('usa detail de SENHA_VAZADA e seleciona o campo conforme contexto', () => {
    const erro = apiError(422, 'SENHA_VAZADA', 'A senha deve ter ao menos 12 caracteres.');
    expect(resultadoDeErro(erro)).toEqual({
      ok: false,
      errors: { senha: ['A senha deve ter ao menos 12 caracteres.'] },
    });
    expect(resultadoDeErro(erro, { contexto: 'novaSenha' })).toEqual({
      ok: false,
      errors: { novaSenha: ['A senha deve ter ao menos 12 caracteres.'] },
    });
  });

  it('converte erros de validação para mensagens nos campos', () => {
    expect(
      resultadoDeErro(
        apiError(400, 'VALIDACAO_ENTRADA', 'Erro interno', {
          erros: [
            { campo: 'email', mensagem: 'Informe um e-mail válido.' },
            { campo: 'email', mensagem: 'O e-mail é obrigatório.' },
          ],
        }),
      ),
    ).toEqual({
      ok: false,
      errors: { email: ['Informe um e-mail válido.', 'O e-mail é obrigatório.'] },
    });
  });

  it('mostra Retry-After em segundos e só orienta aguardar', () => {
    expect(
      resultadoDeErro(
        apiError(429, 'LIMITE_REQUISICOES_EXCEDIDO', '', {
          retryAfterSegundos: 12,
        }),
      ),
    ).toEqual({
      ok: false,
      erro: 'Muitas solicitações. Aguarde antes de tentar novamente. Aguarde 12 segundos.',
      acao: { tipo: 'aguardar', segundos: 12 },
    });
  });

  it('oculta erro desconhecido, rede, 5xx e detail técnico', () => {
    for (const erro of [
      new Error('TypeError: fetch failed'),
      apiError(502, 'ERRO_INTERNO'),
      apiError(409, 'CODIGO_FUTURO'),
    ]) {
      expect(resultadoDeErro(erro)).toEqual({
        ok: false,
        erro: 'Não foi possível concluir a operação. Tente novamente.',
      });
    }
    expect(resultadoDeErro(apiError(422, 'SENHA_VAZADA', 'TypeError: fetch failed'))).toEqual({
      ok: false,
      errors: { senha: ['Não foi possível usar esta senha.'] },
    });
  });
});

describe('retornoSeguro', () => {
  it.each([
    ['//evil.example', '/'],
    ['https://evil.example/path', '/'],
    ['/\\\\evil.example', '/'],
    ['/%2f%2fevil.example', '/'],
    ['/%252f%252fevil.example', '/'],
    ['/segmento/%2e%2e/outro', '/'],
    ['/segmento%3f//evil.example', '/'],
    ['/rota\nmaliciosa', '/'],
    ['/rota?x=%0d%0aheader', '/'],
    ['/rota/%ZZ', '/'],
  ])('recusa %s', (entrada, esperado) => {
    expect(retornoSeguro(entrada)).toBe(esperado);
  });

  it('mantém caminho e query internos válidos', () => {
    expect(retornoSeguro('/busca?busca=100%25')).toBe('/busca?busca=100%25');
    expect(retornoSeguro('/conta/pedidos?page=2&filtro=abertos%20recentes')).toBe(
      '/conta/pedidos?page=2&filtro=abertos%20recentes',
    );
  });

  it('usa fallback somente quando ele próprio é um caminho interno seguro', () => {
    expect(retornoSeguro('//fora.invalid', '/login?expirou=1')).toBe('/login?expirou=1');
    expect(retornoSeguro('//fora.invalid', 'https://fora.invalid')).toBe('/');
  });
});
