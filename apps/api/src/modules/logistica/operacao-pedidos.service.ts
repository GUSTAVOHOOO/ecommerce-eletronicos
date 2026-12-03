import { Inject, Injectable } from '@nestjs/common';
import type { components } from '@loja/contrato';
import { DataSource, type EntityManager } from 'typeorm';
import { inicioDoAtraso } from '../../common/tempo/dias-uteis.js';
import { ProblemaException } from '../../common/errors/problema.exception.js';
import { ConsultaPedidosService, ENDERECO_ENTREGA_SQL } from '../pedidos/consulta-pedidos.service.js';
import { listarOcorrenciasDoPedido } from '../pedidos/ocorrencias-saida.js';

type S = components['schemas'];
type DataBanco = Date | string;
type Resumo = Omit<S['PedidoOperacaoResumoSaida'], 'numero' | 'pagoEm' | 'enviadoEm'> & {
  numero: string;
  pagoEm: DataBanco | null;
  enviadoEm: DataBanco | null;
};
type Detalhe = Omit<S['PedidoOperacaoDetalheSaida'], 'numero' | 'pagoEm' | 'enviadoEm' | 'entregueEm'> & {
  numero: string;
  pagoEm: DataBanco | null;
  enviadoEm: DataBanco | null;
  entregueEm: DataBanco | null;
};
export interface FiltroFila {
  status?: 'PAGO' | 'EM_SEPARACAO' | 'ENVIADO';
  atrasado?: boolean;
  ocorrenciaAberta?: boolean;
  page: number;
  size: number;
}

const OPERACIONAIS = `p.status IN ('PAGO', 'EM_SEPARACAO', 'ENVIADO')`;
/** O instante-limite vem do app ($1): RN-LOG-06 depende do fuso e de dias úteis, que o SQL não calcula. */
const ATRASADO = `(p.status IN ('PAGO', 'EM_SEPARACAO') AND p.pago_em < $1::timestamptz)`;
const OCORRENCIA_ABERTA = `EXISTS (SELECT 1 FROM ocorrencias o WHERE o.pedido_id = p.id AND o.status = 'ABERTA')`;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const naoEncontrado = () =>
  new ProblemaException({
    status: 404,
    codigo: 'RECURSO_NAO_ENCONTRADO',
    title: 'Recurso não encontrado',
    detail: 'Pedido não encontrado.',
  });
const iso = (v: DataBanco) => new Date(v).toISOString();
const isoOuNulo = (v: DataBanco | null) => (v === null ? null : iso(v));

@Injectable()
export class OperacaoPedidosService {
  constructor(
    @Inject(DataSource) private readonly banco: DataSource,
    @Inject(ConsultaPedidosService) private readonly consulta: ConsultaPedidosService,
  ) {}

  async listar(f: FiltroFila, agora = new Date()): Promise<S['PedidosOperacaoPaginadosSaida']> {
    const limite = inicioDoAtraso(agora);
    const onde = `${OPERACIONAIS} AND ($2::text IS NULL OR p.status = $2::text)
      AND ($3::boolean IS NULL OR ${ATRASADO} = $3::boolean) AND ($4::boolean IS NULL OR ${OCORRENCIA_ABERTA} = $4::boolean)`;
    const filtros = [limite, f.status ?? null, f.atrasado ?? null, f.ocorrenciaAberta ?? null];
    return this.banco.transaction('REPEATABLE READ', async (m) => {
      await m.query('SET TRANSACTION READ ONLY');
      const linhas = (await m.query(
        `SELECT p.id, p.numero, p.status, p.pago_em AS "pagoEm", p.enviado_em AS "enviadoEm",
        (SELECT COALESCE(SUM(i.quantidade), 0)::int FROM itens_pedido i WHERE i.pedido_id = p.id) AS "totalItens",
        COALESCE((SELECT jsonb_agg(jsonb_build_object('nomeProduto', i.produto_nome, 'quantidade', i.quantidade) ORDER BY i.criado_em ASC, i.id ASC) FROM itens_pedido i WHERE i.pedido_id = p.id), '[]'::jsonb) AS itens,
        p.entrega_cidade AS cidade, p.entrega_uf AS uf, p.entrega_cep AS cep,
        ${ATRASADO} AS atrasado, ${OCORRENCIA_ABERTA} AS "temOcorrenciaAberta", p.transportadora, p.codigo_rastreio AS "codigoRastreio"
        FROM pedidos p WHERE ${onde}
        ORDER BY CASE p.status WHEN 'PAGO' THEN 0 WHEN 'EM_SEPARACAO' THEN 1 ELSE 2 END, p.pago_em ASC, p.id ASC
        LIMIT $5::int OFFSET $6::int`,
        [...filtros, f.size, (f.page - 1) * f.size],
      )) as Resumo[];
      const [contagem] = (await m.query(`SELECT count(*)::int AS total FROM pedidos p WHERE ${onde}`, filtros)) as Array<{
        total: number;
      }>;
      return {
        itens: linhas.map((l) => ({
          ...l,
          numero: Number(l.numero), // bigint chega do node-pg como texto
          pagoEm: isoOuNulo(l.pagoEm),
          enviadoEm: isoOuNulo(l.enviadoEm),
        })),
        page: f.page,
        size: f.size,
        total: contagem?.total ?? 0,
      };
    });
  }

  async detalhar(pedidoId: string, agora = new Date()): Promise<S['PedidoOperacaoDetalheSaida']> {
    if (!UUID.test(pedidoId)) throw naoEncontrado();
    return this.banco.transaction('REPEATABLE READ', async (m) => {
      await m.query('SET TRANSACTION READ ONLY');
      return this.montarDetalhe(m, pedidoId, agora, true);
    });
  }

  /** Detalhe na transação do chamador; as ações do Operador o remontam após a mudança, inclusive já Entregue. */
  async montarDetalhe(
    m: EntityManager,
    pedidoId: string,
    agora = new Date(),
    soOperacionais = false,
  ): Promise<S['PedidoOperacaoDetalheSaida']> {
    const [p] = (await m.query(
      `SELECT p.id, p.numero, p.status, ${ATRASADO} AS atrasado, p.pago_em AS "pagoEm", p.enviado_em AS "enviadoEm",
      p.entregue_em AS "entregueEm", p.prazo_entrega_dias_uteis AS "prazoEntregaDiasUteis", p.transportadora,
      p.codigo_rastreio AS "codigoRastreio", ${ENDERECO_ENTREGA_SQL} AS "enderecoEntrega"
      FROM pedidos p WHERE p.id = $2${soOperacionais ? ` AND ${OPERACIONAIS}` : ''}`,
      [inicioDoAtraso(agora), pedidoId],
    )) as Detalhe[];
    if (!p) throw naoEncontrado();
    const [itens, historico, ocorrencias] = await Promise.all([
      this.consulta.obterItens(m, p.id),
      this.consulta.obterHistorico(m, p.id),
      listarOcorrenciasDoPedido(m, p.id),
    ]);
    return {
      ...p,
      numero: Number(p.numero),
      pagoEm: isoOuNulo(p.pagoEm),
      enviadoEm: isoOuNulo(p.enviadoEm),
      entregueEm: isoOuNulo(p.entregueEm),
      itens,
      historico,
      ocorrencias: ocorrencias.reverse(), // mais recente primeiro
    };
  }
}
