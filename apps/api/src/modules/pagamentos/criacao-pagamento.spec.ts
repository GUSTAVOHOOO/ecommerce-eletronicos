import { describe, expect, it, jest } from '@jest/globals';
import { Logger } from '@nestjs/common';
import type { Response } from 'express';
import type { DataSource, EntityManager } from 'typeorm';
import type { SessaoAutenticada } from '../../common/auth/acesso.js';
import { ProblemaException } from '../../common/errors/problema.exception.js';
import { CriacaoPagamentoController } from './criacao-pagamento.controller.js';
import { CriacaoPagamentoService, traduzirErroGateway } from './criacao-pagamento.service.js';
import type { EnvioEstornosJob } from './envio-estornos.job.js';
import { EstornosService } from './estornos.service.js';
import { ErroGatewayPagamento, type EntradaGatewayPagamento } from './gateway-pagamento.js';
import { GatewayPagamentoSimulado } from './gateway-simulado.js';

const clienteId = '0190aaaa-aaaa-7aaa-8aaa-aaaaaaaaaaaa';
const pedidoId = '0190bbbb-bbbb-7bbb-8bbb-bbbbbbbbbbbb';
const chave1 = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
const chave2 = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';
const CVV = '7319';
const sessao = { usuarioId: clienteId, sessaoId: 's', papel: 'CLIENTE', trocaSenhaObrigatoria: false } as SessaoAutenticada;
const cartao = (numero: string, extra: Record<string, unknown> = {}) => ({
  forma: 'CARTAO_CREDITO',
  parcelas: 3,
  cartao: { numero, nomeTitular: 'MARIA SILVA', validadeMes: 12, validadeAno: 2030, cvv: CVV, ...extra },
});

type Linha = Record<string, unknown>;
type Pedido = { status: string; forma_pagamento: string; no_prazo: boolean } | null;
/** Uma conexão do PostgreSQL: o que desfazer no rollback e as travas de transação a soltar no fim. */
type Sessao = { id: number; desfazer: Array<() => unknown>; aoFim: Array<() => unknown> };

/** Como o PostgresQueryRunner do TypeORM: UPDATE/DELETE fora de CTE devolvem [linhas, contagem], mesmo com RETURNING. */
const comoTypeorm = (sql: string, linhas: unknown[]): unknown[] =>
  /^\s*(UPDATE|DELETE)\b/i.test(sql) ? [linhas, linhas.length] : linhas;

