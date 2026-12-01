import { Inject, Injectable } from '@nestjs/common';
import type { components } from '@loja/contrato';
import type { EntityManager } from 'typeorm';
import { ProblemaException } from '../../common/errors/problema.exception.js';
import type { RespostaIdempotente } from '../../common/idempotencia/idempotencia.js';
import { opcoesParcelamento } from '../catalogo/parcelamento.js';
import { ErroGatewayPagamento, GATEWAY_PAGAMENTO } from './gateway-pagamento.js';
import type { DadosCartaoGateway, GatewayPagamento, ResultadoGatewayPagamento } from './gateway-pagamento.js';
import { COLUNAS_PAGAMENTO, mapearPagamentoSaida, type PagamentoLinha, type PagamentoSaida } from './pagamento-saida.js';

export type CriarPagamentoDto =
  | { forma: 'CARTAO_CREDITO'; parcelas: number; cartao: DadosCartaoGateway }
  | { forma: 'PIX' | 'BOLETO'; parcelas: number };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function falha(status: number, codigo: components['schemas']['CodigoErro'], detail: string): never {
  const title = { 400: 'Dados de entrada inválidos', 404: 'Recurso não encontrado', 422: 'Dados inválidos' }[status];
  throw new ProblemaException({ status, codigo, title: title ?? 'Conflito', detail });
}

/** Corpo usado no hash de idempotência: número completo e CVV nunca entram (RNF-SEG-15). */
export function dtoIdempotente(dto: CriarPagamentoDto) {
  if (dto.forma !== 'CARTAO_CREDITO') return { forma: dto.forma, parcelas: dto.parcelas };
  const { numero, validadeMes, validadeAno } = dto.cartao;
  return { forma: dto.forma, parcelas: dto.parcelas, cartao: { ultimos4: numero.slice(-4), validadeMes, validadeAno } };
}

/** Único ponto de tradução de erros do gateway (GATEWAY_TIMEOUT -> 503). */
export function traduzirErroGateway(erro: unknown): never {
  if (!(erro instanceof ErroGatewayPagamento)) throw erro;
  if (erro.codigo === 'VALIDACAO_ENTRADA')
    falha(400, 'VALIDACAO_ENTRADA', 'Dados do cartão recusados pelo gateway. Confira número, validade e CVV.');
  throw new ProblemaException({
    status: 503,
    codigo: 'GATEWAY_PAGAMENTO_INDISPONIVEL',
    title: 'Gateway de pagamento indisponível',
    detail: 'Não foi possível confirmar o pagamento. Tente de novo com a mesma Idempotency-Key.',
  });
}

type PedidoLinha = {
  id: string;
  numero: string;
  status: string;
  forma_pagamento: string;
  total_centavos: string;
  prazo_pagamento_em: Date | string;
  no_prazo: boolean;
};

@Injectable()
export class CriacaoPagamentoService {
  constructor(@Inject(GATEWAY_PAGAMENTO) private readonly gateway: GatewayPagamento) {}

