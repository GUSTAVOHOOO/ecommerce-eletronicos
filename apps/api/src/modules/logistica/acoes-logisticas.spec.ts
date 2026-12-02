import { describe, expect, it, jest } from '@jest/globals';
import { HTTP_CODE_METADATA } from '@nestjs/common/constants.js';
import type { DataSource, EntityManager } from 'typeorm';
import { PAPEIS } from '../../common/auth/acesso.js';
import { ProblemaException } from '../../common/errors/problema.exception.js';
import type { StatusPedido } from '../pedidos/transicao-pedido.js';
import { AcoesLogisticasController } from './acoes-logisticas.controller.js';
import { AcoesLogisticasService } from './acoes-logisticas.service.js';
import type { OperacaoPedidosService } from './operacao-pedidos.service.js';

const PEDIDO = '019a0e10-1111-7000-8000-000000000001';
const OCORRENCIA = '019a0e10-2222-7000-8000-000000000002';
const OPERADOR = 'operador-1';
const sessao = { usuarioId: OPERADOR, papel: 'OPERADOR_LOGISTICO' } as never;
type Query = (sql: string, params?: unknown[]) => Promise<unknown[]>;

function fixture(status: StatusPedido | null, opcoes: { ocorrenciaAberta?: boolean; quemSeparou?: string } = {}) {
  const ordem: string[] = [];
  const linha = status ? { id: PEDIDO, numero: '100001', status, cliente_id: 'cliente-1' } : undefined;
  const query = jest.fn<Query>().mockImplementation(async (sql) => {
    ordem.push(sql.trim().split(/\s+/)[0] ?? '');
    if (sql.includes('FROM pedidos WHERE id = $1 FOR UPDATE')) return linha ? [linha] : [];
    if (sql.includes("FROM ocorrencias WHERE pedido_id = $1 AND status = 'ABERTA'"))
      return opcoes.ocorrenciaAberta ? [{ id: 'aberta' }] : [];
    if (sql.startsWith('INSERT INTO ocorrencias')) return [{ id: OCORRENCIA }];
    if (sql.includes('JOIN usuarios u ON u.id = h.autor_id')) return opcoes.quemSeparou ? [{ nome: opcoes.quemSeparou }] : [];
    if (sql.includes('FROM ocorrencias o JOIN'))
      return [
        { id: 'antiga', numeroPedido: '100001', resolvidaEm: null, criadoEm: new Date('2026-11-20T00:00:00Z') },
        { id: OCORRENCIA, numeroPedido: '100001', resolvidaEm: null, criadoEm: new Date('2026-11-30T00:00:00Z') },
      ];
    return [];
  });
  const m = { query } as unknown as EntityManager;
  const transaction = jest.fn(async (_i: string, fn: (m: EntityManager) => Promise<unknown>) => {
    const r = await fn(m);
    ordem.push('COMMIT');
    return r;
  });
  const montarDetalhe = jest
    .fn<(m: EntityManager, pedidoId: string) => Promise<unknown>>()
    .mockImplementation(async (_m, id) => {
      ordem.push('DETALHE');
      return { id, detalhe: true };
    });
  const service = new AcoesLogisticasService(
    { transaction } as unknown as DataSource,
    { montarDetalhe } as unknown as OperacaoPedidosService,
  );
  const escritas = () => query.mock.calls.filter(([sql]) => /^\s*(INSERT|UPDATE|DELETE)/i.test(sql));
  const achar = (trecho: string) => query.mock.calls.find(([sql]) => sql.includes(trecho));
  return { service, query, m, transaction, montarDetalhe, ordem, escritas, achar, controller: new AcoesLogisticasController(service) };
}

async function erro(p: Promise<unknown>) {
  const e = await p.then(
    () => null,
    (x: unknown) => x,
  );
  expect(e).toBeInstanceOf(ProblemaException);
  return e as ProblemaException;
}

async function esperaProblema(p: Promise<unknown>, status: number, codigo: string) {
  const e = await erro(p);
  expect(e.getStatus()).toBe(status);
  expect(e.codigo).toBe(codigo);
}

const ENVIO = { transportadora: 'JADLOG', codigoRastreio: '  JD123456789BR  ' };

