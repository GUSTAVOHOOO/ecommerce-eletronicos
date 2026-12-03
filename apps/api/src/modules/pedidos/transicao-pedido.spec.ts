import { describe, expect, it, jest } from '@jest/globals';
import type { EntityManager } from 'typeorm';
import { ProblemaException } from '../../common/errors/problema.exception.js';
import {
  transicaoPermitida,
  transicionarPedido,
  type PapelTransicao,
  type StatusPedido,
} from './transicao-pedido.js';

const STATUS: StatusPedido[] = ['AGUARDANDO_PAGAMENTO', 'PAGO', 'EM_SEPARACAO', 'ENVIADO', 'ENTREGUE', 'CANCELADO'];
const PAPEIS: PapelTransicao[] = ['CLIENTE', 'ADMINISTRADOR', 'OPERADOR_LOGISTICO', 'SISTEMA'];

/** RN-PED-08 expandida por papel: as mesmas 11 triplas do ck_historico_transicao. */
const PERMITIDAS = [
  'AGUARDANDO_PAGAMENTO>PAGO>SISTEMA',
  'AGUARDANDO_PAGAMENTO>CANCELADO>CLIENTE',
  'AGUARDANDO_PAGAMENTO>CANCELADO>ADMINISTRADOR',
  'AGUARDANDO_PAGAMENTO>CANCELADO>SISTEMA',
  'PAGO>EM_SEPARACAO>OPERADOR_LOGISTICO',
  'PAGO>CANCELADO>CLIENTE',
  'PAGO>CANCELADO>ADMINISTRADOR',
  'EM_SEPARACAO>CANCELADO>CLIENTE',
  'EM_SEPARACAO>CANCELADO>ADMINISTRADOR',
  'EM_SEPARACAO>ENVIADO>OPERADOR_LOGISTICO',
  'ENVIADO>ENTREGUE>OPERADOR_LOGISTICO',
];

const combinacoes = STATUS.flatMap((de) =>
  STATUS.flatMap((para) => PAPEIS.map((papel) => [de, para, papel] as const)),
);

describe('matriz de transições do Pedido (RN-PED-08)', () => {
  it('cobre as 144 combinações e só as 11 previstas são permitidas', () => {
    expect(combinacoes).toHaveLength(144);
    const verdadeiras = combinacoes.filter(([de, para, papel]) => transicaoPermitida(de, para, papel));
    expect(verdadeiras.map((c) => c.join('>')).sort()).toEqual([...PERMITIDAS].sort());
  });

  it.each(combinacoes)('%s -> %s por %s', (de, para, papel) => {
    expect(transicaoPermitida(de, para, papel)).toBe(PERMITIDAS.includes(`${de}>${para}>${papel}`));
  });
});

const SISTEMA = { papel: 'SISTEMA', usuarioId: null } as const;
const OPERADOR = { papel: 'OPERADOR_LOGISTICO', usuarioId: 'op-1' } as const;

function fixture(status: StatusPedido | null) {
  const linha = status ? { id: 'ped', numero: '100001', status, cliente_id: 'cli' } : undefined;
  const query = jest
    .fn<(sql: string, params?: unknown[]) => Promise<unknown[]>>()
    .mockImplementation(async (sql) => (sql.includes('FROM pedidos') && linha ? [linha] : []));
  const m = { query } as unknown as EntityManager;
  const escritas = () => query.mock.calls.filter(([sql]) => /^\s*(INSERT|UPDATE|DELETE|WITH)/i.test(sql));
  const achar = (trecho: string) => query.mock.calls.find(([sql]) => sql.includes(trecho));
  return { m, query, escritas, achar };
}

async function erro(p: Promise<unknown>) {
  const e = await p.then(() => null, (x: unknown) => x);
  expect(e).toBeInstanceOf(ProblemaException);
  return e as ProblemaException;
}

