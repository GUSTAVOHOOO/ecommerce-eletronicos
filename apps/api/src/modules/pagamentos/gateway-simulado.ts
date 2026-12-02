import { createHash, randomUUID } from 'node:crypto';
import type { EmissorWebhookSimulado } from './emissor-webhook-simulado.js';
import { ErroGatewayPagamento } from './gateway-pagamento.js';
import type { EntradaEstornoGateway, EntradaGatewayPagamento, GatewayPagamento, ResultadoGatewayPagamento } from './gateway-pagamento.js';

/** Estado efêmero de desenvolvimento; não substitui idempotência persistida da API. */
export const TTL_TIMEOUT_SIMULADO_MS = 24 * 60 * 60 * 1000;
/** Valor que faz a 1ª tentativa de cada Estorno falhar (guia §5.2, TC-PAG-07). */
export const VALOR_SENTINELA_ESTORNO_FALHOU = 99907;

export class GatewayPagamentoSimulado implements GatewayPagamento {
  private readonly timeouts = new Map<string, number>();
  private readonly estornosQueFalharam = new Set<string>();

  /** Sem emissor (GATEWAY_SIMULADO_EMITIR_WEBHOOKS=false) o Estorno é aceito e nenhum webhook sai. */
  constructor(
    private readonly relogio: () => Date = () => new Date(),
    private readonly emissor: EmissorWebhookSimulado | null = null,
  ) {}

  solicitarEstorno({ estornoId, referenciaPagamento, valorCentavos }: EntradaEstornoGateway): { referenciaExterna: string } {
    if (!estornoId || !referenciaPagamento || !Number.isSafeInteger(valorCentavos) || valorCentavos < 1) {
      throw new ErroGatewayPagamento('VALIDACAO_ENTRADA');
    }
    const referenciaExterna = `est_sim_${randomUUID().replaceAll('-', '')}`;
    const falhar = valorCentavos === VALOR_SENTINELA_ESTORNO_FALHOU && !this.estornosQueFalharam.has(estornoId);
    if (falhar) this.estornosQueFalharam.add(estornoId);
    const emissor = this.emissor;
    if (emissor) {
      // A conclusão nunca é síncrona (D-46): o webhook sai depois do aceite.
      const tipo = falhar ? 'ESTORNO_FALHOU' : 'ESTORNO_CONCLUIDO';
      setTimeout(() => {
        void emissor.emitir({ estornoId, tipo, referenciaExterna, valorCentavos }).catch(() => undefined);
      }, 200).unref();
    }
    return { referenciaExterna };
  }

  criarTentativa(entrada: EntradaGatewayPagamento): ResultadoGatewayPagamento {
    const agora = this.relogio();
    if (!Number.isFinite(agora.getTime()) || !entrada.pedidoId || !entrada.idempotencyKey ||
      !Number.isSafeInteger(entrada.valorCentavos) || entrada.valorCentavos < 1 ||
      !(entrada.prazoPagamentoEm instanceof Date) || !Number.isFinite(entrada.prazoPagamentoEm.getTime()) ||
      entrada.prazoPagamentoEm.getTime() <= agora.getTime()) {
      throw new ErroGatewayPagamento('VALIDACAO_ENTRADA');
    }
    // Serialização em tupla evita colisões entre pares de identificadores.
    const chave = createHash('sha256').update(JSON.stringify([entrada.pedidoId, entrada.idempotencyKey])).digest('hex');
    const referenciaExterna = `pay_sim_${chave.slice(0, 32)}`;
    if (entrada.forma === 'PIX') {
      return { forma: 'PIX', status: 'PENDENTE', referenciaExterna,
        pixCopiaECola: `sandbox_pix_${chave.slice(0, 32)}`, expiraEm: new Date(entrada.prazoPagamentoEm) };
    }
    if (entrada.forma === 'BOLETO') {
      return { forma: 'BOLETO', status: 'PENDENTE', referenciaExterna,
        boletoLinhaDigitavel: `sandbox_boleto_${chave.slice(0, 32)}`, expiraEm: new Date(entrada.prazoPagamentoEm) };
    }
    if (entrada.forma !== 'CARTAO_CREDITO' || !entrada.cartao) {
      throw new ErroGatewayPagamento('VALIDACAO_ENTRADA');
    }
    const { numero, nomeTitular, validadeMes, validadeAno, cvv } = entrada.cartao;
    if (typeof numero !== 'string' || !/^[0-9]{13,19}$/.test(numero) || !luhnValido(numero) ||
      typeof nomeTitular !== 'string' || nomeTitular.length < 2 || nomeTitular.length > 100 ||
      typeof cvv !== 'string' || !/^[0-9]{3,4}$/.test(cvv) ||
      !Number.isInteger(validadeMes) || validadeMes < 1 || validadeMes > 12 ||
      !Number.isInteger(validadeAno) || validadeAno < 2026 || validadeAno > 2099 ||
      validadeAno < agora.getUTCFullYear() ||
      (validadeAno === agora.getUTCFullYear() && validadeMes < agora.getUTCMonth() + 1) ||
      !Number.isInteger(entrada.parcelas) || entrada.parcelas < 1 || entrada.parcelas > 12) {
      throw new ErroGatewayPagamento('VALIDACAO_ENTRADA');
    }
    const cartaoBandeira = numero.startsWith('4') ? 'VISA' : /^5[1-5]/.test(numero) ? 'MASTERCARD' : 'DESCONHECIDA';
    const cartaoUltimos4 = numero.slice(-4);
    const base = { forma: 'CARTAO_CREDITO' as const, referenciaExterna, cartaoBandeira, cartaoUltimos4 };
    if (numero === '4000000000000069') {
      const instante = agora.getTime();
      for (const [id, expira] of this.timeouts) if (expira <= instante) this.timeouts.delete(id);
      if (!this.timeouts.has(chave)) {
        this.timeouts.set(chave, instante + TTL_TIMEOUT_SIMULADO_MS);
        throw new ErroGatewayPagamento('GATEWAY_TIMEOUT');
      }
    }
    if (numero === '4242424242424242' || numero === '5555555555554444' || numero === '4000000000000069') {
      return { ...base, status: 'APROVADO', aprovadoEm: new Date(agora) };
    }
    const motivoRecusa = numero === '4000000000000002' ? 'Saldo insuficiente'
      : numero === '5100000000000008' ? 'Cartão bloqueado pelo emissor'
      : numero === '4000000000009995' ? 'Cartão vencido ou dados inválidos'
      : 'Cartão não reconhecido no ambiente de testes';
    return { ...base, status: 'RECUSADO', motivoRecusa };
  }
}

function luhnValido(numero: string): boolean {
  let soma = 0;
  for (let i = numero.length - 1; i >= 0; i--) {
    let digito = Number(numero[i]);
    if ((numero.length - i) % 2 === 0) {
      digito *= 2;
      if (digito > 9) digito -= 9;
    }
    soma += digito;
  }
  return soma % 10 === 0;
}