describe('rotas das ações do Operador Logístico', () => {
  it('só o Operador Logístico; 200 nas transições e 201 na Ocorrência', () => {
    const p = AcoesLogisticasController.prototype;
    for (const rota of ['iniciarSeparacao', 'registrarOcorrencia', 'expedir', 'confirmarEntrega'] as const)
      expect(Reflect.getMetadata(PAPEIS, p[rota])).toEqual(['OPERADOR_LOGISTICO']);
    for (const rota of ['iniciarSeparacao', 'expedir', 'confirmarEntrega'] as const)
      expect(Reflect.getMetadata(HTTP_CODE_METADATA, p[rota])).toBe(200);
    expect(Reflect.getMetadata(HTTP_CODE_METADATA, p.registrarOcorrencia)).toBeUndefined();
  });
});

describe('trava e 404 comuns às quatro ações', () => {
  const acoes = (f: ReturnType<typeof fixture>, id: string) => [
    f.controller.iniciarSeparacao(sessao, id),
    f.controller.registrarOcorrencia(sessao, id, { tipo: 'AVARIA', descricao: 'Caixa amassada' }),
    f.controller.expedir(sessao, id, ENVIO),
    f.controller.confirmarEntrega(sessao, id),
  ];

  it('Pedido inexistente dá 404 sem escrita', async () => {
    const f = fixture(null);
    for (const p of acoes(f, PEDIDO)) await esperaProblema(p, 404, 'RECURSO_NAO_ENCONTRADO');
    expect(f.escritas()).toHaveLength(0);
  });

  it('id fora do formato UUID dá 404 sem abrir transação', async () => {
    const f = fixture('PAGO');
    for (const p of acoes(f, 'nao-e-uuid')) await esperaProblema(p, 404, 'RECURSO_NAO_ENCONTRADO');
    expect(f.transaction).not.toHaveBeenCalled();
  });

  it('cada ação começa travando o Pedido em READ COMMITTED', async () => {
    const f = fixture('PAGO');
    await f.service.iniciarSeparacao(OPERADOR, PEDIDO);
    expect(f.transaction).toHaveBeenCalledWith('READ COMMITTED', expect.any(Function));
    expect(f.query.mock.calls[0]?.[0]).toContain('FOR UPDATE');
  });
});

describe('iniciar separação (UC-LOG-01)', () => {
  it('Pago passa a Em Separação e devolve o detalhe montado na mesma transação', async () => {
    const f = fixture('PAGO');
    await expect(f.controller.iniciarSeparacao(sessao, PEDIDO)).resolves.toEqual({ id: PEDIDO, detalhe: true });
    expect(f.achar('UPDATE pedidos SET status')?.[1]).toEqual([PEDIDO, 'EM_SEPARACAO']);
    expect(f.achar('INSERT INTO historico_pedido')?.[1]).toEqual([PEDIDO, 'PAGO', 'EM_SEPARACAO', OPERADOR, 'OPERADOR_LOGISTICO', null]);
    expect(f.montarDetalhe).toHaveBeenCalledWith(f.m, PEDIDO);
    expect(f.ordem.indexOf('DETALHE')).toBeGreaterThan(f.ordem.lastIndexOf('INSERT'));
    expect(f.ordem.indexOf('DETALHE')).toBeLessThan(f.ordem.indexOf('COMMIT'));
  });

  it('Ocorrência aberta dá 409 PEDIDO_COM_OCORRENCIA_ABERTA (6c)', async () => {
    const f = fixture('PAGO', { ocorrenciaAberta: true });
    await esperaProblema(f.service.iniciarSeparacao(OPERADOR, PEDIDO), 409, 'PEDIDO_COM_OCORRENCIA_ABERTA');
    expect(f.escritas()).toHaveLength(0);
  });

  it('Cancelado dá 409 TRANSICAO_INVALIDA (6b)', async () => {
    const f = fixture('CANCELADO');
    await esperaProblema(f.service.iniciarSeparacao(OPERADOR, PEDIDO), 409, 'TRANSICAO_INVALIDA');
    expect(f.escritas()).toHaveLength(0);
  });

  it('já Em Separação (mudou: false) também dá 409 TRANSICAO_INVALIDA (6a)', async () => {
    const f = fixture('EM_SEPARACAO');
    await esperaProblema(f.service.iniciarSeparacao(OPERADOR, PEDIDO), 409, 'TRANSICAO_INVALIDA');
    expect(f.escritas()).toHaveLength(0);
  });

  it('já Em Separação diz no detail quem iniciou (TC-LOG-02)', async () => {
    const f = fixture('EM_SEPARACAO', { quemSeparou: 'Ana Operadora' });
    const e = await erro(f.service.iniciarSeparacao(OPERADOR, PEDIDO));
    expect(e.codigo).toBe('TRANSICAO_INVALIDA');
    expect(JSON.stringify(e.getResponse())).toContain('A separação já foi iniciada por Ana Operadora.');
    expect(f.achar('JOIN usuarios')?.[1]).toEqual([PEDIDO]);
  });
});