  /** O chamador é responsável pela transação READ COMMITTED (executarIdempotente) e pelo rollback. */
  async criar(
    m: EntityManager,
    clienteId: string,
    pedidoId: string,
    chave: string,
    dto: CriarPagamentoDto,
  ): Promise<RespostaIdempotente<PagamentoSaida>> {
    if (!UUID.test(pedidoId)) falha(404, 'RECURSO_NAO_ENCONTRADO', 'Pedido não encontrado.');
    const [pedido] = (await m.query(
      `SELECT id, numero, status, forma_pagamento, total_centavos, prazo_pagamento_em, prazo_pagamento_em > now() AS no_prazo
       FROM pedidos WHERE id = $1 AND cliente_id = $2 FOR UPDATE`,
      [pedidoId, clienteId],
    )) as PedidoLinha[];
    if (!pedido) falha(404, 'RECURSO_NAO_ENCONTRADO', 'Pedido não encontrado.');
    if (pedido.status !== 'AGUARDANDO_PAGAMENTO')
      falha(409, 'TRANSICAO_INVALIDA', 'O Pedido não está aguardando pagamento.');
    if (!pedido.no_prazo) falha(409, 'PRAZO_PAGAMENTO_EXPIRADO', 'O Prazo de Pagamento do Pedido venceu.');
    // RN-PAG-04: boleto não troca de meio; PIX e cartão podem alternar dentro do prazo.
    if ((pedido.forma_pagamento === 'BOLETO') !== (dto.forma === 'BOLETO'))
      falha(409, 'FORMA_PAGAMENTO_NAO_PERMITIDA', 'Não é possível trocar de ou para boleto após a criação do Pedido.');

    const [pendente] = (await m.query(
      `SELECT ${COLUNAS_PAGAMENTO} FROM pagamentos WHERE pedido_id = $1 AND status = 'PENDENTE'`,
      [pedido.id],
    )) as PagamentoLinha[];
    if (pendente) {
      // RN-PAG-05 e UC-COM-02 2a: o mesmo PIX/boleto em aberto é reaproveitado.
      if (pendente.forma !== dto.forma)
        falha(409, 'PAGAMENTO_PENDENTE_EXISTENTE', 'Já existe um Pagamento pendente para este Pedido.');
      return { status: 201, corpo: mapearPagamentoSaida(pendente), recursoId: pendente.id };
    }

    const valorCentavos = Number(pedido.total_centavos);
    if (dto.forma === 'CARTAO_CREDITO' ? !(await this.parcelasValidas(m, valorCentavos, dto.parcelas)) : dto.parcelas !== 1)
      falha(422, 'PARCELAMENTO_INVALIDO', 'Parcelamento inválido para este Pedido.');

    let r: ResultadoGatewayPagamento;
    try {
      const base = { pedidoId: pedido.id, idempotencyKey: chave, valorCentavos, prazoPagamentoEm: new Date(pedido.prazo_pagamento_em) };
      r = this.gateway.criarTentativa(
        dto.forma === 'CARTAO_CREDITO' ? { ...base, forma: dto.forma, parcelas: dto.parcelas, cartao: dto.cartao } : { ...base, forma: dto.forma },
      );
    } catch (erro) {
      return traduzirErroGateway(erro);
    }
    const cartao = r.forma === 'CARTAO_CREDITO' ? r : null;
    const [linha] = (await m.query(
      `INSERT INTO pagamentos (pedido_id, forma, status, valor_centavos, parcelas, referencia_externa, cartao_bandeira, cartao_ultimos4,
        pix_copia_e_cola, boleto_linha_digitavel, expira_em, motivo_recusa, aprovado_em)
       VALUES ($1, $2::forma_pagamento, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13) RETURNING ${COLUNAS_PAGAMENTO}`,
      [
        pedido.id,
        r.forma,
        r.status,
        valorCentavos,
        dto.parcelas,
        r.referenciaExterna,
        cartao?.cartaoBandeira ?? null,
        cartao?.cartaoUltimos4 ?? null,
        r.forma === 'PIX' ? r.pixCopiaECola : null,
        r.forma === 'BOLETO' ? r.boletoLinhaDigitavel : null,
        r.forma === 'CARTAO_CREDITO' ? null : r.expiraEm,
        r.status === 'RECUSADO' ? r.motivoRecusa : null,
        r.status === 'APROVADO' ? r.aprovadoEm : null,
      ],
    )) as PagamentoLinha[];
    if (!linha) throw new Error('Pagamento não foi criado.');

    const evento = { pedidoId: pedido.id, numeroPedido: Number(pedido.numero), pagamentoId: linha.id };
    if (r.status === 'APROVADO') {
      const pagos = (await m.query(
        "WITH pagos AS (UPDATE pedidos SET status = 'PAGO', pago_em = $2 WHERE id = $1 AND status = 'AGUARDANDO_PAGAMENTO' RETURNING id) SELECT id FROM pagos",
        [pedido.id, r.aprovadoEm],
      )) as unknown[];
      if (!pagos.length) throw new Error('Pedido mudou de Status durante o pagamento.');
      await m.query(
        "INSERT INTO historico_pedido (pedido_id, status_anterior, status_novo, autor_id, autor_papel) VALUES ($1, 'AGUARDANDO_PAGAMENTO', 'PAGO', NULL, 'SISTEMA')",
        [pedido.id],
      );
      await this.outbox(m, 'PEDIDO_STATUS_ALTERADO', { ...evento, statusAnterior: 'AGUARDANDO_PAGAMENTO', statusNovo: 'PAGO' });
    } else if (r.status === 'RECUSADO') {
      // D-08: o Pedido segue aguardando pagamento sem renovar o prazo.
      await this.outbox(m, 'PAGAMENTO_RECUSADO', { ...evento, motivoRecusa: r.motivoRecusa });
    }
    return { status: 201, corpo: mapearPagamentoSaida(linha), recursoId: linha.id };
  }

  private async parcelasValidas(m: EntityManager, total: number, parcelas: number): Promise<boolean> {
    const [config] = (await m.query('SELECT parcela_minima_centavos FROM configuracoes_loja LIMIT 1')) as Array<{
      parcela_minima_centavos: string;
    }>;
    if (!config) throw new Error('Configuração da loja ausente.');
    return opcoesParcelamento(total, Number(config.parcela_minima_centavos)).some((o) => o.parcelas === parcelas);
  }

  private async outbox(m: EntityManager, tipo: 'PEDIDO_STATUS_ALTERADO' | 'PAGAMENTO_RECUSADO', payload: Record<string, unknown>) {
    await m.query(
      "INSERT INTO outbox_eventos (tipo, agregado_tipo, agregado_id, payload) VALUES ($1, 'PEDIDO', $2, $3::jsonb)",
      [tipo, payload.pedidoId, JSON.stringify(payload)],
    );
  }
}
