/** Dados efêmeros: o chamador não deve armazenar nem registrar este objeto. */
export interface DadosCartaoGateway {
  numero: string;
  nomeTitular: string;
  validadeMes: number;
  validadeAno: number;
  cvv: string;
}

interface TentativaBase {
  pedidoId: string;
  idempotencyKey: string;
  valorCentavos: number;
  /** Instante absoluto já definido pelo Pedido; nunca recalculado pelo gateway. */
  prazoPagamentoEm: Date;
}

export type EntradaGatewayPagamento = TentativaBase & (
  | { forma: 'CARTAO_CREDITO'; parcelas: number; cartao: DadosCartaoGateway }
  | { forma: 'PIX' | 'BOLETO' }
);

interface ResultadoBase {
  referenciaExterna: string;
}

export type ResultadoGatewayPagamento = ResultadoBase & (
  | { forma: 'CARTAO_CREDITO'; status: 'APROVADO'; cartaoBandeira: string; cartaoUltimos4: string; aprovadoEm: Date }
  | { forma: 'CARTAO_CREDITO'; status: 'RECUSADO'; cartaoBandeira: string; cartaoUltimos4: string; motivoRecusa: string }
  | { forma: 'PIX'; status: 'PENDENTE'; pixCopiaECola: string; expiraEm: Date }
  | { forma: 'BOLETO'; status: 'PENDENTE'; boletoLinhaDigitavel: string; expiraEm: Date }
);

/** O `estornoId` é a chave de idempotência do Estorno em todas as tentativas (ADR-0007, D-57). */
export interface EntradaEstornoGateway {
  estornoId: string;
  referenciaPagamento: string;
  forma: EntradaGatewayPagamento['forma'];
  valorCentavos: number;
}

export interface GatewayPagamento {
  criarTentativa(entrada: EntradaGatewayPagamento): ResultadoGatewayPagamento;
  /** Só o aceite é síncrono; a conclusão chega sempre por webhook (D-46). */
  solicitarEstorno(entrada: EntradaEstornoGateway): { referenciaExterna: string };
}

/** Erros sem eco dos dados recebidos, apropriados para tradução na camada de API. */
export class ErroGatewayPagamento extends Error {
  constructor(public readonly codigo: 'VALIDACAO_ENTRADA' | 'GATEWAY_TIMEOUT') {
    super(codigo);
    this.name = 'ErroGatewayPagamento';
  }
}

/** Token de injeção do provedor de pagamento: troca de provedor sem mudar os serviços (RNF-FLX-03). */
export const GATEWAY_PAGAMENTO = Symbol('GATEWAY_PAGAMENTO');