function setup(
  opcoes: {
    pedido?: Partial<NonNullable<Pedido>> | null;
    pagamentos?: Linha[];
    /** Outra transação pagou o Pedido depois da leitura: a trava da transição o encontra já PAGO. */
    corrida?: boolean;
    /** O que outras transações gravam enquanto o Gateway responde, entre a T1 e a T2. */
    entreT1eT2?: (estado: { pedido: NonNullable<Pedido>; pagamentos: Linha[] }) => void;
  } = {},
) {
  const pedido: Pedido =
    opcoes.pedido === null
      ? null
      : { status: 'AGUARDANDO_PAGAMENTO', forma_pagamento: 'CARTAO_CREDITO', no_prazo: true, ...opcoes.pedido };
  const pagamentos: Linha[] = [...(opcoes.pagamentos ?? [])];
  const idempotencia = new Map<unknown, Linha>();
  const estornos: Linha[] = [];
  const ordem: string[] = [];
  const persistido: unknown[] = [];
  /** Advisory locks do PostgreSQL: chave -> sessão dona. Reentrantes na mesma sessão. */
  const travas = new Map<string, number>();
  const abertas = new Set<number>();
  const liberadas: number[] = [];
  const tentar = (s: Sessao, k: string) => {
    const dono = travas.get(k);
    if (dono !== undefined && dono !== s.id) return false;
    if (dono === undefined) travas.set(k, s.id);
    return true;
  };
  /** Registra a escrita para o rollback simulado desfazer só o que esta transação gravou. */
  const gravar = <T,>(s: Sessao, lista: T[], item: T) => {
    lista.push(item);
    s.desfazer.push(() => lista.splice(lista.indexOf(item), 1));
  };
  const responder = (sql: string, params: unknown[], s: Sessao): unknown[] => {
    if (sql.startsWith('SHOW')) return [{ transaction_isolation: 'read committed' }];
    if (sql.includes('pg_try_advisory_lock(')) {
      return [{ pedido: tentar(s, `pedido:${String(params[0])}:${String(params[2])}`), chave: tentar(s, `chave:${String(params[0])}:${String(params[1])}`) }];
    }
    if (sql.includes('pg_try_advisory_xact_lock')) {
      const k = `chave:${String(params[0])}:${String(params[1])}`;
      const nova = !travas.has(k);
      const adquirida = tentar(s, k);
      // A trava de transação some no commit ou no rollback; a de sessão já existente continua.
      if (adquirida && nova) s.aoFim.push(() => travas.delete(k));
      return [{ adquirida }];
    }
    if (sql.includes('pg_advisory_unlock_all')) {
      for (const [k, dono] of travas) if (dono === s.id) travas.delete(k);
      return [{}];
    }
    if (sql.startsWith('DELETE FROM idempotency_keys')) return [];
    if (sql.startsWith('SELECT corpo_hash')) return idempotencia.has(params[1]) ? [idempotencia.get(params[1])] : [];
    if (sql.includes('INSERT INTO idempotency_keys')) {
      idempotencia.set(params[1], {
        corpo_hash: params[3],
        resposta_status: params[4],
        resposta_corpo: JSON.parse(params[5] as string) as unknown,
        recurso_id: params[6],
      });
      s.desfazer.push(() => idempotencia.delete(params[1]));
      return [];
    }
    if (sql.includes('FROM pedidos') && opcoes.corrida && !sql.includes('cliente_id = $2'))
      return [{ id: pedidoId, numero: '100042', status: 'PAGO' }];
    if (sql.includes('FROM pedidos'))
      return pedido
        ? [{ ...pedido, id: pedidoId, numero: '100042', total_centavos: '30000', prazo_pagamento_em: new Date('2099-01-01T00:00:00Z') }]
        : [];
    if (sql.includes('INSERT INTO estornos')) {
      const estorno = { id: '0190abab-abab-7bab-8bab-abababababab', pagamentoId: params[0], valorCentavos: '30000', status: 'SOLICITADO' };
      gravar(s, estornos, estorno);
      return [estorno];
    }
    if (sql.includes('FROM configuracoes_loja')) return [{ parcela_minima_centavos: '5000' }];
    if (sql.includes('FROM pagamentos')) return pagamentos.filter((p) => p.status === 'PENDENTE');
    if (sql.includes('INSERT INTO pagamentos')) {
      const [pid, forma, status, valor, parcelas, ref, bandeira, ultimos4, pix, boleto, expira, motivo, aprovado, duplicado] = params;
      const linha = {
        duplicado_para_estorno: duplicado,
        id: `0190eeee-eeee-7eee-8eee-00000000000${pagamentos.length}`,
        pedidoId: pid, forma, status, valorCentavos: String(valor), parcelas, referenciaExterna: ref,
        cartaoBandeira: bandeira, cartaoUltimos4: ultimos4, pixCopiaECola: pix, boletoLinhaDigitavel: boleto,
        expiraEm: expira, motivoRecusa: motivo, aprovadoEm: aprovado, criadoEm: new Date('2026-11-30T12:00:00Z'),
      };
      gravar(s, pagamentos, linha);
      return [linha];
    }
    if (sql.startsWith('UPDATE pedidos')) return [];
    if (sql.startsWith('INSERT INTO historico_pedido') || sql.startsWith('INSERT INTO outbox_eventos')) return [];
    throw new Error(`SQL inesperado: ${sql}`);
  };
  const query = jest.fn(async (sql: string, params: unknown[] = [], s?: Sessao): Promise<unknown[]> => {
    persistido.push(params);
    if (!s) throw new Error('Query fora da conexão dedicada.');
    return comoTypeorm(sql, responder(sql, params, s));
  });
  let sessoes = 0;
  /** Cada QueryRunner é uma sessão do PostgreSQL; o manager dele abre transações nela (como o TypeORM). */
  const banco = {
    createQueryRunner: () => {
      const s: Sessao = { id: ++sessoes, desfazer: [], aoFim: [] };
      const q = (sql: string, params?: unknown[]) => query(sql, params, s);
      const manager = {
        query: q,
        queryRunner: {
          get isTransactionActive() {
            return abertas.has(s.id);
          },
        },
        transaction: async (_nivel: string, fn: (m: EntityManager) => Promise<unknown>) => {
          abertas.add(s.id);
          try {
            const r = await fn(manager as unknown as EntityManager);
            ordem.push('commit');
            return r;
          } catch (e) {
            for (const desfazer of s.desfazer.reverse()) desfazer(); // rollback simulado
            ordem.push('rollback');
            throw e;
          } finally {
            for (const fim of s.aoFim) fim();
            s.desfazer = [];
            s.aoFim = [];
            abertas.delete(s.id);
          }
        },
      };
      return { connect: async () => undefined, query: q, manager, release: async () => void liberadas.push(s.id) };
    },
  } as unknown as DataSource;
  const gateway = new GatewayPagamentoSimulado();
  const original = gateway.criarTentativa.bind(gateway);
  /** O que o Gateway viu: transação aberta e SQL já executado na hora da chamada. */
  const chamadasGateway: Array<{ aberta: boolean; sqlsAntes: string[] }> = [];
  const criarTentativa = jest.spyOn(gateway, 'criarTentativa').mockImplementation((e: EntradaGatewayPagamento) => {
    const antes = query.mock.calls.length;
    chamadasGateway.push({ aberta: abertas.size > 0, sqlsAntes: query.mock.calls.map(([sql]) => sql) });
    ordem.push('gateway');
    try {
      return original(e);
    } finally {
      if (pedido) opcoes.entreT1eT2?.({ pedido, pagamentos });
      // Nenhuma query do serviço pode acontecer enquanto o Gateway responde.
      expect(query.mock.calls.length).toBe(antes);
    }
  });
  const envio = { enviar: jest.fn(async (id: string) => (ordem.push(`enviar:${id}`), true)) };
  const servico = new CriacaoPagamentoService(banco, gateway, new EstornosService(), envio as unknown as EnvioEstornosJob);
  const controller = new CriacaoPagamentoController(servico);
  const chamar = async (body: unknown, chave = chave1, id = pedidoId) => {
    const headers: Record<string, string> = {};
    const res = { status: jest.fn(), setHeader: (k: string, v: string) => (headers[k] = v) };
    res.status.mockReturnValue(res);
    try {
      const corpo = await controller.criar(sessao, id, chave, body, res as unknown as Response);
      persistido.push(corpo);
      return { status: res.status.mock.calls[0]?.[0], corpo: corpo as Linha, headers };
    } catch (e) {
      persistido.push(e, e instanceof ProblemaException ? e.getResponse() : null);
      throw e;
    }
  };
  const sqls = () => query.mock.calls.map(([sql]) => sql);
  const conta = (trecho: string) => sqls().filter((s) => s.includes(trecho)).length;
  const outbox = () => query.mock.calls.filter(([sql]) => sql.includes('INSERT INTO outbox_eventos')).map(([, p]) => p?.[0]);
  return {
    chamar, query, sqls, conta, outbox, criarTentativa, persistido, pagamentos: () => pagamentos,
    chamadasGateway, estornos, ordem, envio, travas, liberadas,
  };
}