describe('registrar Ocorrência (UC-LOG-02)', () => {
  it.each(['PAGO', 'EM_SEPARACAO'] as const)('em %s grava a Ocorrência e o outbox sem mudar o Status', async (status) => {
    const f = fixture(status);
    const saida = await f.controller.registrarOcorrencia(sessao, PEDIDO, { tipo: 'AVARIA', descricao: '  Caixa amassada  ' });
    expect(saida).toEqual(expect.objectContaining({ id: OCORRENCIA, numeroPedido: 100001 }));
    expect(f.achar('INSERT INTO ocorrencias')?.[1]).toEqual([PEDIDO, 'AVARIA', 'Caixa amassada', OPERADOR]);
    const outbox = f.achar('INSERT INTO outbox_eventos');
    expect(outbox?.[0]).toContain("'OCORRENCIA_ABERTA', 'OCORRENCIA'");
    expect(outbox?.[1]?.[0]).toBe(OCORRENCIA);
    expect(JSON.parse(String(outbox?.[1]?.[1]))).toEqual({
      pedidoId: PEDIDO,
      numeroPedido: 100001,
      ocorrenciaId: OCORRENCIA,
      tipo: 'AVARIA',
    });
    expect(f.achar('UPDATE pedidos')).toBeUndefined();
    expect(f.achar('historico_pedido')).toBeUndefined();
  });

  it.each(['AGUARDANDO_PAGAMENTO', 'ENVIADO', 'ENTREGUE', 'CANCELADO'] as const)('em %s dá 409 TRANSICAO_INVALIDA', async (status) => {
    const f = fixture(status);
    await esperaProblema(
      f.service.registrarOcorrencia(OPERADOR, PEDIDO, { tipo: 'AVARIA', descricao: 'Caixa amassada' }),
      409,
      'TRANSICAO_INVALIDA',
    );
    expect(f.escritas()).toHaveLength(0);
  });

  it('com Ocorrência já aberta dá 409 OCORRENCIA_JA_ABERTA (1b)', async () => {
    const f = fixture('EM_SEPARACAO', { ocorrenciaAberta: true });
    await esperaProblema(
      f.service.registrarOcorrencia(OPERADOR, PEDIDO, { tipo: 'ESTOQUE_DIVERGENTE', descricao: 'Faltou uma unidade' }),
      409,
      'OCORRENCIA_JA_ABERTA',
    );
    expect(f.escritas()).toHaveLength(0);
  });

  it.each([
    { tipo: 'EXTRAVIO', descricao: 'Sumiu' },
    { tipo: 'AVARIA', descricao: '   ab   ' },
    { tipo: 'AVARIA', descricao: 'x'.repeat(1001) },
    { tipo: 'AVARIA', descricao: 'Caixa amassada', extra: 1 },
    { tipo: 'AVARIA' },
  ])('entrada inválida %j dá 400 sem transação', async (corpo) => {
    const f = fixture('PAGO');
    await esperaProblema(f.controller.registrarOcorrencia(sessao, PEDIDO, corpo), 400, 'VALIDACAO_ENTRADA');
    expect(f.transaction).not.toHaveBeenCalled();
  });
});

