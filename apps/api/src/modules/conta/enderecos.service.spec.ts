import { describe, expect, it, jest } from '@jest/globals';
import type { DataSource } from 'typeorm';
import type { SessaoAutenticada } from '../../common/auth/acesso.js';
import { ProblemaException } from '../../common/errors/problema.exception.js';
import { EnderecosController } from './enderecos.controller.js';
import { EnderecosService } from './enderecos.service.js';

const CLIENTE = '0194a1b2-c3d4-7e8f-9012-3456789abcde';
const ENDERECO_ID = '0194a1b2-c3d4-7e8f-9012-3456789abc11';
const SESSAO: SessaoAutenticada = {
  usuarioId: CLIENTE,
  sessaoId: '0194a1b2-c3d4-7e8f-9012-3456789abc01',
  papel: 'CLIENTE',
  trocaSenhaObrigatoria: false,
};

const ENDERECO_ENTRADA = {
  apelido: 'Casa',
  destinatario: 'Ana Silva',
  cep: '01310100',
  logradouro: 'Av Paulista',
  numero: '100',
  bairro: 'Bela Vista',
  cidade: 'São Paulo',
  uf: 'SP' as const,
};

type Rota = [RegExp, unknown];
const normal = (sql: string) => sql.replace(/\s+/g, ' ').trim();

function criar(...rotas: Rota[]) {
  const padrao: Rota[] = [
    [/FROM usuarios WHERE id = \$1 FOR UPDATE/, [{ id: CLIENTE, ativo: true, papel: 'CLIENTE' }]],
    [/FROM tokens_renovacao/, [{ '?column?': 1 }]],
  ];
  const query = jest.fn(async (sql: string, _params?: unknown[]) => {
    const s = normal(sql);
    const rota = [...rotas, ...padrao].find(([re]) => re.test(s));
    return rota ? rota[1] : [];
  });
  const banco = {
    query,
    transaction: jest.fn(async (fn: (m: { query: typeof query }) => Promise<unknown>) => fn({ query })),
  };
  const service = new EnderecosService(banco as unknown as DataSource);
  const sqls = () => query.mock.calls.map(([s]) => normal(s));
  return { service, query, sqls };
}

const erroDe = async (p: Promise<unknown>) => (await p.catch((e: unknown) => e)) as ProblemaException;

describe('EnderecosService (M2 + B2)', () => {
  it.each([
    ['conta inativa/anonimizada', [/FROM usuarios WHERE id = \$1 FOR UPDATE/, [{ id: CLIENTE, ativo: false }]] as Rota],
    ['sessão revogada', [/FROM tokens_renovacao/, []] as Rota],
  ])('recusa criar, atualizar e excluir com 401 SESSAO_REVOGADA quando %s', async (_nome, rota) => {
    const c1 = criar(rota);
    const e1 = await erroDe(c1.service.criar(SESSAO, ENDERECO_ENTRADA));
    expect([e1.getStatus(), e1.codigo]).toEqual([401, 'SESSAO_REVOGADA']);
    expect(c1.sqls().some((s) => /enderecos_entrega/.test(s))).toBe(false);

    const c2 = criar(rota);
    const e2 = await erroDe(c2.service.atualizar(SESSAO, ENDERECO_ID, { apelido: 'Trabalho' }));
    expect([e2.getStatus(), e2.codigo]).toEqual([401, 'SESSAO_REVOGADA']);
    expect(c2.sqls().some((s) => /enderecos_entrega/.test(s))).toBe(false);

    const c3 = criar(rota);
    const e3 = await erroDe(c3.service.excluir(SESSAO, ENDERECO_ID));
    expect([e3.getStatus(), e3.codigo]).toEqual([401, 'SESSAO_REVOGADA']);
    expect(c3.sqls().some((s) => /enderecos_entrega/.test(s))).toBe(false);
  });

  it('retorna ProblemaException 404 RECURSO_NAO_ENCONTRADO em atualizar e excluir quando endereço não existe (B2)', async () => {
    const c1 = criar([/FROM enderecos_entrega/, []]);
    const e1 = await erroDe(c1.service.atualizar(SESSAO, ENDERECO_ID, { apelido: 'Trabalho' }));
    expect(e1).toBeInstanceOf(ProblemaException);
    expect(e1.getStatus()).toBe(404);
    expect(e1.codigo).toBe('RECURSO_NAO_ENCONTRADO');
    expect(e1.title).toBe('Recurso não encontrado');
    expect(e1.detail).toBe('Endereço de Entrega não encontrado.');

    const c2 = criar([/FROM enderecos_entrega/, []]);
    const e2 = await erroDe(c2.service.excluir(SESSAO, ENDERECO_ID));
    expect(e2).toBeInstanceOf(ProblemaException);
    expect(e2.getStatus()).toBe(404);
    expect(e2.codigo).toBe('RECURSO_NAO_ENCONTRADO');
    expect(e2.title).toBe('Recurso não encontrado');
    expect(e2.detail).toBe('Endereço de Entrega não encontrado.');
  });
});

describe('EnderecosController (M2 + B3)', () => {
  it('repassa SessaoAutenticada para criar, atualizar e excluir', () => {
    const service = {
      listar: jest.fn(),
      criar: jest.fn(),
      atualizar: jest.fn(),
      excluir: jest.fn(),
    } as unknown as EnderecosService;
    const ctrl = new EnderecosController(service);

    ctrl.criar(SESSAO, ENDERECO_ENTRADA);
    expect(service.criar).toHaveBeenCalledWith(SESSAO, ENDERECO_ENTRADA);

    ctrl.atualizar(SESSAO, ENDERECO_ID, { apelido: 'Trabalho' });
    expect(service.atualizar).toHaveBeenCalledWith(SESSAO, ENDERECO_ID, { apelido: 'Trabalho' });

    ctrl.excluir(SESSAO, ENDERECO_ID);
    expect(service.excluir).toHaveBeenCalledWith(SESSAO, ENDERECO_ID);
  });

  it('retorna campo enderecoId e ponteiro /enderecoId quando enderecoId é inválido (B3)', () => {
    const service = { atualizar: jest.fn(), excluir: jest.fn() } as unknown as EnderecosService;
    const ctrl = new EnderecosController(service);

    for (const chamada of [
      () => ctrl.atualizar(SESSAO, 'invalido', { apelido: 'Outro' }),
      () => ctrl.excluir(SESSAO, 'invalido'),
    ]) {
      let capturado: unknown;
      try {
        chamada();
      } catch (e) {
        capturado = e;
      }
      expect(capturado).toBeInstanceOf(ProblemaException);
      const problema = capturado as ProblemaException;
      expect(problema.getStatus()).toBe(400);
      expect(problema.codigo).toBe('VALIDACAO_ENTRADA');
      expect(problema.erros).toEqual([
        expect.objectContaining({
          campo: 'enderecoId',
          ponteiro: '/enderecoId',
          mensagem: expect.stringMatching(/UUID/i),
        }),
      ]);
    }
  });
});
