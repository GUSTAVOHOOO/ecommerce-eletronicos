import { Inject, Injectable, Logger, type OnModuleDestroy, type OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { DataSource, type EntityManager } from 'typeorm';
import type { ApiEnv } from '../../config/env.js';
import { ErroGatewayPagamento, GATEWAY_PAGAMENTO } from './gateway-pagamento.js';
import type { EntradaEstornoGateway, GatewayPagamento } from './gateway-pagamento.js';

const LOTE = 50;
const INTERVALO_MS = 60_000;
/**
 * Espera pelo webhook de um Estorno aceito. O simulador emite ~200 ms após o aceite; se chegar antes
 * do commit da referência nova, não a encontra e se perde. Passado o prazo, reenvia com o mesmo id (D-57).
 */
const ESPERA_WEBHOOK_ESTORNO = '2 minutes';
/** Falhou, não aceito pelo Gateway, ou aceito sem webhook dentro da espera (D-46, D-57). */
const PENDENTE_DE_ENVIO = `(e.status = 'FALHOU' OR (e.status = 'SOLICITADO' AND (e.referencia_externa IS NULL OR e.atualizado_em < now() - interval '${ESPERA_WEBHOOK_ESTORNO}')))`;

type EstornoParaEnvio = Pick<EntradaEstornoGateway, 'forma'> & { id: string; pagamento_id: string; valor_centavos: string; referencia_pagamento: string };

/**
 * UC-SIS-03 passo 3 e extensão 3a: envia ao Gateway os Estornos pendentes ou com falha, a cada
 * minuto e sem limite de tentativas, sempre com o mesmo `estorno.id` como chave (D-57, ADR-0007).
 * O `SKIP LOCKED` deixa várias instâncias rodarem juntas sem enviar o mesmo Estorno duas vezes.
 */
@Injectable()
export class EnvioEstornosJob implements OnModuleInit, OnModuleDestroy {
  private timer?: ReturnType<typeof setInterval>;
  private executando = false;
  private readonly logger = new Logger(EnvioEstornosJob.name);

  constructor(
    @Inject(DataSource) private readonly banco: DataSource,
    @Inject(ConfigService) private readonly config: ConfigService<ApiEnv, true>,
    @Inject(GATEWAY_PAGAMENTO) private readonly gateway: GatewayPagamento,
  ) {}

  onModuleInit() {
    if (!this.config.get('JOBS_HABILITADOS', { infer: true })) return;
    this.timer = setInterval(() => void this.executar(), INTERVALO_MS);
    this.timer.unref();
  }

  onModuleDestroy() {
    if (this.timer) clearInterval(this.timer);
  }

  private async executar() {
    if (this.executando) return;
    this.executando = true;
    try {
      const enviados = await this.processarLote();
      this.logger.log({ evento: 'ENVIO_ESTORNOS_LOTE', enviados });
    } catch (erro: unknown) {
      this.logger.error({ evento: 'ENVIO_ESTORNOS_LOTE_FALHA', codigo: codigoDe(erro) });
    } finally {
      this.executando = false;
    }
  }

  /** Processa rodadas de até 50 Estornos pendentes de envio e devolve quantos o Gateway aceitou. */
  async processarLote(): Promise<number> {
    // Tentados nesta chamada não voltam na próxima rodada: um Gateway fora do ar não prende o laço.
    const tentados: string[] = [];
    let enviados = 0;
    for (;;) {
      const ids = (await this.banco.query(
        `SELECT e.id FROM estornos e WHERE ${PENDENTE_DE_ENVIO} AND e.id <> ALL($1::uuid[]) ORDER BY e.atualizado_em, e.id LIMIT ${LOTE} FOR UPDATE SKIP LOCKED`,
        [[...tentados]],
      )) as Array<{ id: string }>;
      for (const { id } of ids) {
        tentados.push(id);
        if (await this.enviar(id)) enviados++;
      }
      if (ids.length < LOTE) return enviados;
    }
  }

  /** Transação própria; o chamador dispara logo depois do commit sem aguardar. Nunca rejeita: o job cobre. */
  async enviar(estornoId: string): Promise<boolean> {
    try {
      return await this.banco.transaction('READ COMMITTED', (m) => this.enviarNaTransacao(m, estornoId));
    } catch (erro: unknown) {
      // Erro do Gateway desfaz a transação: o Estorno fica como estava.
      this.logger.error({ evento: 'ESTORNO_ENVIO_FALHA', estornoId, codigo: codigoDe(erro) });
      return false;
    }
  }

  private async enviarNaTransacao(m: EntityManager, estornoId: string): Promise<boolean> {
    // Revalida sob trava só do Estorno: o webhook de Pagamentos trava `pagamentos`.
    const [e] = (await m.query(
      `SELECT e.id, e.pagamento_id, e.valor_centavos, p.referencia_externa AS referencia_pagamento, p.forma FROM estornos e JOIN pagamentos p ON p.id = e.pagamento_id WHERE e.id = $1 AND ${PENDENTE_DE_ENVIO} FOR UPDATE OF e SKIP LOCKED`,
      [estornoId],
    )) as EstornoParaEnvio[];
    if (!e) return false;
    const { referenciaExterna } = this.gateway.solicitarEstorno({
      estornoId: e.id,
      referenciaPagamento: e.referencia_pagamento,
      forma: e.forma,
      valorCentavos: Number(e.valor_centavos), // bigint chega como texto
    });
    await m.query(`UPDATE estornos SET status = 'SOLICITADO', referencia_externa = $2 WHERE id = $1`, [e.id, referenciaExterna]);
    this.logger.log({ evento: 'ESTORNO_ENVIADO', estornoId, pagamentoId: e.pagamento_id });
    return true;
  }
}

/** Só o código ou a mensagem: o `detail` do PostgreSQL pode trazer a linha com dados pessoais. */
function codigoDe(erro: unknown): string {
  if (erro instanceof ErroGatewayPagamento) return erro.codigo;
  return erro instanceof Error ? erro.message : 'Erro desconhecido';
}