describe('expedir (UC-LOG-03)', () => {
  it('Em Separação passa a Enviado com Transportadora e Código de Rastreio sem espaços', async () => {
    const f = fixture('EM_SEPARACAO');
    await expect(f.controller.expedir(sessao, PEDIDO, ENVIO)).resolves.toEqual({ id: PEDIDO, detalhe: true });
    expect(f.achar('UPDATE pedidos SET status')?.[1]).toEqual([PEDIDO, 'ENVIADO', 'JADLOG', 'JD123456789BR']);
    expect(f.montarDetalhe).toHaveBeenCalledWith(f.m, PEDIDO);
  });

  it('o evento de Enviado leva Transportadora e Código de Rastreio no payload (UC-LOG-03)', async () => {
    const f = fixture('EM_SEPARACAO');
    await f.service.expedir(OPERADOR, PEDIDO, { transportadora: 'JADLOG', codigoRastreio: 'JD123456789BR' });
    const payload = JSON.parse(String(f.achar('INSERT INTO outbox_eventos')?.[1]?.[2]));
    expect(payload).toMatchObject({ statusNovo: 'ENVIADO', transportadora: 'JADLOG', codigoRastreio: 'JD123456789BR' });
  });

  it('Ocorrência aberta dá 409 PEDIDO_COM_OCORRENCIA_ABERTA (4b)', async () => {
    const f = fixture('EM_SEPARACAO', { ocorrenciaAberta: true });
    await esperaProblema(f.controller.expedir(sessao, PEDIDO, ENVIO), 409, 'PEDIDO_COM_OCORRENCIA_ABERTA');
    expect(f.escritas()).toHaveLength(0);
  });

  it.each(['PAGO', 'CANCELADO'] as const)('em %s dá 409 TRANSICAO_INVALIDA (cancelamento que ganhou a trava, 4a)', async (status) => {
    const f = fixture(status);
    await esperaProblema(f.controller.expedir(sessao, PEDIDO, ENVIO), 409, 'TRANSICAO_INVALIDA');
    expect(f.escritas()).toHaveLength(0);
  });

  it('já Enviado (mudou: false) dá 409 e não regrava o rastreio (4c, D-62)', async () => {
    const f = fixture('ENVIADO');
    await esperaProblema(f.controller.expedir(sessao, PEDIDO, ENVIO), 409, 'TRANSICAO_INVALIDA');
    expect(f.escritas()).toHaveLength(0);
  });

  it.each([
    { transportadora: 'FEDEX', codigoRastreio: 'AB123' },
    { transportadora: 'correios', codigoRastreio: 'AB123' },
    { transportadora: 'LOGGI', codigoRastreio: '  ab  ' },
    { transportadora: 'LOGGI', codigoRastreio: 'x'.repeat(51) },
    { transportadora: 'LOGGI', codigoRastreio: 12345 },
    { transportadora: 'LOGGI' },
    { codigoRastreio: 'AB123' },
    { transportadora: 'LOGGI', codigoRastreio: 'AB123', extra: true },
  ])('entrada inválida %j dá 400 sem transação (3a, 3b)', async (corpo) => {
    const f = fixture('EM_SEPARACAO');
    await esperaProblema(f.controller.expedir(sessao, PEDIDO, corpo), 400, 'VALIDACAO_ENTRADA');
    expect(f.transaction).not.toHaveBeenCalled();
  });

  it('aceita todas as Transportadoras da lista fixa e 50 caracteres de rastreio', async () => {
    for (const transportadora of ['CORREIOS', 'JADLOG', 'LOGGI', 'ENTREGA_PROPRIA']) {
      const f = fixture('EM_SEPARACAO');
      await f.controller.expedir(sessao, PEDIDO, { transportadora, codigoRastreio: 'x'.repeat(50) });
      expect(f.achar('UPDATE pedidos SET status')?.[1]?.[2]).toBe(transportadora);
    }
  });
});

describe('confirmar entrega (UC-LOG-04)', () => {
  it('Enviado passa a Entregue e devolve o detalhe', async () => {
    const f = fixture('ENVIADO');
    await expect(f.controller.confirmarEntrega(sessao, PEDIDO)).resolves.toEqual({ id: PEDIDO, detalhe: true });
    expect(f.achar('UPDATE pedidos SET status')?.[1]).toEqual([PEDIDO, 'ENTREGUE']);
    expect(f.montarDetalhe).toHaveBeenCalledWith(f.m, PEDIDO);
  });

  it('já Entregue (mudou: false) responde o estado atual sem escrita (6a)', async () => {
    const f = fixture('ENTREGUE');
    await expect(f.controller.confirmarEntrega(sessao, PEDIDO)).resolves.toEqual({ id: PEDIDO, detalhe: true });
    expect(f.escritas()).toHaveLength(0);
  });

  it.each(['PAGO', 'EM_SEPARACAO', 'CANCELADO'] as const)('em %s dá 409 TRANSICAO_INVALIDA', async (status) => {
    const f = fixture(status);
    await esperaProblema(f.controller.confirmarEntrega(sessao, PEDIDO), 409, 'TRANSICAO_INVALIDA');
    expect(f.escritas()).toHaveLength(0);
  });
});
