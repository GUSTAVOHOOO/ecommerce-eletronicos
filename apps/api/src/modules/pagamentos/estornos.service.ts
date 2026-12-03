import { Injectable } from '@nestjs/common';
import type { EntityManager } from 'typeorm';

export interface Estorno {
  id: string;
  pagamentoId: string;
  valorCentavos: number;
  status: 'SOLICITADO' | 'CONCLUIDO' | 'FALHOU';
  referenciaExterna: string | null;
}

const COLUNAS = `id, pagamento_id AS "pagamentoId", valor_centavos AS "valorCentavos", status, referencia_externa AS "referenciaExterna"`;

/**
 * UC-SIS-03 passos 1-2: grava o Estorno integral e único por Pagamento (RN-CAN-03, ADR-0007).
 * O teto "estornado <= pago" (RNF-CON-09) vem do esquema: FK com o valor e UNIQUE (pagamento_id).
 */
@Injectable()
export class EstornosService {
  /** Roda na transação do chamador e não chama o Gateway: o envio é do EnvioEstornosJob. */
  async solicitar(
    m: EntityManager,
    { pagamentoId, motivo, solicitadoPorId }: { pagamentoId: string; motivo: string; solicitadoPorId: string | null },
  ): Promise<Estorno | null> {
    const [novo] = (await m.query(
      `INSERT INTO estornos (pagamento_id, valor_centavos, motivo, solicitado_por_id) SELECT id, valor_centavos, $2, $3 FROM pagamentos WHERE id = $1 AND status = 'APROVADO' ON CONFLICT (pagamento_id) DO NOTHING RETURNING ${COLUNAS}`,
      [pagamentoId, motivo, solicitadoPorId],
    )) as Estorno[];
    // Pedido repetido (UC-SIS-03 1a) devolve o já gravado; sem nenhum, o Pagamento não está APROVADO (1b).
    const [estorno] = novo ? [novo] : ((await m.query(`SELECT ${COLUNAS} FROM estornos WHERE pagamento_id = $1`, [pagamentoId])) as Estorno[]);
    // bigint chega do node-pg como texto.
    return estorno ? { ...estorno, valorCentavos: Number(estorno.valorCentavos) } : null;
  }
}
