/**
 * Apoio dos e2e do outbox e do SSE (M2-BE-06). Não é um spec.
 *
 * - `ClienteSse`: GET /v1/notificacoes/stream com `node:http`, leitura incremental do corpo
 *   e um parser mínimo de SSE (id/event/data; comentários como `: ping` são ignorados).
 *   Toda conexão aberta fica registrada: `fecharTodas()` deve rodar ANTES do `app.close()`,
 *   senão o servidor espera o stream infinito e o teardown trava (achado da Q2).
 * - Outbox: inserção de eventos por SQL e drenagem do relay. O relay e o banco são
 *   compartilhados: os testes só fazem asserções sobre os próprios ids.
 */
import http from 'node:http';
import type { DataSource } from 'typeorm';
import type { RelayOutboxJob } from '../src/modules/notificacoes/relay-outbox.job.js';

export interface EventoSse {
  id: string | null;
  evento: string | null;
  dados: Record<string, unknown>;
}

/** Uma conexão SSE: 200 com eventos acumulados, ou o status e o corpo (Problem Details) da recusa. */
export class ConexaoSse {
  readonly eventos: EventoSse[] = [];
  private pendente = '';
  private readonly ouvintes = new Set<() => void>();

  constructor(
    readonly status: number,
    readonly corpo: Record<string, unknown> | null,
    private readonly encerrar: () => void,
  ) {}

  /** Trecho do corpo: um quadro pode vir partido em vários trechos e um trecho pode ter vários quadros. */
  receber(trecho: string): void {
    this.pendente += trecho.replace(/\r\n?/g, '\n');
    let fim = this.pendente.indexOf('\n\n');
    while (fim >= 0) {
      const quadro = this.pendente.slice(0, fim);
      this.pendente = this.pendente.slice(fim + 2);
      const evento = lerQuadro(quadro);
      if (evento) this.eventos.push(evento);
      fim = this.pendente.indexOf('\n\n');
    }
    for (const ouvinte of [...this.ouvintes]) ouvinte();
  }

  /** Espera até a condição valer para os eventos recebidos; falha com os ids vistos se o tempo acabar. */
  aguardar(condicao: (eventos: EventoSse[]) => boolean, limiteMs = 5000): Promise<EventoSse[]> {
    if (condicao(this.eventos)) return Promise.resolve(this.eventos);
    return new Promise((resolve, reject) => {
      const verificar = () => {
        if (!condicao(this.eventos)) return;
        clearTimeout(relogio);
        this.ouvintes.delete(verificar);
        resolve(this.eventos);
      };
      const relogio = setTimeout(() => {
        this.ouvintes.delete(verificar);
        const vistos = this.eventos.map((e) => e.id).join(',');
        reject(new Error(`SSE: condição não atingida em ${limiteMs} ms (ids recebidos: ${vistos})`));
      }, limiteMs);
      this.ouvintes.add(verificar);
    });
  }

  fechar(): void {
    this.encerrar();
  }
}

function lerQuadro(quadro: string): EventoSse | null {
  let id: string | null = null;
  let evento: string | null = null;
  const dados: string[] = [];
  for (const linha of quadro.split('\n')) {
    if (!linha || linha.startsWith(':')) continue;
    const separador = linha.indexOf(':');
    const campo = separador < 0 ? linha : linha.slice(0, separador);
    const valor = separador < 0 ? '' : linha.slice(separador + 1).replace(/^ /, '');
    if (campo === 'id') id = valor;
    else if (campo === 'event') evento = valor;
    else if (campo === 'data') dados.push(valor);
  }
  if (!dados.length) return null;
  return { id, evento, dados: JSON.parse(dados.join('\n')) as Record<string, unknown> };
}

export class ClienteSse {
  private readonly abertas = new Set<http.ClientRequest>();

  constructor(private readonly porta: () => number) {}

  /** Abre o stream e resolve na resposta: 200 (stream aberto) ou a recusa com o corpo lido. */
  abrir(auth: string, lastEventId?: string): Promise<ConexaoSse> {
    const headers: Record<string, string> = { Authorization: auth, Accept: 'text/event-stream' };
    if (lastEventId !== undefined) headers['Last-Event-ID'] = lastEventId;
    return new Promise((resolve, reject) => {
      let respondeu = false;
      const req = http.get({
        host: '127.0.0.1',
        port: this.porta(),
        path: '/v1/notificacoes/stream',
        headers,
        agent: false,
      });
      this.abertas.add(req);
      const encerrar = () => {
        this.abertas.delete(req);
        req.destroy();
      };
      // O destroy do cliente emite erro (socket hang up / aborted): esperado depois da resposta.
      req.on('error', (erro) => {
        if (!respondeu) {
          this.abertas.delete(req);
          reject(erro);
        }
      });
      req.on('response', (res) => {
        respondeu = true;
        res.on('error', () => undefined);
        res.setEncoding('utf8');
        const status = res.statusCode ?? 0;
        if (status !== 200) {
          let corpo = '';
          res.on('data', (trecho: string) => {
            corpo += trecho;
          });
          res.on('end', () => {
            this.abertas.delete(req);
            resolve(new ConexaoSse(status, corpo ? (JSON.parse(corpo) as Record<string, unknown>) : null, encerrar));
          });
          return;
        }
        const conexao = new ConexaoSse(status, null, encerrar);
        res.on('data', (trecho: string) => conexao.receber(trecho));
        resolve(conexao);
      });
    });
  }

  /** Aborta todas as conexões ainda abertas (chamar antes de fechar o app). */
  fecharTodas(): void {
    for (const req of [...this.abertas]) req.destroy();
    this.abertas.clear();
  }
}

export interface EventoOutboxTeste {
  id: string;
  sequencia: number;
}

/** Evento pendente no outbox, como os serviços gravam (o relay ainda não o viu). */
export async function inserirEventoOutbox(
  banco: DataSource,
  tipo: string,
  agregadoTipo: 'PEDIDO' | 'PRODUTO' | 'OCORRENCIA',
  agregadoId: string,
  payload: Record<string, unknown>,
): Promise<EventoOutboxTeste> {
  const [linha] = (await banco.query(
    'INSERT INTO outbox_eventos (tipo, agregado_tipo, agregado_id, payload) VALUES ($1, $2, $3, $4::jsonb) RETURNING id, sequencia',
    [tipo, agregadoTipo, agregadoId, JSON.stringify(payload)],
  )) as Array<{ id: string; sequencia: string | number }>;
  return { id: linha!.id, sequencia: Number(linha!.sequencia) };
}

/** Quantos dos eventos indicados ainda estão sem `publicado_em`. */
export async function pendentesDe(banco: DataSource, ids: string[]): Promise<number> {
  const [linha] = (await banco.query(
    'SELECT count(*) AS n FROM outbox_eventos WHERE id = ANY($1::uuid[]) AND publicado_em IS NULL',
    [ids],
  )) as Array<{ n: string }>;
  return Number(linha!.n);
}

/**
 * Publica o que estiver pendente no banco compartilhado (sobras de outras suítes e rodadas),
 * para que o teste seguinte meça só os próprios eventos. Para quando um lote não publica nada.
 */
export async function drenarOutbox(relay: RelayOutboxJob, maxRodadas = 200): Promise<void> {
  for (let rodada = 0; rodada < maxRodadas; rodada++) {
    if ((await relay.processarLote()) === 0) return;
  }
  throw new Error(`Outbox não drenou em ${maxRodadas} lotes`);
}

export const esperar = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));
