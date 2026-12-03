import { EventEmitter } from 'node:events';
import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals';
import { Logger } from '@nestjs/common';
import type { Request, Response } from 'express';
import type { DataSource } from 'typeorm';
import type { SessaoAutenticada } from '../../common/auth/acesso.js';
import { ProblemaException } from '../../common/errors/problema.exception.js';
import { BarramentoEventos, type EventoPublicado } from './barramento-eventos.js';
import { FluxoNotificacoesController } from './fluxo-notificacoes.controller.js';
import { FluxoNotificacoesService } from './fluxo-notificacoes.service.js';

const EU = 'usuario-eu';
const OUTRO = 'usuario-outro';
const CRIADO = '2026-11-30T12:00:00.000Z';

const vivo = (sequencia: number, destinatarios = [EU]): EventoPublicado => ({
  sequencia,
  tipo: 'PEDIDO_STATUS_ALTERADO',
  pedidoId: 'pedido-1',
  numeroPedido: 100042,
  statusNovo: 'PAGO',
  produtoId: null,
  ocorrenciaId: null,
  criadoEm: CRIADO,
  destinatarios: destinatarios.map((usuarioId) => ({
    usuarioId,
    notificacaoId: `not-${sequencia}-${usuarioId}`,
    titulo: `Titulo ${usuarioId}`,
    texto: `Texto ${usuarioId}`,
  })),
});

const linhaReplay = (sequencia: number) => ({
  sequencia: String(sequencia),
  tipo: 'PEDIDO_STATUS_ALTERADO',
  agregado_tipo: 'PEDIDO',
  agregado_id: 'pedido-1',
  payload: { numeroPedido: 100042, statusNovo: 'PAGO', segredoInterno: 'nao-vaza' },
  criado_em: new Date(CRIADO),
  notificacao_id: `not-${sequencia}-${EU}`,
  titulo: `Titulo ${EU}`,
  texto: `Texto ${EU}`,
});

type Linha = ReturnType<typeof linhaReplay>;
const conexoesAbertas: EventEmitter[] = [];

function fixture(opcoes: { replay?: (params: unknown[]) => Promise<Linha[]> } = {}) {
  const barramento = new BarramentoEventos();
  const query = jest.fn(async (_sql: string, params: unknown[] = []) => (opcoes.replay ? opcoes.replay(params) : []));
  const servico = new FluxoNotificacoesService({ query } as unknown as DataSource, barramento);
  const controller = new FluxoNotificacoesController(servico);
  const abrir = (usuarioId = EU, lastEventId?: string) => {
    const req = new EventEmitter();
    const res = Object.assign(new EventEmitter(), {
      status: jest.fn((_codigo: number) => undefined),
      setHeader: jest.fn((_nome: string, _valor: string) => undefined),
      flushHeaders: jest.fn(),
      write: jest.fn((_quadro: string) => true),
      end: jest.fn(),
    });
    const sessao = { usuarioId, sessaoId: 's', papel: 'CLIENTE', trocaSenhaObrigatoria: false } as SessaoAutenticada;
    controller.assinar(sessao, lastEventId, req as unknown as Request, res as unknown as Response);
    conexoesAbertas.push(res);
    const escritos = () => res.write.mock.calls.map((c) => String(c[0]));
    const ids = () => escritos().flatMap((t) => /^id: (\d+)/.exec(t)?.[1] ?? []).map(Number);
    return { req, res, escritos, ids };
  };
  return { barramento, query, abrir, controller, servico };
}

const aguardarReplay = () => new Promise((resolve) => setImmediate(resolve));

beforeEach(() => {
  jest.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
});
afterEach(() => {
  conexoesAbertas.splice(0).forEach((res) => res.emit('close'));
  jest.useRealTimers();
  jest.restoreAllMocks();
});

