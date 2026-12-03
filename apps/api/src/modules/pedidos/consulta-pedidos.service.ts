import { Inject, Injectable } from '@nestjs/common';
import type { components } from '@loja/contrato';
import { DataSource, type EntityManager } from 'typeorm';
import { ProblemaException } from '../../common/errors/problema.exception.js';

type S = components['schemas'];
type Detalhe = S['PedidoDetalheSaida'];
type DataBanco = Date | string;
type Pedido = Omit<
  Detalhe,
  | 'numero'
  | 'subtotalCentavos'
  | 'descontoCupomCentavos'
  | 'freteCentavos'
  | 'totalCentavos'
  | 'enderecoEntrega'
  | 'prazoPagamentoEm'
  | 'pagoEm'
  | 'enviadoEm'
  | 'entregueEm'
  | 'canceladoEm'
  | 'criadoEm'
  | 'itens'
  | 'historico'
  | 'pagamentos'
  | 'estornos'
> & {
  numero: string;
  subtotalCentavos: string;
  descontoCupomCentavos: string;
  freteCentavos: string;
  totalCentavos: string;
  enderecoEntrega: S['EnderecoPedidoCopiaSaida'];
  prazoPagamentoEm: DataBanco;
  pagoEm: DataBanco | null;
  enviadoEm: DataBanco | null;
  entregueEm: DataBanco | null;
  canceladoEm: DataBanco | null;
  criadoEm: DataBanco;
};
type Item = Omit<
  S['ItemPedidoSaida'],
  'precoUnitarioOriginalCentavos' | 'precoUnitarioCentavos' | 'descontoCupomCentavos' | 'totalCentavos'
> & {
  precoUnitarioOriginalCentavos: string;
  precoUnitarioCentavos: string;
  descontoCupomCentavos: string;
  totalCentavos: string;
};
export type Resumo = Omit<S['PedidoResumoSaida'], 'numero' | 'totalCentavos' | 'prazoPagamentoEm' | 'criadoEm'> & {
  numero: string;
  totalCentavos: string;
  prazoPagamentoEm: DataBanco;
  criadoEm: DataBanco;
};
type Historico = Omit<S['HistoricoPedidoSaida'], 'criadoEm'> & { criadoEm: DataBanco };
type Pagamento = Omit<S['PagamentoSaida'], 'valorCentavos' | 'expiraEm' | 'aprovadoEm' | 'criadoEm'> & {
  valorCentavos: string;
  expiraEm: DataBanco | null;
  aprovadoEm: DataBanco | null;
  criadoEm: DataBanco;
};
type Estorno = Omit<S['EstornoSaida'], 'valorCentavos' | 'concluidoEm' | 'criadoEm'> & {
  valorCentavos: string;
  concluidoEm: DataBanco | null;
  criadoEm: DataBanco;
};

/** Endereço de Entrega copiado no Pedido (RN-PED-*), reusado pela área logística. */
export const ENDERECO_ENTREGA_SQL =
  "json_build_object('destinatario', entrega_destinatario, 'cep', entrega_cep, 'logradouro', entrega_logradouro, 'numero', entrega_numero, 'complemento', entrega_complemento, 'bairro', entrega_bairro, 'cidade', entrega_cidade, 'uf', entrega_uf)";

function numero(valor: string): number {
  const n = BigInt(valor);
  if (n < 0n || n > BigInt(Number.MAX_SAFE_INTEGER))
    throw new ProblemaException({
      status: 500,
      codigo: 'ERRO_INTERNO',
      title: 'Erro interno',
      detail: 'Valor fora do intervalo suportado.',
    });
  return Number(n);
}
function data(valor: DataBanco): string {
  return new Date(valor).toISOString();
}
function dataOpcional(valor: DataBanco | null): string | null {
  return valor === null ? null : data(valor);
}
/** `PedidoResumoSaida` (UC-COM-04); reusado pela exportação LGPD. */
export const SELECT_RESUMO = `SELECT p.id, p.numero, p.status, p.forma_pagamento AS "formaPagamento", p.total_centavos AS "totalCentavos",
        (SELECT COALESCE(SUM(i.quantidade), 0)::int FROM itens_pedido i WHERE i.pedido_id = p.id) AS "totalItens",
        p.prazo_pagamento_em AS "prazoPagamentoEm", p.criado_em AS "criadoEm"
        FROM pedidos p`;
export function mapearResumo(l: Resumo): S['PedidoResumoSaida'] {
  return {
    ...l,
    numero: numero(l.numero),
    totalCentavos: numero(l.totalCentavos),
    prazoPagamentoEm: data(l.prazoPagamentoEm),
    criadoEm: data(l.criadoEm),
  };
}
export { numero as numeroBanco };
function naoEncontrado(): never {
  throw new ProblemaException({
    status: 404,
    codigo: 'RECURSO_NAO_ENCONTRADO',
    title: 'Recurso não encontrado',
    detail: 'Pedido não encontrado.',
  });
}

