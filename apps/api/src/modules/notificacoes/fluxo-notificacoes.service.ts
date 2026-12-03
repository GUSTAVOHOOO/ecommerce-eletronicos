import { Inject, Injectable, Logger, type OnModuleDestroy } from '@nestjs/common';
import type { components } from '@loja/contrato';
import { DataSource } from 'typeorm';
import { ProblemaException } from '../../common/errors/problema.exception.js';
import { BarramentoEventos, type EventoPublicado } from './barramento-eventos.js';
import { camposDoEvento, type LinhaOutbox } from './relay-outbox.job.js';

type EventoSseSaida = components['schemas']['EventoSseSaida'];

export const LIMITE_CONEXOES_SSE = 5; // D-52, por Usuário nesta instância (D-43)
export const HEARTBEAT_MS = 15_000;
const PAGINA = 500;
// D-45: só eventos publicados nas últimas 24 h; o filtro explícito cobre o atraso da limpeza do relay.
const REPLAY = `SELECT o.sequencia, o.tipo, o.agregado_tipo, o.agregado_id, o.payload, o.criado_em,
  n.id AS notificacao_id, n.titulo, n.texto FROM outbox_eventos o
  JOIN notificacoes n ON n.evento_id = o.id AND n.usuario_id = $1
  WHERE o.sequencia > $2 AND o.publicado_em > now() - interval '24 hours' ORDER BY o.sequencia LIMIT ${PAGINA}`;

type LinhaReplay = Omit<LinhaOutbox, 'id' | 'tentativas'> & { notificacao_id: string; titulo: string; texto: string };

/** Destino de um stream SSE; o controller traduz para a resposta HTTP. */
export interface SaidaSse {
  abrir(): void;
  escrever(quadro: string): void;
  fechar(): void;
}

/** Quadro SSE com `id`, `event` e `data` (JSON de EventoSseSaida, campo a campo: nada além do contrato). */
export function quadroSse(e: EventoSseSaida): string {
  const dados: EventoSseSaida = {
    sequencia: e.sequencia,
    tipo: e.tipo,
    pedidoId: e.pedidoId,
    numeroPedido: e.numeroPedido,
    statusNovo: e.statusNovo,
    produtoId: e.produtoId,
    ocorrenciaId: e.ocorrenciaId,
    notificacaoId: e.notificacaoId,
    titulo: e.titulo,
    texto: e.texto,
    criadoEm: e.criadoEm,
  };
  return `id: ${e.sequencia}\nevent: ${e.tipo}\ndata: ${JSON.stringify(dados)}\n\n`;
}

/** Só dígitos e dentro da faixa segura de inteiro; inválido é ignorado (sem replay). */
export function ultimoEventoValido(cabecalho: string | undefined): string | null {
  return cabecalho !== undefined && /^[0-9]{1,15}$/.test(cabecalho) ? String(Number(cabecalho)) : null;
}

/** Fluxo SSE do Usuário (UC-SIS-04, ADR-0006): replay por Last-Event-ID emendado ao vivo do barramento. */
@Injectable()
export class FluxoNotificacoesService implements OnModuleDestroy {
  private readonly conexoes = new Map<string, number>();
  private readonly encerradoresAtivos = new Set<() => void>();
  private readonly logger = new Logger(FluxoNotificacoesService.name);

  constructor(
    @Inject(DataSource) private readonly banco: DataSource,
    @Inject(BarramentoEventos) private readonly barramento: BarramentoEventos,
  ) {}

  onModuleDestroy(): void {
    for (const fechar of [...this.encerradoresAtivos]) {
      fechar();
    }
  }

  /** Abre a conexão (429 antes de abrir se exceder o limite) e devolve o encerramento idempotente. */
  conectar(usuarioId: string, lastEventId: string | undefined, saida: SaidaSse): () => void {
    const abertas = this.conexoes.get(usuarioId) ?? 0;
    if (abertas >= LIMITE_CONEXOES_SSE)
      throw new ProblemaException({
        status: 429,
        codigo: 'LIMITE_CONEXOES_SSE',
        title: 'Limite de conexões em tempo real excedido',
        detail: `Cada Usuário pode manter até ${LIMITE_CONEXOES_SSE} conexões simultâneas. Feche outra aba e tente novamente.`,
      });
    this.conexoes.set(usuarioId, abertas + 1);

    let fechado = false;
    const desde = ultimoEventoValido(lastEventId);
    let pendentes: EventoSseSaida[] | null = desde === null ? null : [];
    const enviadosNoReplay = new Set<number>();
    const enviar = (e: EventoSseSaida) => {
      if (fechado) return;
      saida.escrever(quadroSse(e));
    };

    saida.abrir();
    // Assina ANTES de ler o replay: o que chegar durante a leitura fica pendente e só pula o que já saiu no replay.
    const assinatura = this.barramento.eventos$.subscribe((evento) => {
      const meu = paraUsuario(evento, usuarioId);
      if (meu && pendentes) pendentes.push(meu);
      else if (meu) enviar(meu);
    });
    const batimento = setInterval(() => {
      if (!fechado) saida.escrever(': ping\n\n');
    }, HEARTBEAT_MS);
    batimento.unref();

    const encerrar = () => {
      if (fechado) return;
      fechado = true;
      this.encerradoresAtivos.delete(fecharNoShutdown);
      assinatura.unsubscribe();
      clearInterval(batimento);
      const restantes = (this.conexoes.get(usuarioId) ?? 1) - 1;
      if (restantes > 0) this.conexoes.set(usuarioId, restantes);
      else this.conexoes.delete(usuarioId);
    };

    const fecharNoShutdown = () => {
      encerrar();
      saida.fechar();
    };
    this.encerradoresAtivos.add(fecharNoShutdown);

    if (desde !== null)
      this.reproduzir(
        usuarioId,
        desde,
        (e) => {
          if (fechado) return;
          enviadosNoReplay.add(e.sequencia);
          enviar(e);
        },
        () => fechado,
      ).then(
        () => {
          const fila = pendentes ?? [];
          pendentes = null;
          for (const e of fila) {
            if (!enviadosNoReplay.has(e.sequencia)) enviar(e);
          }
          enviadosNoReplay.clear();
        },
        (erro: unknown) => {
          this.logger.error(`Falha no replay do SSE: ${erro instanceof Error ? erro.message : 'erro desconhecido'}`);
          encerrar();
          saida.fechar(); // o cliente reconecta com o mesmo Last-Event-ID: nada se perde
        },
      );
    return encerrar;
  }

  private async reproduzir(usuarioId: string, desde: string, enviar: (e: EventoSseSaida) => void, fechado: () => boolean) {
    let cursor = desde;
    for (;;) {
      const linhas = (await this.banco.query(REPLAY, [usuarioId, cursor])) as LinhaReplay[];
      for (const l of linhas)
        enviar({ ...camposDoEvento(l), notificacaoId: l.notificacao_id, titulo: l.titulo, texto: l.texto });
      if (linhas.length < PAGINA || fechado()) return;
      cursor = String(linhas[linhas.length - 1]!.sequencia);
    }
  }
}

function paraUsuario(evento: EventoPublicado, usuarioId: string): EventoSseSaida | null {
  const d = evento.destinatarios.find((x) => x.usuarioId === usuarioId);
  if (!d) return null;
  const { destinatarios: _todos, ...campos } = evento;
  return { ...campos, notificacaoId: d.notificacaoId, titulo: d.titulo, texto: d.texto };
}