describe('transicionarPedido', () => {
  it('trava o Pedido com FOR UPDATE antes de qualquer escrita', async () => {
    const f = fixture('AGUARDANDO_PAGAMENTO');
    await transicionarPedido(f.m, { pedidoId: 'ped', para: 'PAGO', ator: SISTEMA });
    const [primeira] = f.query.mock.calls;
    expect(primeira?.[0]).toMatch(/^SELECT .* FROM pedidos WHERE id = \$1 FOR UPDATE$/);
    expect(primeira?.[1]).toEqual(['ped']);
  });

  it('permitida: muda Status, grava Histórico e outbox, e devolve o Pedido com o Status novo', async () => {
    const f = fixture('AGUARDANDO_PAGAMENTO');
    const r = await transicionarPedido(f.m, {
      pedidoId: 'ped',
      para: 'CANCELADO',
      ator: { papel: 'ADMINISTRADOR', usuarioId: 'adm-1' },
      observacao: 'Fraude suspeita.',
    });
    expect(r).toEqual({
      mudou: true,
      de: 'AGUARDANDO_PAGAMENTO',
      pedido: { id: 'ped', numero: '100001', status: 'CANCELADO', cliente_id: 'cli' },
    });
    const escritas = f.escritas().map(([sql]) => sql.trim().split(/\s+/).slice(0, 3).join(' '));
    expect(escritas).toEqual(['UPDATE pedidos SET', 'INSERT INTO historico_pedido', 'INSERT INTO outbox_eventos']);
    expect(f.achar('INSERT INTO historico_pedido')?.[1]).toEqual([
      'ped',
      'AGUARDANDO_PAGAMENTO',
      'CANCELADO',
      'adm-1',
      'ADMINISTRADOR',
      'Fraude suspeita.',
    ]);
    const outbox = f.achar('INSERT INTO outbox_eventos');
    expect(outbox?.[0]).toContain("VALUES ($1, 'PEDIDO', $2, $3::jsonb)");
    expect(outbox?.[1]?.[0]).toBe('PEDIDO_STATUS_ALTERADO');
    expect(outbox?.[1]?.[1]).toBe('ped');
    expect(JSON.parse(String(outbox?.[1]?.[2]))).toEqual({
      pedidoId: 'ped',
      numeroPedido: 100001,
      statusAnterior: 'AGUARDANDO_PAGAMENTO',
      statusNovo: 'CANCELADO',
    });
  });

  it('SISTEMA grava Histórico com autor_id nulo e observação nula quando ausente', async () => {
    const f = fixture('AGUARDANDO_PAGAMENTO');
    await transicionarPedido(f.m, { pedidoId: 'ped', para: 'PAGO', ator: SISTEMA });
    expect(f.achar('INSERT INTO historico_pedido')?.[1]).toEqual([
      'ped',
      'AGUARDANDO_PAGAMENTO',
      'PAGO',
      null,
      'SISTEMA',
      null,
    ]);
  });

  it('dados extras do evento entram no payload do outbox sem sobrescrever os campos da transição', async () => {
    const f = fixture('AGUARDANDO_PAGAMENTO');
    await transicionarPedido(f.m, {
      pedidoId: 'ped',
      para: 'PAGO',
      ator: SISTEMA,
      evento: { pagamentoId: 'pag', statusNovo: 'X' },
    });
    expect(JSON.parse(String(f.achar('INSERT INTO outbox_eventos')?.[1]?.[2]))).toEqual({
      pedidoId: 'ped',
      numeroPedido: 100001,
      statusAnterior: 'AGUARDANDO_PAGAMENTO',
      statusNovo: 'PAGO',
      pagamentoId: 'pag',
    });
  });

  it.each([
    ['PAGO', 'EM_SEPARACAO', SISTEMA],
    ['ENVIADO', 'CANCELADO', { papel: 'ADMINISTRADOR', usuarioId: 'adm-1' }],
    ['PAGO', 'CANCELADO', OPERADOR],
    ['CANCELADO', 'PAGO', SISTEMA],
    ['ENTREGUE', 'ENVIADO', OPERADOR],
  ] as const)('recusada (%s -> %s): 409 TRANSICAO_INVALIDA sem nenhuma escrita', async (de, para, ator) => {
    const f = fixture(de);
    const e = await erro(transicionarPedido(f.m, { pedidoId: 'ped', para, ator }));
    expect(e.getStatus()).toBe(409);
    expect(e.codigo).toBe('TRANSICAO_INVALIDA');
    expect(f.escritas()).toHaveLength(0);
  });

  it('destino igual ao atual: mudou=false, sem escrita (o chamador decide se é idempotente)', async () => {
    const f = fixture('CANCELADO');
    const r = await transicionarPedido(f.m, { pedidoId: 'ped', para: 'CANCELADO', ator: SISTEMA });
    expect(r).toEqual({ mudou: false, pedido: { id: 'ped', numero: '100001', status: 'CANCELADO', cliente_id: 'cli' } });
    expect(f.escritas()).toHaveLength(0);
  });

  it('Pedido inexistente: 404 sem escrita', async () => {
    const f = fixture(null);
    const e = await erro(transicionarPedido(f.m, { pedidoId: 'x', para: 'PAGO', ator: SISTEMA }));
    expect(e.getStatus()).toBe(404);
    expect(e.codigo).toBe('RECURSO_NAO_ENCONTRADO');
    expect(f.escritas()).toHaveLength(0);
  });

  describe('carimbos por destino', () => {
    const update = (f: ReturnType<typeof fixture>) => f.achar('UPDATE pedidos');

    it('PAGO: pago_em = now() por padrão', async () => {
      const f = fixture('AGUARDANDO_PAGAMENTO');
      await transicionarPedido(f.m, { pedidoId: 'ped', para: 'PAGO', ator: SISTEMA });
      expect(update(f)?.[0]).toBe(
        'UPDATE pedidos SET status = $2, pago_em = COALESCE($3::timestamptz, now()) WHERE id = $1',
      );
      expect(update(f)?.[1]).toEqual(['ped', 'PAGO', null]);
    });

    it('PAGO: pago_em do carimbo informado (aprovação do gateway)', async () => {
      const f = fixture('AGUARDANDO_PAGAMENTO');
      const pagoEm = new Date('2026-12-01T10:00:00Z');
      await transicionarPedido(f.m, { pedidoId: 'ped', para: 'PAGO', ator: SISTEMA, carimbos: { pagoEm } });
      expect(update(f)?.[1]).toEqual(['ped', 'PAGO', pagoEm]);
    });

    it('CANCELADO: cancelado_em = now() e motivo_cancelamento = observação', async () => {
      const f = fixture('PAGO');
      await transicionarPedido(f.m, {
        pedidoId: 'ped',
        para: 'CANCELADO',
        ator: { papel: 'CLIENTE', usuarioId: 'cli' },
        observacao: 'Desisti.',
      });
      expect(update(f)?.[0]).toBe(
        'UPDATE pedidos SET status = $2, cancelado_em = now(), motivo_cancelamento = $3 WHERE id = $1',
      );
      expect(update(f)?.[1]).toEqual(['ped', 'CANCELADO', 'Desisti.']);
    });

    it('EM_SEPARACAO: só o Status', async () => {
      const f = fixture('PAGO');
      await transicionarPedido(f.m, { pedidoId: 'ped', para: 'EM_SEPARACAO', ator: OPERADOR });
      expect(update(f)?.[0]).toBe('UPDATE pedidos SET status = $2 WHERE id = $1');
      expect(update(f)?.[1]).toEqual(['ped', 'EM_SEPARACAO']);
    });

    it('ENVIADO: enviado_em = now(), transportadora e código de rastreio', async () => {
      const f = fixture('EM_SEPARACAO');
      await transicionarPedido(f.m, {
        pedidoId: 'ped',
        para: 'ENVIADO',
        ator: OPERADOR,
        envio: { transportadora: 'CORREIOS', codigoRastreio: 'BR123' },
      });
      expect(update(f)?.[0]).toBe(
        'UPDATE pedidos SET status = $2, enviado_em = now(), transportadora = $3, codigo_rastreio = $4 WHERE id = $1',
      );
      expect(update(f)?.[1]).toEqual(['ped', 'ENVIADO', 'CORREIOS', 'BR123']);
    });

    it('ENVIADO sem dados de envio: falha antes de qualquer escrita', async () => {
      const f = fixture('EM_SEPARACAO');
      await expect(transicionarPedido(f.m, { pedidoId: 'ped', para: 'ENVIADO', ator: OPERADOR })).rejects.toThrow(
        'Transportadora e Código de Rastreio são obrigatórios para Enviado.',
      );
      expect(f.escritas()).toHaveLength(0);
    });

    it('ENTREGUE: entregue_em = now()', async () => {
      const f = fixture('ENVIADO');
      await transicionarPedido(f.m, { pedidoId: 'ped', para: 'ENTREGUE', ator: OPERADOR });
      expect(update(f)?.[0]).toBe('UPDATE pedidos SET status = $2, entregue_em = now() WHERE id = $1');
      expect(update(f)?.[1]).toEqual(['ped', 'ENTREGUE']);
    });
  });
});
