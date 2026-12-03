import type { components } from '@loja/contrato';

export type PagamentoSaida = components['schemas']['PagamentoSaida'];
type DataBanco = Date | string;
export type PagamentoLinha = Omit<PagamentoSaida, 'valorCentavos' | 'expiraEm' | 'aprovadoEm' | 'criadoEm'> & {
  valorCentavos: string | number;
  expiraEm: DataBanco | null;
  aprovadoEm: DataBanco | null;
  criadoEm: DataBanco;
};

/** Colunas de `pagamentos` com os nomes de `PagamentoSaida`; nunca inclui dados de cartão além de bandeira e 4 últimos. */
export const COLUNAS_PAGAMENTO = `id, pedido_id AS "pedidoId", forma, status, valor_centavos AS "valorCentavos", parcelas,
  cartao_bandeira AS "cartaoBandeira", cartao_ultimos4 AS "cartaoUltimos4", pix_copia_e_cola AS "pixCopiaECola",
  boleto_linha_digitavel AS "boletoLinhaDigitavel", expira_em AS "expiraEm", motivo_recusa AS "motivoRecusa",
  aprovado_em AS "aprovadoEm", criado_em AS "criadoEm"`;

const iso = (valor: DataBanco | null): string | null => (valor === null ? null : new Date(valor).toISOString());

export function mapearPagamentoSaida(l: PagamentoLinha): PagamentoSaida {
  const valorCentavos = Number(l.valorCentavos);
  if (!Number.isSafeInteger(valorCentavos)) throw new RangeError('Valor do Pagamento fora do intervalo suportado.');
  return {
    id: l.id,
    pedidoId: l.pedidoId,
    forma: l.forma,
    status: l.status,
    valorCentavos,
    parcelas: Number(l.parcelas),
    cartaoBandeira: l.cartaoBandeira,
    cartaoUltimos4: l.cartaoUltimos4,
    pixCopiaECola: l.pixCopiaECola,
    boletoLinhaDigitavel: l.boletoLinhaDigitavel,
    expiraEm: iso(l.expiraEm),
    motivoRecusa: l.motivoRecusa,
    aprovadoEm: iso(l.aprovadoEm),
    criadoEm: new Date(l.criadoEm).toISOString(),
  };
}
