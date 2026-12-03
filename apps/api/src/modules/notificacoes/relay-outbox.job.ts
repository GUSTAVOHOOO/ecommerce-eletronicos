import { Inject, Injectable, Logger, type OnModuleDestroy, type OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { DataSource, type EntityManager } from 'typeorm';
import type { ApiEnv } from '../../config/env.js';
import { BarramentoEventos, type DestinatarioEvento, type EventoPublicado } from './barramento-eventos.js';
import { regrasDoEvento, type RegraNotificacao, type TipoEventoOutbox } from './regras-notificacao.js';

const INTERVALO_MS = 1000; // D-60
const LIMPEZA_MS = 60_000;
/** Teto de falhas: o evento envenenado fica parado para análise e não trava a fila (RNF-DES-04). */
export const MAX_TENTATIVAS_OUTBOX = 10;

// O filtro extra em `tentativas` mantém o índice parcial ix_outbox_pendentes (publicado_em IS NULL).
const PENDENTES = `SELECT id, sequencia, tipo, agregado_tipo, agregado_id, payload, tentativas, criado_em FROM outbox_eventos
  WHERE publicado_em IS NULL AND tentativas < $1 ORDER BY sequencia LIMIT 50 FOR UPDATE SKIP LOCKED`;
const INSERIR = `INSERT INTO notificacoes (evento_id, tipo, titulo, texto, pedido_id, produto_id, ocorrencia_id, usuario_id)
  SELECT $1::uuid, $2::text, $3::text, $4::text, $5::uuid, $6::uuid, $7::uuid, `;
const ORIGEM_CLIENTE = 'p.cliente_id FROM pedidos p WHERE p.id = $5::uuid';
const ORIGEM_PAPEL = 'u.id FROM usuarios u WHERE u.papel = $8::papel_usuario AND u.ativo';
const SEM_DUPLICAR = ' ON CONFLICT (evento_id, usuario_id) DO NOTHING RETURNING id, usuario_id AS "usuarioId"';
// D-45: o Last-Event-ID só precisa dos eventos publicados nas últimas 24 h.
const RETENCAO = `DELETE FROM outbox_eventos WHERE id IN (SELECT id FROM outbox_eventos
  WHERE publicado_em < now() - interval '24 hours' ORDER BY sequencia LIMIT 1000 FOR UPDATE SKIP LOCKED)`;

export interface LinhaOutbox {
  id: string;
  sequencia: string | number;
  tipo: TipoEventoOutbox;
  agregado_tipo: 'PEDIDO' | 'PRODUTO' | 'OCORRENCIA';
  agregado_id: string;
  payload: Record<string, unknown>;
  tentativas: number;
  criado_em: Date | string;
}

/** Campos de `EventoSseSaida` comuns a todos os destinatários; o relay e o replay do SSE usam o mesmo mapeamento. */
export function camposDoEvento(linha: Omit<LinhaOutbox, 'id' | 'tentativas'>): Omit<EventoPublicado, 'destinatarios'> {
  const { payload } = linha;
  const agregado = (tipo: LinhaOutbox['agregado_tipo']) => (linha.agregado_tipo === tipo ? linha.agregado_id : null);
  const pedidoId = agregado('PEDIDO') ?? (typeof payload.pedidoId === 'string' ? payload.pedidoId : null);
  return {
    sequencia: Number(linha.sequencia),
    tipo: linha.tipo,
    pedidoId,
    numeroPedido: typeof payload.numeroPedido === 'number' ? payload.numeroPedido : null,
    statusNovo: (payload.statusNovo as EventoPublicado['statusNovo']) ?? null,
    produtoId: agregado('PRODUTO'),
    ocorrenciaId: agregado('OCORRENCIA'),
    criadoEm: new Date(linha.criado_em).toISOString(),
  };
}

const mensagem = (erro: unknown) => (erro instanceof Error ? erro.message : 'erro desconhecido').slice(0, 300);

/** Relay do outbox (UC-SIS-04, ADR-0008): cria as Notificações, marca publicado e entrega ao SSE após o COMMIT. */
@Injectable()
export class RelayOutboxJob implements OnModuleInit, OnModuleDestroy {
  private timer?: ReturnType<typeof setInterval>;
  private executando = false;
  private ultimaLimpeza = 0;
  private readonly logger = new Logger(RelayOutboxJob.name);

  constructor(
    @Inject(DataSource) private readonly banco: DataSource,
    @Inject(BarramentoEventos) private readonly barramento: BarramentoEventos,
    @Inject(ConfigService) private readonly config: ConfigService<ApiEnv, true>,
  ) {}

  onModuleInit() {
    if (!this.config.get('JOBS_HABILITADOS', { infer: true })) return;
    void this.executar();
    this.timer = setInterval(() => {
      void this.executar();
    }, INTERVALO_MS);
    this.timer.unref();
  }

  onModuleDestroy() {
    if (this.timer) clearInterval(this.timer);
  }

  /** Um disparo do relógio; a trava impede dois lotes simultâneos nesta instância. */
  async executar(): Promise<void> {
    if (this.executando) return;
    this.executando = true;
    try {
      await this.processarLote();
    } catch (erro: unknown) {
      this.logger.error(`Falha no lote do relay do outbox: ${mensagem(erro)}`);
    }
    try {
      if (Date.now() - this.ultimaLimpeza < LIMPEZA_MS) return;
      this.ultimaLimpeza = Date.now();
      await this.banco.transaction('READ COMMITTED', (m) => m.query(RETENCAO));
    } catch (erro: unknown) {
      this.logger.error(`Falha na retenção do outbox: ${mensagem(erro)}`);
    } finally {
      this.executando = false;
    }
  }

  /** Processa até 50 eventos pendentes; publica no barramento só depois do COMMIT. */
  async processarLote(): Promise<number> {
    const publicados = await this.banco.transaction('READ COMMITTED', async (m) => {
      const linhas = (await m.query(PENDENTES, [MAX_TENTATIVAS_OUTBOX])) as LinhaOutbox[];
      const prontos: EventoPublicado[] = [];
      for (const linha of linhas) {
        const evento = await this.processarEvento(m, linha);
        if (evento) prontos.push(evento);
      }
      return prontos;
    });
    for (const evento of publicados) this.barramento.publicar(evento);
    return publicados.length;
  }

  private async processarEvento(m: EntityManager, linha: LinhaOutbox): Promise<EventoPublicado | null> {
    await m.query('SAVEPOINT relay_evento');
    try {
      const regras = regrasDoEvento({ tipo: linha.tipo, agregadoId: linha.agregado_id, payload: linha.payload });
      if (!regras.length) this.logger.debug(`Evento ${linha.tipo} sem Notificação no Marco 2 (seq ${String(linha.sequencia)})`);
      const destinatarios: DestinatarioEvento[] = [];
      for (const regra of regras) destinatarios.push(...(await this.notificar(m, linha.id, regra)));
      await m.query('UPDATE outbox_eventos SET publicado_em = now() WHERE id = $1', [linha.id]);
      await m.query('RELEASE SAVEPOINT relay_evento');
      return { ...camposDoEvento(linha), destinatarios };
    } catch (erro: unknown) {
      // Primeiro desfaz o evento; só então a transação aceita registrar a falha.
      await m.query('ROLLBACK TO SAVEPOINT relay_evento');
      const falha = 'UPDATE outbox_eventos SET tentativas = tentativas + 1, ultimo_erro = $2 WHERE id = $1';
      await m.query(falha, [linha.id, mensagem(erro)]);
      this.logger.warn({ evento: 'RELAY_OUTBOX_FALHA', eventoId: linha.id, tipo: linha.tipo, erro: mensagem(erro) });
      // A linha está travada (FOR UPDATE): esta é a única vez que o evento atinge o teto. Sem payload no log.
      const tentativas = Number(linha.tentativas) + 1;
      if (tentativas >= MAX_TENTATIVAS_OUTBOX)
        this.logger.error({ evento: 'RELAY_OUTBOX_TETO', eventoId: linha.id, sequencia: String(linha.sequencia), tipo: linha.tipo, tentativas });
      return null;
    }
  }

  private async notificar(m: EntityManager, eventoId: string, r: RegraNotificacao): Promise<DestinatarioEvento[]> {
    const base = [eventoId, r.tipo, r.titulo, r.texto, r.pedidoId, r.produtoId, r.ocorrenciaId];
    const criadas = (await (r.alvo === 'CLIENTE_DO_PEDIDO'
      ? m.query(INSERIR + ORIGEM_CLIENTE + SEM_DUPLICAR, base)
      : m.query(INSERIR + ORIGEM_PAPEL + SEM_DUPLICAR, [...base, r.alvo]))) as Array<{ id: string; usuarioId: string }>;
    return criadas.map((c) => ({ usuarioId: c.usuarioId, notificacaoId: c.id, titulo: r.titulo, texto: r.texto }));
  }
}
