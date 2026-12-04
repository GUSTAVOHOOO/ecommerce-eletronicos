import { Inject, Injectable } from '@nestjs/common';
import type { components } from '@loja/contrato';
import { DataSource, type EntityManager } from 'typeorm';
import { ProblemaException } from '../../../common/errors/problema.exception.js';
import { inicioDoAtraso } from '../../../common/tempo/dias-uteis.js';
import { ConsultaPedidosService } from '../../pedidos/consulta-pedidos.service.js';
import { montarDetalheAdmin } from '../../pedidos/pedido-admin-saida.js';

type S = components['schemas'];
type Linha = Omit<S['PedidoAdminResumoSaida'], 'numero' | 'totalCentavos' | 'criadoEm' | 'pagoEm'> & {
  numero: string;
  totalCentavos: string;
  criadoEm: Date | string;
  pagoEm: Date | string | null;
};
export interface FiltroPedidosAdmin {
  status?: S['StatusPedido'];
  criadoDe?: string;
  criadoAte?: string;
  clienteBusca?: string;
  numero?: string;
  atrasado?: boolean;
  ocorrenciaAberta?: boolean;
  estornoComFalha?: boolean;
  page: number;
  size: number;
}

/** O instante-limite vem do app ($1): RN-LOG-06 depende do fuso e de dias úteis, que o SQL não calcula. */
const ATRASADO = `(p.status IN ('PAGO', 'EM_SEPARACAO') AND p.pago_em < $1::timestamptz)`;
const OCORRENCIA_ABERTA = `EXISTS (SELECT 1 FROM ocorrencias o WHERE o.pedido_id = p.id AND o.status = 'ABERTA')`;
// estornos referenciam pagamentos (pagamento_id), e pagamentos referenciam pedidos (pedido_id).
const ESTORNO_COM_FALHA = `EXISTS (SELECT 1 FROM estornos e JOIN pagamentos pg ON pg.id = e.pagamento_id WHERE pg.pedido_id = p.id AND e.status = 'FALHOU')`;
const ORIGEM = 'FROM pedidos p JOIN usuarios u ON u.id = p.cliente_id';
/** strpos em vez de LIKE: dispensa escape. E-mail e CPF nulos (anonimizado) simplesmente não casam. */
const ONDE = `($2::text IS NULL OR p.status = $2::text)
  AND ($3::timestamptz IS NULL OR p.criado_em >= $3::timestamptz)
  AND ($4::timestamptz IS NULL OR p.criado_em <= $4::timestamptz)
  AND ($5::text IS NULL OR strpos(lower(u.nome), lower($5::text)) > 0 OR strpos(lower(u.email::text), lower($5::text)) > 0
    OR strpos(u.cpf::text, $6::text) > 0)
  AND ($7::bigint IS NULL OR p.numero = $7::bigint)
  AND ($8::boolean IS NULL OR ${ATRASADO} = $8::boolean)
  AND ($9::boolean IS NULL OR ${OCORRENCIA_ABERTA} = $9::boolean)
  AND ($10::boolean IS NULL OR ${ESTORNO_COM_FALHA} = $10::boolean)`;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const naoEncontrado = () =>
  new ProblemaException({ status: 404, codigo: 'RECURSO_NAO_ENCONTRADO', title: 'Recurso não encontrado', detail: 'Pedido não encontrado.' });

/** Só dígitos quando a busca tem cara de CPF; senão nulo, porque `strpos(cpf, '')` casaria com todos. */
function digitosCpf(busca: string | undefined): string | null {
  return busca && /^[\d.\s-]+$/.test(busca) ? busca.replace(/\D/g, '') || null : null;
}

/** UC-ADM-08 passos 1-3. Somente leitura: não grava auditoria. */
@Injectable()
export class PedidosAdminService {
  constructor(
    @Inject(DataSource) private readonly banco: DataSource,
    @Inject(ConsultaPedidosService) private readonly consulta: ConsultaPedidosService,
  ) {}

  listar(f: FiltroPedidosAdmin, agora = new Date()): Promise<S['PedidosAdminPaginadosSaida']> {
    const filtros = [
      inicioDoAtraso(agora),
      f.status ?? null,
      f.criadoDe ?? null,
      f.criadoAte ?? null,
      f.clienteBusca || null,
      digitosCpf(f.clienteBusca),
      f.numero ?? null,
      f.atrasado ?? null,
      f.ocorrenciaAberta ?? null,
      f.estornoComFalha ?? null,
    ];
    return this.lerNoBanco(async (m) => {
      const linhas = (await m.query(
        `SELECT p.id, p.numero, p.status, p.cliente_id AS "clienteId",
        CASE WHEN u.anonimizado_em IS NULL THEN u.nome ELSE 'Cliente' END AS "clienteNome", p.total_centavos AS "totalCentavos",
        COALESCE(${ATRASADO}, false) AS atrasado, ${OCORRENCIA_ABERTA} AS "temOcorrenciaAberta", ${ESTORNO_COM_FALHA} AS "temEstornoComFalha", p.criado_em AS "criadoEm",
        p.pago_em AS "pagoEm"
        ${ORIGEM} WHERE ${ONDE}
        ORDER BY p.criado_em DESC, p.id DESC LIMIT $11::int OFFSET $12::bigint`,
        [...filtros, f.size, (f.page - 1) * f.size],
      )) as Linha[];
      const [contagem] = (await m.query(`SELECT count(*)::int AS total ${ORIGEM} WHERE ${ONDE}`, filtros)) as Array<{ total: number }>;
      return {
        itens: linhas.map((l) => ({
          ...l,
          numero: Number(l.numero), // bigint chega do node-pg como texto
          totalCentavos: Number(l.totalCentavos),
          criadoEm: new Date(l.criadoEm).toISOString(),
          pagoEm: l.pagoEm === null ? null : new Date(l.pagoEm).toISOString(),
        })),
        page: f.page,
        size: f.size,
        total: contagem?.total ?? 0,
      };
    });
  }

  async detalhar(pedidoId: string, agora = new Date()): Promise<S['PedidoAdminDetalheSaida']> {
    if (!UUID.test(pedidoId)) throw naoEncontrado();
    return this.lerNoBanco(async (m) => {
      const [p] = (await m.query(`SELECT p.cliente_id, COALESCE(${ATRASADO}, false) AS atrasado FROM pedidos p WHERE p.id = $2`, [
        inicioDoAtraso(agora),
        pedidoId,
      ])) as Array<{ cliente_id: string; atrasado: boolean }>;
      if (!p) throw naoEncontrado();
      return montarDetalheAdmin(m, this.consulta, { id: pedidoId, clienteId: p.cliente_id, atrasado: p.atrasado });
    });
  }

  private lerNoBanco<T>(ler: (m: EntityManager) => Promise<T>): Promise<T> {
    return this.banco.transaction('REPEATABLE READ', async (m) => {
      await m.query('SET TRANSACTION READ ONLY');
      return ler(m);
    });
  }
}