@Injectable()
export class ConsultaPedidosService {
  constructor(@Inject(DataSource) private readonly banco: DataSource) {}

  async detalhar(clienteId: string, pedidoId: string): Promise<Detalhe> {
    return this.banco.transaction('REPEATABLE READ', async (m) => {
      await m.query('SET TRANSACTION READ ONLY');
      return this.obterDetalhe(m, clienteId, pedidoId);
    });
  }

  async listar(
    clienteId: string,
    f: { status?: Detalhe['status']; page: number; size: number },
  ): Promise<S['PedidosPaginadosSaida']> {
    return this.banco.transaction('REPEATABLE READ', async (m) => {
      await m.query('SET TRANSACTION READ ONLY');
      const status = f.status ?? null;
      const linhas = (await m.query(
        `${SELECT_RESUMO} WHERE p.cliente_id = $1 AND ($2::text IS NULL OR p.status = $2::text)
        ORDER BY p.criado_em DESC, p.id DESC LIMIT $3::int OFFSET $4::int`,
        [clienteId, status, f.size, (f.page - 1) * f.size],
      )) as Resumo[];
      const [contagem] = (await m.query(
        'SELECT count(*)::int AS total FROM pedidos WHERE cliente_id = $1 AND ($2::text IS NULL OR status = $2::text)',
        [clienteId, status],
      )) as Array<{ total: number }>;
      return {
        itens: linhas.map(mapearResumo),
        page: f.page,
        size: f.size,
        total: contagem?.total ?? 0,
      };
    });
  }