describe('fluxo SSE de Notificações (UC-SIS-04, ADR-0006, D-45, D-52)', () => {
  it('abre com os cabeçalhos de SSE e envia id/event/data no formato de EventoSseSaida', async () => {
    const f = fixture();
    const c = f.abrir();
    await aguardarReplay();
    expect(c.res.status).toHaveBeenCalledWith(200);
    expect(c.res.setHeader).toHaveBeenCalledWith('Content-Type', 'text/event-stream; charset=utf-8');
    expect(c.res.setHeader).toHaveBeenCalledWith('Cache-Control', 'no-cache, no-transform');
    expect(c.res.setHeader).toHaveBeenCalledWith('X-Accel-Buffering', 'no');
    expect(c.res.setHeader).toHaveBeenCalledWith('Connection', 'keep-alive');
    expect(c.res.flushHeaders).toHaveBeenCalled();

    f.barramento.publicar(vivo(42));
    const dados = {
      sequencia: 42,
      tipo: 'PEDIDO_STATUS_ALTERADO',
      pedidoId: 'pedido-1',
      numeroPedido: 100042,
      statusNovo: 'PAGO',
      produtoId: null,
      ocorrenciaId: null,
      notificacaoId: `not-42-${EU}`,
      titulo: `Titulo ${EU}`,
      texto: `Texto ${EU}`,
      criadoEm: CRIADO,
    };
    expect(c.escritos()).toEqual([`id: 42\nevent: PEDIDO_STATUS_ALTERADO\ndata: ${JSON.stringify(dados)}\n\n`]);
  });

  it('entrega só eventos do Usuário da conexão, com a Notificação dele e sem a lista de destinatários', async () => {
    const f = fixture();
    const c = f.abrir();
    await aguardarReplay();
    f.barramento.publicar(vivo(1, [OUTRO]));
    f.barramento.publicar(vivo(2, [OUTRO, EU]));
    expect(c.ids()).toEqual([2]);
    const texto = c.escritos().join('');
    expect(texto).not.toContain(OUTRO);
    expect(texto).not.toContain('destinatarios');
  });

  it('sem Last-Event-ID válido não consulta replay', async () => {
    const f = fixture();
    f.abrir(EU, undefined);
    f.abrir(EU, 'abc');
    f.abrir(EU, '1'.repeat(20));
    await aguardarReplay();
    expect(f.query).not.toHaveBeenCalled();
  });

  it('reenvia em ordem os eventos do Usuário após o Last-Event-ID, dentro de 24 h, sem payload bruto', async () => {
    const f = fixture({ replay: async () => [linhaReplay(11), linhaReplay(12)] });
    const c = f.abrir(EU, '10');
    await aguardarReplay();
    const [sql, params] = f.query.mock.calls[0]!;
    expect(params).toEqual([EU, '10']);
    expect(sql).toContain('n.usuario_id = $1');
    expect(sql).toContain('o.sequencia > $2');
    expect(sql).toContain("interval '24 hours'");
    expect(sql).toContain('ORDER BY o.sequencia');
    expect(c.ids()).toEqual([11, 12]);
    expect(c.escritos().join('')).not.toContain('segredoInterno');
    expect(JSON.parse(c.escritos()[0]!.split('data: ')[1]!)).toMatchObject({ notificacaoId: `not-11-${EU}`, pedidoId: 'pedido-1' });
  });

  it('emenda replay -> vivo sem duplicar nem perder: assina antes de ler e descarta o que já foi enviado', async () => {
    const f = fixture({
      replay: async () => {
        // Eventos publicados pelo relay enquanto o replay lê o banco.
        f.barramento.publicar(vivo(12));
        f.barramento.publicar(vivo(13));
        return [linhaReplay(11), linhaReplay(12)];
      },
    });
    const c = f.abrir(EU, '10');
    await aguardarReplay();
    f.barramento.publicar(vivo(14));
    expect(c.ids()).toEqual([11, 12, 13, 14]);
  });

  it('na emenda replay -> vivo entrega evento fora de ordem com sequência menor sem perder e sem duplicar (M5)', async () => {
    const f = fixture({
      replay: async () => {
        // Sequência 11 comitou depois da leitura do replay que só viu a 12; 12 também veio no barramento.
        f.barramento.publicar(vivo(12));
        f.barramento.publicar(vivo(11));
        f.barramento.publicar(vivo(13));
        return [linhaReplay(12)];
      },
    });
    const c = f.abrir(EU, '10');
    await aguardarReplay();
    f.barramento.publicar(vivo(14));
    expect(c.ids()).toEqual([12, 11, 13, 14]);
  });

  it('no vivo entrega tudo na ordem de chegada, mesmo com sequência fora da ordem de COMMIT', async () => {
    const f = fixture({ replay: async () => [linhaReplay(11)] });
    const semReplay = f.abrir();
    const comReplay = f.abrir(EU, '10');
    await aguardarReplay();
    f.barramento.publicar(vivo(13));
    f.barramento.publicar(vivo(12));
    expect(semReplay.ids()).toEqual([13, 12]);
    expect(comReplay.ids()).toEqual([11, 13, 12]);
  });

  it('pagina o replay por sequência até esgotar', async () => {
    const pagina = (de: number, n: number) => Array.from({ length: n }, (_, i) => linhaReplay(de + i));
    const f = fixture({ replay: async (p) => (p[1] === '0' ? pagina(1, 500) : pagina(501, 2)) });
    const c = f.abrir(EU, '0');
    await aguardarReplay();
    expect(f.query.mock.calls.map((x) => x[1]?.[1])).toEqual(['0', '500']);
    expect(c.ids()).toHaveLength(502);
  });

  it('falha no replay encerra o stream para o cliente reconectar com o mesmo Last-Event-ID', async () => {
    const f = fixture({ replay: () => Promise.reject(new Error('banco fora')) });
    const c = f.abrir(EU, '10');
    await aguardarReplay();
    expect(c.res.end).toHaveBeenCalled();
    c.res.emit('close');
    f.barramento.publicar(vivo(11));
    expect(c.ids()).toEqual([]);
  });

  it('limita 5 conexões por Usuário: a 6a recebe 429 antes de abrir; fechar libera a vaga', async () => {
    const f = fixture();
    const abertas = Array.from({ length: 5 }, () => f.abrir());
    let erro: unknown;
    try {
      f.abrir();
    } catch (e) {
      erro = e;
    }
    expect(erro).toBeInstanceOf(ProblemaException);
    expect((erro as ProblemaException).getStatus()).toBe(429);
    expect((erro as ProblemaException).codigo).toBe('LIMITE_CONEXOES_SSE');
    expect(() => f.abrir(OUTRO)).not.toThrow();

    abertas[0]!.req.emit('close');
    abertas[0]!.res.emit('close'); // os dois eventos de fechamento contam uma vez só
    expect(() => f.abrir()).not.toThrow();
    expect(() => f.abrir()).toThrow(ProblemaException);
    await aguardarReplay();
  });

  it('a 6a conexão não escreve nada nem altera cabeçalhos', () => {
    const f = fixture();
    for (let i = 0; i < 5; i++) f.abrir();
    const res = { status: jest.fn(), setHeader: jest.fn(), flushHeaders: jest.fn(), write: jest.fn(), on: jest.fn() };
    const sessao = { usuarioId: EU } as SessaoAutenticada;
    const assinar = () => f.controller.assinar(sessao, undefined, new EventEmitter() as unknown as Request, res as unknown as Response);
    expect(assinar).toThrow(ProblemaException);
    expect(res.status).not.toHaveBeenCalled();
    expect(res.setHeader).not.toHaveBeenCalled();
    expect(res.flushHeaders).not.toHaveBeenCalled();
    expect(res.write).not.toHaveBeenCalled();
  });

  it('envia heartbeat a cada 15 s e, ao fechar, não vaza assinatura nem timer', async () => {
    jest.useFakeTimers();
    const f = fixture();
    const c = f.abrir();
    await jest.advanceTimersByTimeAsync(14_999);
    expect(c.escritos()).toEqual([]);
    await jest.advanceTimersByTimeAsync(1);
    expect(c.escritos()).toEqual([': ping\n\n']);
    await jest.advanceTimersByTimeAsync(15_000);
    expect(c.escritos()).toHaveLength(2);

    c.req.emit('close');
    expect(jest.getTimerCount()).toBe(0);
    f.barramento.publicar(vivo(50));
    await jest.advanceTimersByTimeAsync(60_000);
    expect(c.escritos()).toHaveLength(2);
  });

  it('encerra todas as conexões SSE abertas no shutdown gracioso via onModuleDestroy (B9)', async () => {
    jest.useFakeTimers();
    const f = fixture();
    const c1 = f.abrir(EU);
    const c2 = f.abrir(OUTRO);
    f.servico.onModuleDestroy();
    expect(c1.res.end).toHaveBeenCalledTimes(1);
    expect(c2.res.end).toHaveBeenCalledTimes(1);
    expect(jest.getTimerCount()).toBe(0);
    f.barramento.publicar(vivo(99, [EU, OUTRO]));
    expect(c1.escritos()).toEqual([]);
    expect(c2.escritos()).toEqual([]);
    // Vagas liberadas: pode abrir 5 conexões novamente se necessário
    const novas = Array.from({ length: 5 }, () => f.abrir(EU));
    expect(novas).toHaveLength(5);
    f.servico.onModuleDestroy();
  });
});