async function problema(p: Promise<unknown>) {
  const e = await p.then(() => null, (erro: unknown) => erro);
  expect(e).toBeInstanceOf(ProblemaException);
  const ex = e as ProblemaException;
  return { status: ex.getStatus(), codigo: ex.codigo, corpo: JSON.stringify(ex.getResponse()) };
}

describe('POST /pedidos/:pedidoId/pagamentos', () => {
  it('responde 404 para Pedido inexistente, de outro Cliente ou id inválido, sem gravar', async () => {
    const f = setup({ pedido: null });
    expect(await problema(f.chamar({ forma: 'PIX' }))).toMatchObject({ status: 404, codigo: 'RECURSO_NAO_ENCONTRADO' });
    expect(await problema(f.chamar({ forma: 'PIX' }, chave1, 'nao-uuid'))).toMatchObject({ status: 404 });
    expect(f.sqls().find((s) => s.includes('FROM pedidos'))).toContain('cliente_id = $2');
    expect(f.conta('INSERT')).toBe(0);
  });

  it('responde 409 fora de AGUARDANDO_PAGAMENTO e com prazo vencido', async () => {
    expect(await problema(setup({ pedido: { status: 'PAGO' } }).chamar({ forma: 'PIX' }))).toMatchObject({
      status: 409, codigo: 'TRANSICAO_INVALIDA' });
    expect(await problema(setup({ pedido: { no_prazo: false } }).chamar({ forma: 'PIX' }))).toMatchObject({
      status: 409, codigo: 'PRAZO_PAGAMENTO_EXPIRADO' });
  });

  it('trava BOLETO nos dois sentidos e permite cartão -> PIX sem mexer no Pedido', async () => {
    expect(await problema(setup({ pedido: { forma_pagamento: 'BOLETO' } }).chamar({ forma: 'PIX' }))).toMatchObject({
      status: 409, codigo: 'FORMA_PAGAMENTO_NAO_PERMITIDA' });
    expect(await problema(setup({ pedido: { forma_pagamento: 'BOLETO' } }).chamar(cartao('4242424242424242')))).toMatchObject({
      status: 409, codigo: 'FORMA_PAGAMENTO_NAO_PERMITIDA' });
    expect(await problema(setup().chamar({ forma: 'BOLETO' }))).toMatchObject({ status: 409, codigo: 'FORMA_PAGAMENTO_NAO_PERMITIDA' });
    const f = setup();
    const r = await f.chamar({ forma: 'PIX' });
    expect(r).toMatchObject({ status: 201, corpo: { forma: 'PIX', status: 'PENDENTE', parcelas: 1, expiraEm: '2099-01-01T00:00:00.000Z' } });
    expect(f.conta('UPDATE pedidos')).toBe(0);
    const b = await setup({ pedido: { forma_pagamento: 'BOLETO' } }).chamar({ forma: 'BOLETO' });
    expect(b.corpo).toMatchObject({ forma: 'BOLETO', status: 'PENDENTE', boletoLinhaDigitavel: expect.stringContaining('sandbox_') });
  });

  it('reutiliza o PIX pendente e recusa cartão enquanto ele existir', async () => {
    const pendente = {
      id: '0190ffff-ffff-7fff-8fff-ffffffffffff', pedidoId, forma: 'PIX', status: 'PENDENTE', valorCentavos: '30000', parcelas: 1,
      cartaoBandeira: null, cartaoUltimos4: null, pixCopiaECola: 'sandbox_pix_x', boletoLinhaDigitavel: null,
      expiraEm: new Date('2099-01-01T00:00:00Z'), motivoRecusa: null, aprovadoEm: null, criadoEm: new Date('2026-11-30T11:00:00Z'),
    };
    const f = setup({ pedido: { forma_pagamento: 'PIX' }, pagamentos: [pendente] });
    const r = await f.chamar({ forma: 'PIX' });
    expect(r).toMatchObject({ status: 201, corpo: { id: pendente.id, valorCentavos: 30000, pixCopiaECola: 'sandbox_pix_x' } });
    expect(f.criarTentativa).not.toHaveBeenCalled();
    expect(f.conta('INSERT INTO pagamentos')).toBe(0);
    expect(await problema(f.chamar(cartao('4242424242424242'), chave2))).toMatchObject({
      status: 409, codigo: 'PAGAMENTO_PENDENTE_EXISTENTE' });
  });

  it('valida parcelas pela parcela mínima e PIX/BOLETO à vista (mesmo com pendente existente)', async () => {
    expect(await problema(setup().chamar({ ...cartao('4242424242424242'), parcelas: 7 }))).toMatchObject({
      status: 422, codigo: 'PARCELAMENTO_INVALIDO' });
    expect(await problema(setup().chamar({ forma: 'PIX', parcelas: 2 }))).toMatchObject({ status: 422, codigo: 'PARCELAMENTO_INVALIDO' });
    expect((await setup().chamar({ ...cartao('4242424242424242'), parcelas: 6 })).corpo).toMatchObject({ parcelas: 6 });

    const pendentePix = {
      id: '0190ffff-ffff-7fff-8fff-ffffffffffff', pedidoId, forma: 'PIX', status: 'PENDENTE', valorCentavos: '30000', parcelas: 1,
      cartaoBandeira: null, cartaoUltimos4: null, pixCopiaECola: 'sandbox_pix_x', boletoLinhaDigitavel: null,
      expiraEm: new Date('2099-01-01T00:00:00Z'), motivoRecusa: null, aprovadoEm: null, criadoEm: new Date('2026-11-30T11:00:00Z'),
    };
    expect(
      await problema(setup({ pedido: { forma_pagamento: 'PIX' }, pagamentos: [pendentePix] }).chamar({ forma: 'PIX', parcelas: 2 })),
    ).toMatchObject({ status: 422, codigo: 'PARCELAMENTO_INVALIDO' });

    const pendenteBoleto = {
      id: '0190ffff-ffff-7fff-8fff-fffffffffffe', pedidoId, forma: 'BOLETO', status: 'PENDENTE', valorCentavos: '30000', parcelas: 1,
      cartaoBandeira: null, cartaoUltimos4: null, pixCopiaECola: null, boletoLinhaDigitavel: 'sandbox_boleto_x',
      expiraEm: new Date('2099-01-01T00:00:00Z'), motivoRecusa: null, aprovadoEm: null, criadoEm: new Date('2026-11-30T11:00:00Z'),
    };
    expect(
      await problema(setup({ pedido: { forma_pagamento: 'BOLETO' }, pagamentos: [pendenteBoleto] }).chamar({ forma: 'BOLETO', parcelas: 3 })),
    ).toMatchObject({ status: 422, codigo: 'PARCELAMENTO_INVALIDO' });
  });

  it('recusa formato inválido com 400 sem ecoar o cartão', async () => {
    for (const body of [
      { forma: 'PIX', cartao: cartao('4242424242424242').cartao },
      { forma: 'CARTAO_CREDITO', parcelas: 1 },
      cartao('4242424242424242', { cvv: '12345' }),
      { ...cartao('4242424242424242'), valorCentavos: 1 },
    ]) {
      const p = await problema(setup().chamar(body));
      expect(p).toMatchObject({ status: 400, codigo: 'VALIDACAO_ENTRADA' });
      expect(p.corpo).not.toContain('4242424242424242');
    }
    const vencido = await problema(setup().chamar(cartao('4242424242424242', { validadeMes: 1, validadeAno: 2026 })));
    expect(vencido).toMatchObject({ status: 400, codigo: 'VALIDACAO_ENTRADA' });
    expect(vencido.corpo).not.toContain(CVV);
  });

  it('cartão aprovado: Pagamento APROVADO, Pedido PAGO, histórico SISTEMA e outbox na mesma transação', async () => {
    const f = setup();
    const r = await f.chamar(cartao('4242424242424242'));
    expect(r).toMatchObject({ status: 201, headers: { 'Idempotency-Key': chave1 } });
    expect(r.corpo).toMatchObject({ status: 'APROVADO', cartaoBandeira: 'VISA', cartaoUltimos4: '4242', parcelas: 3, valorCentavos: 30000 });
    const ordem = f.sqls().map((s) => s.trim().split(/\s+/).slice(0, 3).join(' '));
    expect(ordem.slice(-7)).toEqual([
      'INSERT INTO pagamentos', 'SELECT id, numero,', 'UPDATE pedidos SET', 'INSERT INTO historico_pedido', 'INSERT INTO outbox_eventos',
      'INSERT INTO idempotency_keys', 'SELECT pg_advisory_unlock_all()',
    ]);
    const params = (trecho: string) => f.query.mock.calls.find(([sql]) => sql.includes(trecho))?.[1];
    // pago_em é o instante da aprovação no gateway, o mesmo gravado no Pagamento.
    expect(params('UPDATE pedidos')).toEqual([pedidoId, 'PAGO', f.pagamentos()[0]?.aprovadoEm]);
    expect(params('UPDATE pedidos')?.[2]).toBeInstanceOf(Date);
    expect(params('INSERT INTO historico_pedido')).toEqual([pedidoId, 'AGUARDANDO_PAGAMENTO', 'PAGO', null, 'SISTEMA', null]);
    expect(JSON.parse(String(params('INSERT INTO outbox_eventos')?.[2]))).toEqual({
      pedidoId, numeroPedido: 100042, pagamentoId: r.corpo.id, statusAnterior: 'AGUARDANDO_PAGAMENTO', statusNovo: 'PAGO',
    });
    expect(f.outbox()).toEqual(['PEDIDO_STATUS_ALTERADO']);
    const replay = await f.chamar(cartao('4242424242424242'));
    expect(replay.corpo).toEqual(r.corpo);
    expect(f.conta('INSERT INTO pagamentos')).toBe(1);
    // O replay sai da T1, sem nova cobrança.
    expect(f.criarTentativa).toHaveBeenCalledTimes(1);
  });

  it('cartão aprovado com o Pedido já fora de AGUARDANDO_PAGAMENTO na transição: desfaz tudo sem histórico nem outbox', async () => {
    const f = setup({ corrida: true });
    await expect(f.chamar(cartao('4242424242424242'))).rejects.toThrow('Pedido mudou de Status durante o pagamento.');
    expect(f.conta('UPDATE pedidos')).toBe(0);
    expect(f.conta('INSERT INTO historico_pedido')).toBe(0);
    expect(f.conta('INSERT INTO outbox_eventos')).toBe(0);
    expect(f.conta('INSERT INTO idempotency_keys')).toBe(0);
    expect(f.pagamentos()).toHaveLength(0);
  });

  it('cartão recusado: grava RECUSADO com motivo e outbox, sem tocar no Pedido', async () => {
    const f = setup();
    const r = await f.chamar(cartao('4000000000000002'));
    expect(r).toMatchObject({ status: 201, corpo: { status: 'RECUSADO', motivoRecusa: 'Saldo insuficiente', cartaoUltimos4: '0002' } });
    expect(f.conta('UPDATE pedidos')).toBe(0);
    expect(f.conta('historico_pedido')).toBe(0);
    expect(f.outbox()).toEqual(['PAGAMENTO_RECUSADO']);
    expect((await f.chamar(cartao('4242424242424242'), chave2)).corpo).toMatchObject({ status: 'APROVADO' });
  });

  it('timeout do gateway: 503 sem gravar nada; repetição com a mesma chave aprova uma vez só (TC-PAG-04)', async () => {
    const f = setup();
    const p = await problema(f.chamar(cartao('4000000000000069')));
    expect(p).toMatchObject({ status: 503, codigo: 'GATEWAY_PAGAMENTO_INDISPONIVEL' });
    expect(f.pagamentos()).toHaveLength(0);
    expect(f.conta('INSERT INTO idempotency_keys')).toBe(0);
    const r = await f.chamar(cartao('4000000000000069'));
    expect(r.corpo).toMatchObject({ status: 'APROVADO', cartaoUltimos4: '0069' });
    await f.chamar(cartao('4000000000000069'));
    expect(f.pagamentos()).toHaveLength(1);
    expect(f.criarTentativa).toHaveBeenCalledTimes(2);
    // Nada ficou PENDENTE no caminho: outra chave tenta de novo normalmente.
    const g = setup();
    await problema(g.chamar(cartao('4000000000000069')));
    expect((await g.chamar({ forma: 'PIX' }, chave2)).corpo).toMatchObject({ forma: 'PIX', status: 'PENDENTE' });
  });

  it('chama o Gateway fora de transação: a T1 só lê e a T2 trava o Pedido de novo antes de gravar', async () => {
    for (const body of [cartao('4242424242424242'), cartao('4000000000000002'), { forma: 'PIX' }]) {
      const f = setup();
      await f.chamar(body);
      expect(f.chamadasGateway).toHaveLength(1);
      const [chamada] = f.chamadasGateway;
      expect(chamada?.aberta).toBe(false);
      // Antes do Gateway: nenhuma escrita além da limpeza de chaves vencidas.
      expect(chamada?.sqlsAntes.filter((s) => /^\s*(INSERT|UPDATE)/.test(s))).toEqual([]);
      expect(f.ordem.slice(0, 3)).toEqual(['rollback', 'gateway', 'commit']);
      expect(f.conta('FROM pedidos WHERE id = $1 AND cliente_id = $2 FOR UPDATE')).toBe(2);
    }
  });

  it('PIX recusa no Gateway sem gravar se o Pedido foi cancelado entre a T1 e a T2', async () => {
    const f = setup({ entreT1eT2: ({ pedido }) => (pedido.status = 'CANCELADO') });
    expect(await problema(f.chamar({ forma: 'PIX' }))).toMatchObject({ status: 409, codigo: 'TRANSICAO_INVALIDA' });
    expect(f.pagamentos()).toHaveLength(0);
    expect(f.conta('INSERT INTO idempotency_keys')).toBe(0);
  });

  it('cartão recusado com o Pedido cancelado entre a T1 e a T2: 409 sem gravar nada', async () => {
    const f = setup({ entreT1eT2: ({ pedido }) => (pedido.status = 'CANCELADO') });
    expect(await problema(f.chamar(cartao('4000000000000002')))).toMatchObject({ status: 409, codigo: 'TRANSICAO_INVALIDA' });
    expect(f.pagamentos()).toHaveLength(0);
    expect(f.outbox()).toEqual([]);
  });

  it('PIX de outra requisição gravado entre a T1 e a T2 é reaproveitado, sem segundo pendente (RN-PAG-05)', async () => {
    const outro = { id: '0190ffff-ffff-7fff-8fff-ffffffffffff', pedidoId, forma: 'PIX', status: 'PENDENTE', valorCentavos: '30000', parcelas: 1,
      cartaoBandeira: null, cartaoUltimos4: null, pixCopiaECola: 'sandbox_pix_outro', boletoLinhaDigitavel: null,
      expiraEm: new Date('2099-01-01T00:00:00Z'), motivoRecusa: null, aprovadoEm: null, criadoEm: new Date('2026-11-30T11:00:00Z') };
    const f = setup({ entreT1eT2: ({ pagamentos }) => void pagamentos.push(outro) });
    const r = await f.chamar({ forma: 'PIX' });
    expect(r).toMatchObject({ status: 201, corpo: { id: outro.id, pixCopiaECola: 'sandbox_pix_outro' } });
    expect(f.conta('INSERT INTO pagamentos')).toBe(0);
  });

  it('cartão aprovado com o Pedido cancelado entre a T1 e a T2: não paga o Pedido e estorna depois do commit (RN-PAG-08)', async () => {
    const aviso = jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
    const f = setup({ entreT1eT2: ({ pedido }) => (pedido.status = 'CANCELADO') });
    const r = await f.chamar(cartao('4242424242424242'));
    expect(r).toMatchObject({ status: 201, corpo: { status: 'APROVADO', cartaoUltimos4: '4242' } });
    expect(aviso).toHaveBeenCalledWith(expect.objectContaining({ evento: 'PAGAMENTO_APROVADO_PEDIDO_ENCERRADO', statusPedido: 'CANCELADO' }));
    expect(JSON.stringify(aviso.mock.calls)).not.toContain('4242424242424242');
    aviso.mockRestore();
    expect(f.pagamentos()).toEqual([expect.objectContaining({ status: 'APROVADO', duplicado_para_estorno: true })]);
    expect(f.conta('UPDATE pedidos')).toBe(0);
    expect(f.conta('INSERT INTO historico_pedido')).toBe(0);
    expect(f.estornos).toEqual([expect.objectContaining({ pagamentoId: r.corpo.id })]);
    // O Estorno é enviado ao Gateway só depois do commit, como no webhook.
    expect(f.ordem.slice(-2)).toEqual(['commit', 'enviar:0190abab-abab-7bab-8bab-abababababab']);
    expect(f.conta('INSERT INTO idempotency_keys')).toBe(1);
    const replay = await f.chamar(cartao('4242424242424242'));
    expect(replay.corpo).toEqual(r.corpo);
    expect(f.envio.enviar).toHaveBeenCalledTimes(1);
  });

  it('cartão aprovado com o Pedido normal não pede Estorno', async () => {
    const f = setup();
    await f.chamar(cartao('4242424242424242'));
    expect(f.pagamentos()).toEqual([expect.objectContaining({ duplicado_para_estorno: false })]);
    expect(f.estornos).toEqual([]);
    expect(f.envio.enviar).not.toHaveBeenCalled();
  });

  describe('uma tentativa por Pedido de cada vez (advisory lock de sessão da T1 ao fim da T2)', () => {
    /** Dispara outra requisição enquanto a primeira está no Gateway, com a trava de sessão do Pedido segura. */
    function concorrente(body: unknown, chave: string) {
      let segunda: Promise<unknown> | undefined;
      const f = setup({ entreT1eT2: () => void (segunda ??= f.chamar(body, chave).then((r) => r, (e: unknown) => e)) });
      return { f, segunda: () => segunda };
    }

    it('segunda tentativa do mesmo Pedido com outra chave responde 409 sem chamar o Gateway', async () => {
      const { f, segunda } = concorrente(cartao('5555555555554444'), chave2);
      const r = await f.chamar(cartao('4242424242424242'));
      expect(r.corpo).toMatchObject({ status: 'APROVADO', cartaoUltimos4: '4242' });
      const e = await segunda();
      expect(e).toBeInstanceOf(ProblemaException);
      expect(e).toMatchObject({ codigo: 'PAGAMENTO_PENDENTE_EXISTENTE' });
      expect((e as ProblemaException).getStatus()).toBe(409);
      expect(f.criarTentativa).toHaveBeenCalledTimes(1);
      expect(f.pagamentos()).toHaveLength(1);
      expect(f.travas.size).toBe(0);
      expect(f.liberadas).toHaveLength(2);
    });

    it('a mesma chave em andamento continua 409 IDEMPOTENCIA_EM_ANDAMENTO e, terminada, vira replay', async () => {
      const { f, segunda } = concorrente(cartao('4242424242424242'), chave1);
      const r = await f.chamar(cartao('4242424242424242'));
      expect(await segunda()).toMatchObject({ codigo: 'IDEMPOTENCIA_EM_ANDAMENTO' });
      expect((await f.chamar(cartao('4242424242424242'))).corpo).toEqual(r.corpo);
      expect(f.criarTentativa).toHaveBeenCalledTimes(1);
    });

    it('chave já concluída responde o replay mesmo com outra tentativa do Pedido em andamento', async () => {
      const f = setup({ pedido: { forma_pagamento: 'PIX' } });
      const pix = await f.chamar({ forma: 'PIX' });
      // Outra sessão segura a trava do Pedido: o replay vem da chave, sem validar nem chamar o Gateway.
      f.travas.set(`pedido:${clienteId}:${pedidoId}`, 999);
      const leiturasDoPedido = f.conta('FROM pedidos');
      expect((await f.chamar({ forma: 'PIX' })).corpo).toEqual(pix.corpo);
      const p = await problema(f.chamar({ forma: 'PIX' }, chave2));
      expect(p).toMatchObject({ status: 409, codigo: 'PAGAMENTO_PENDENTE_EXISTENTE' });
      expect(p.corpo).toContain('em andamento');
      expect(f.conta('FROM pedidos')).toBe(leiturasDoPedido);
      expect(f.criarTentativa).toHaveBeenCalledTimes(1);
    });

    it('solta a trava e devolve a conexão mesmo com timeout ou recusa de dados no Gateway', async () => {
      const f = setup();
      await problema(f.chamar(cartao('4000000000000069')));
      expect(f.travas.size).toBe(0);
      expect(f.liberadas).toHaveLength(1);
      await problema(f.chamar(cartao('4000000000009995', { validadeAno: 2026, validadeMes: 1 }), chave2));
      expect(f.travas.size).toBe(0);
      expect(f.liberadas).toHaveLength(2);
      expect(f.sqls().filter((s) => s.includes('pg_advisory_unlock_all'))).toHaveLength(2);
      // Liberada a trava, a repetição com a mesma chave aprova (TC-PAG-04).
      expect((await f.chamar(cartao('4000000000000069'))).corpo).toMatchObject({ status: 'APROVADO' });
    });

    it('trava por Cliente e Pedido, sem nunca tocar em pedidos de outro Cliente', async () => {
      const f = setup();
      await f.chamar({ forma: 'PIX' });
      const trava = f.query.mock.calls.find(([sql]) => sql.includes('pg_try_advisory_lock('));
      expect(trava?.[1]).toEqual([clienteId, chave1, pedidoId]);
    });
  });

  it('número completo e CVV não aparecem em nada persistido, respondido ou lançado', async () => {
    const numeros = ['4242424242424242', '4000000000000002', '4000000000000069', '4000000000009995'];
    const f = setup();
    await f.chamar(cartao('4000000000000002'), chave1);
    await problema(f.chamar(cartao('4000000000000069'), chave2));
    await f.chamar(cartao('4000000000000069'), chave2);
    const outro = setup();
    await outro.chamar(cartao('4242424242424242'));
    await problema(outro.chamar(cartao('4000000000009995', { validadeAno: 2026, validadeMes: 1 }), chave2));
    const tudo = JSON.stringify([f.persistido, outro.persistido], (_k, v: unknown) =>
      // O hash é coberto pelo replay abaixo; em hex ele poderia conter "7319" por acaso.
      (v as { type?: string })?.type === 'Buffer' ? '<hash>' : v instanceof Error ? `${v.name}:${v.message}` : v);
    for (const segredo of [...numeros, CVV]) expect(tudo).not.toContain(segredo);
    // Hash idempotente não depende do número completo nem do CVV: outro cartão com mesmos 4 últimos e validade é replay.
    const replay = await outro.chamar(cartao('5555555555554242', { cvv: '9999' }));
    expect(replay.corpo).toMatchObject({ status: 'APROVADO', cartaoUltimos4: '4242' });
    expect(outro.conta('INSERT INTO pagamentos')).toBe(1);
  });

  it('traduzirErroGateway devolve 409 PRAZO_PAGAMENTO_EXPIRADO se o prazo venceu e não menciona cartão para PIX/BOLETO (M8)', async () => {
    const agora = new Date('2026-12-01T12:00:00Z');
    const vencido = new Date('2026-12-01T11:59:59Z');
    const valido = new Date('2026-12-01T13:00:00Z');

    const capturar = (fn: () => never) => {
      try {
        fn();
      } catch (e) {
        expect(e).toBeInstanceOf(ProblemaException);
        const ex = e as ProblemaException;
        return { status: ex.getStatus(), codigo: ex.codigo, detail: (ex.getResponse() as { detail: string }).detail };
      }
      throw new Error('Deveria lançar');
    };

    expect(
      capturar(() =>
        traduzirErroGateway(new ErroGatewayPagamento('VALIDACAO_ENTRADA'), {
          forma: 'PIX',
          prazoPagamentoEm: vencido,
          agora,
        }),
      ),
    ).toMatchObject({ status: 409, codigo: 'PRAZO_PAGAMENTO_EXPIRADO' });

    expect(
      capturar(() =>
        traduzirErroGateway(new ErroGatewayPagamento('VALIDACAO_ENTRADA'), {
          forma: 'CARTAO_CREDITO',
          prazoPagamentoEm: vencido,
          agora,
        }),
      ),
    ).toMatchObject({ status: 409, codigo: 'PRAZO_PAGAMENTO_EXPIRADO' });

    for (const forma of ['PIX', 'BOLETO'] as const) {
      const r = capturar(() =>
        traduzirErroGateway(new ErroGatewayPagamento('VALIDACAO_ENTRADA'), {
          forma,
          prazoPagamentoEm: valido,
          agora,
        }),
      );
      expect(r).toMatchObject({ status: 400, codigo: 'VALIDACAO_ENTRADA' });
      expect(r.detail.toLowerCase()).not.toContain('cartão');
    }

    const rCartao = capturar(() =>
      traduzirErroGateway(new ErroGatewayPagamento('VALIDACAO_ENTRADA'), {
        forma: 'CARTAO_CREDITO',
        prazoPagamentoEm: valido,
        agora,
      }),
    );
    expect(rCartao).toMatchObject({ status: 400, codigo: 'VALIDACAO_ENTRADA' });
    expect(rCartao.detail).toContain('cartão');

    // Simula prazo expirando entre T1 e a chamada do Gateway para PIX
    const f = setup({ pedido: { forma_pagamento: 'PIX', no_prazo: true } });
    const respostaOrig = f.query.getMockImplementation()!;
    f.query.mockImplementation(async (sql, params, ...rest) => {
      const res = await (respostaOrig as (...a: unknown[]) => Promise<unknown[]>)(sql, params, ...rest);
      if (sql.includes('FROM pedidos') && Array.isArray(res) && res[0] && typeof res[0] === 'object') {
        return [{ ...(res[0] as Record<string, unknown>), prazo_pagamento_em: new Date('2020-01-01T00:00:00Z') }];
      }
      return res;
    });
    expect(await problema(f.chamar({ forma: 'PIX' }))).toMatchObject({
      status: 409,
      codigo: 'PRAZO_PAGAMENTO_EXPIRADO',
    });
  });
});