  private async obterPedido(m: EntityManager, clienteId: string, pedidoId: string): Promise<Pedido> {
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(pedidoId))
      return naoEncontrado();
    const [p] = (await m.query(
      `SELECT id, numero, status, forma_pagamento AS "formaPagamento", parcelas,
      subtotal_centavos AS "subtotalCentavos", desconto_cupom_centavos AS "descontoCupomCentavos", cupom_codigo AS "cupomCodigo",
      frete_centavos AS "freteCentavos", frete_gratis AS "freteGratis", total_centavos AS "totalCentavos", peso_total_gramas AS "pesoTotalGramas",
      regiao_frete_digito AS "regiaoFreteDigito", prazo_entrega_dias_uteis AS "prazoEntregaDiasUteis",
      ${ENDERECO_ENTREGA_SQL} AS "enderecoEntrega",
      prazo_pagamento_em AS "prazoPagamentoEm", pago_em AS "pagoEm", enviado_em AS "enviadoEm", entregue_em AS "entregueEm", cancelado_em AS "canceladoEm", motivo_cancelamento AS "motivoCancelamento", transportadora, codigo_rastreio AS "codigoRastreio", criado_em AS "criadoEm"
      FROM pedidos WHERE id = $1 AND cliente_id = $2`,
      [pedidoId, clienteId],
    )) as Pedido[];
    return p ?? naoEncontrado();
  }

  async obterItens(m: EntityManager, pedidoId: string): Promise<S['ItemPedidoSaida'][]> {
    const itens = (await m.query(
      `SELECT id, produto_id AS "produtoId", produto_nome AS "produtoNome", produto_marca AS "produtoMarca", quantidade, preco_unitario_original_centavos AS "precoUnitarioOriginalCentavos", preco_unitario_centavos AS "precoUnitarioCentavos", promocao_id AS "promocaoId", desconto_cupom_centavos AS "descontoCupomCentavos", total_centavos AS "totalCentavos", peso_unitario_gramas AS "pesoUnitarioGramas" FROM itens_pedido WHERE pedido_id = $1 ORDER BY criado_em ASC, id ASC`,
      [pedidoId],
    )) as Item[];
    return itens.map((i) => ({
      ...i,
      precoUnitarioOriginalCentavos: numero(i.precoUnitarioOriginalCentavos),
      precoUnitarioCentavos: numero(i.precoUnitarioCentavos),
      descontoCupomCentavos: numero(i.descontoCupomCentavos),
      totalCentavos: numero(i.totalCentavos),
    }));
  }

  async obterHistorico(m: EntityManager, pedidoId: string): Promise<S['HistoricoPedidoSaida'][]> {
    const linhas = (await m.query(
      `SELECT id, status_anterior AS "statusAnterior", status_novo AS "statusNovo", autor_papel AS "autorPapel", observacao, criado_em AS "criadoEm" FROM historico_pedido WHERE pedido_id = $1 ORDER BY criado_em ASC, id ASC`,
      [pedidoId],
    )) as Historico[];
    return linhas.map((h) => ({ ...h, criadoEm: data(h.criadoEm) }));
  }

  /** Usa o manager da transação chamadora, inclusive durante a criação do pedido. */
  async obterDetalhe(m: EntityManager, clienteId: string, pedidoId: string): Promise<Detalhe> {
    const p = await this.obterPedido(m, clienteId, pedidoId);
    const itens = await this.obterItens(m, p.id);
    const historico = await this.obterHistorico(m, pedidoId);
    const pagamentos = (await m.query(
      `SELECT id, pedido_id AS "pedidoId", forma, status, valor_centavos AS "valorCentavos", parcelas, cartao_bandeira AS "cartaoBandeira", cartao_ultimos4 AS "cartaoUltimos4", pix_copia_e_cola AS "pixCopiaECola", boleto_linha_digitavel AS "boletoLinhaDigitavel", expira_em AS "expiraEm", motivo_recusa AS "motivoRecusa", aprovado_em AS "aprovadoEm", criado_em AS "criadoEm" FROM pagamentos WHERE pedido_id = $1 ORDER BY criado_em ASC, id ASC`,
      [pedidoId],
    )) as Pagamento[];
    const estornos = (await m.query(
      `SELECT e.id, e.pagamento_id AS "pagamentoId", e.valor_centavos AS "valorCentavos", e.status, e.motivo, e.concluido_em AS "concluidoEm", e.criado_em AS "criadoEm" FROM estornos e JOIN pagamentos pg ON pg.id = e.pagamento_id WHERE pg.pedido_id = $1 ORDER BY e.criado_em ASC, e.id ASC`,
      [pedidoId],
    )) as Estorno[];
    return {
      ...p,
      numero: numero(p.numero),
      subtotalCentavos: numero(p.subtotalCentavos),
      descontoCupomCentavos: numero(p.descontoCupomCentavos),
      freteCentavos: numero(p.freteCentavos),
      totalCentavos: numero(p.totalCentavos),
      prazoPagamentoEm: data(p.prazoPagamentoEm),
      pagoEm: dataOpcional(p.pagoEm),
      enviadoEm: dataOpcional(p.enviadoEm),
      entregueEm: dataOpcional(p.entregueEm),
      canceladoEm: dataOpcional(p.canceladoEm),
      criadoEm: data(p.criadoEm),
      itens,
      historico,
      pagamentos: pagamentos.map((pg) => ({
        ...pg,
        valorCentavos: numero(pg.valorCentavos),
        expiraEm: dataOpcional(pg.expiraEm),
        aprovadoEm: dataOpcional(pg.aprovadoEm),
        criadoEm: data(pg.criadoEm),
      })),
      estornos: estornos.map((e) => ({
        ...e,
        valorCentavos: numero(e.valorCentavos),
        concluidoEm: dataOpcional(e.concluidoEm),
        criadoEm: data(e.criadoEm),
      })),
    };
  }

  async comprovante(clienteId: string, pedidoId: string): Promise<S['ComprovantePedidoSaida']> {
    return this.banco.transaction('REPEATABLE READ', async (m) => {
      await m.query('SET TRANSACTION READ ONLY');
      const p = await this.obterPedido(m, clienteId, pedidoId);
      const itens = await this.obterItens(m, p.id);
      const [cliente] = (await m.query('SELECT nome FROM usuarios WHERE id = $1', [
        clienteId,
      ])) as Array<{ nome: string }>;
      if (!cliente) return naoEncontrado();
      return {
        loja: {
          razaoSocial: 'Volt Eletrônicos Comércio de Tecnologia Ltda.',
          cnpj: '00.000.000/0001-00',
          endereco: 'Av. Paulista, 1000 — São Paulo/SP',
          contatoEmail: 'contato@volteletronicos.exemplo',
          contatoTelefone: '(00) 0000-0000',
        },
        pedidoId: p.id,
        numero: numero(p.numero),
        criadoEm: data(p.criadoEm),
        clienteNome: cliente.nome,
        status: p.status,
        formaPagamento: p.formaPagamento,
        parcelas: p.parcelas,
        subtotalCentavos: numero(p.subtotalCentavos),
        descontoCupomCentavos: numero(p.descontoCupomCentavos),
        cupomCodigo: p.cupomCodigo,
        freteCentavos: numero(p.freteCentavos),
        totalCentavos: numero(p.totalCentavos),
        prazoEntregaDiasUteis: p.prazoEntregaDiasUteis,
        enderecoEntrega: p.enderecoEntrega,
        itens,
        avisoGarantiaLegal: 'Garantia legal de 90 dias (CDC, art. 26, II).',
        avisoDireitoArrependimento:
          'Direito de arrependimento em até 7 dias corridos após o recebimento (CDC, art. 49).',
      };
    });
  }
}
