import { Inject, Injectable } from '@nestjs/common';
import type { components } from '@loja/contrato';
import { DataSource } from 'typeorm';
import { inicioDoAtraso, periodosDoPainel } from '../../../common/tempo/dias-uteis.js';

type S = components['schemas'];
const STATUS: S['StatusPedido'][] = ['AGUARDANDO_PAGAMENTO', 'PAGO', 'EM_SEPARACAO', 'ENVIADO', 'ENTREGUE', 'CANCELADO'];

/** Σ dos Pedidos que passaram a Pago em [de, ate), sem filtrar Status: o cancelado sai pelo Estorno. */
const pago = (de: string, ate: string) =>
  `(SELECT COALESCE(SUM(p.total_centavos), 0) FROM pedidos p WHERE p.pago_em >= ${de}::timestamptz AND p.pago_em < ${ate}::timestamptz)`;
const estornado = (de: string, ate: string) =>
  `(SELECT COALESCE(SUM(e.valor_centavos), 0) FROM estornos e WHERE e.status = 'CONCLUIDO' AND e.concluido_em >= ${de}::timestamptz AND e.concluido_em < ${ate}::timestamptz)`;

/** $1/$2 dia, $3/$4 mês, $5 limite do atraso (mesmo critério da fila, RN-LOG-06). */
const TOTAIS = `SELECT ${pago('$1', '$2')} AS "pagoDia", ${estornado('$1', '$2')} AS "estornoDia",
  ${pago('$3', '$4')} AS "pagoMes", ${estornado('$3', '$4')} AS "estornoMes",
  (SELECT count(*) FROM pedidos p WHERE p.pago_em >= $3::timestamptz AND p.pago_em < $4::timestamptz) AS "pedidosMes",
  (SELECT count(*) FROM pedidos p WHERE p.status IN ('PAGO', 'EM_SEPARACAO') AND p.pago_em < $5::timestamptz) AS atrasados,
  (SELECT count(*) FROM ocorrencias o WHERE o.status = 'ABERTA') AS ocorrencias`;

type Totais = Record<'pagoDia' | 'estornoDia' | 'pagoMes' | 'estornoMes' | 'pedidosMes' | 'atrasados' | 'ocorrencias', string>;

/**
 * Média em centavos inteiros, half-even (RN-PRC-12). Zero sem Pedidos (UC-ADM-11 2a) e também com
 * receita negativa, porque o contrato exige `minimum: 0` no ticket.
 */
function ticketMedio(receita: bigint, pedidos: bigint): bigint {
  if (pedidos === 0n || receita <= 0n) return 0n;
  const quociente = receita / pedidos;
  const dobroDoResto = (receita % pedidos) * 2n;
  return quociente + (dobroDoResto > pedidos || (dobroDoResto === pedidos && quociente % 2n === 1n) ? 1n : 0n);
}

/** UC-ADM-11. Somente leitura: não grava auditoria. */
@Injectable()
export class PainelAdminService {
  constructor(@Inject(DataSource) private readonly banco: DataSource) {}

  obter(agora = new Date()): Promise<S['PainelAdminSaida']> {
    const { inicioDia, fimDia, inicioMes, fimMes } = periodosDoPainel(agora);
    return this.banco.transaction('REPEATABLE READ', async (m) => {
      await m.query('SET TRANSACTION READ ONLY');
      const [t] = (await m.query(TOTAIS, [inicioDia, fimDia, inicioMes, fimMes, inicioDoAtraso(agora)])) as [Totais];
      const contagens = (await m.query('SELECT status, count(*) AS quantidade FROM pedidos GROUP BY status')) as Array<{
        status: string;
        quantidade: string;
      }>;
      // Só ativos: o contrato não diz, e o Produto desativado não pede reposição.
      const produtos = (await m.query(
        `SELECT id, nome, estoque, estoque_minimo AS "estoqueMinimo" FROM produtos
        WHERE ativo AND estoque <= estoque_minimo ORDER BY estoque, nome, id`,
      )) as S['ProdutoEstoqueMinimoSaida'][];
      const receitaMes = BigInt(t.pagoMes) - BigInt(t.estornoMes);
      return {
        receitaDiaCentavos: Number(BigInt(t.pagoDia) - BigInt(t.estornoDia)),
        receitaMesCentavos: Number(receitaMes),
        ticketMedioMesCentavos: Number(ticketMedio(receitaMes, BigInt(t.pedidosMes))),
        pedidosPorStatus: STATUS.map((status) => ({
          status,
          quantidade: Number(contagens.find((c) => c.status === status)?.quantidade ?? 0),
        })),
        produtosAbaixoEstoqueMinimo: produtos,
        totalPedidosAtrasados: Number(t.atrasados),
        totalOcorrenciasAbertas: Number(t.ocorrencias),
      };
    });
  }
}
