/**
 * Apoio dos e2e do Marco 3 (aceite X2): Operador Logístico, Avaliações. Não é um spec.
 *
 * Estende o ambiente de Pedidos com dois Operadores Logísticos autenticados e leva Pedidos
 * reais pelo ciclo de vida só pelas rotas da API: Carrinho (por SQL, como os e2e de Pedido),
 * revisão, POST /v1/pedidos, cartão 4242… aprovado no Gateway Simulado, separação, expedição
 * e entrega. Pedidos criados assim têm `itens_pedido`, que a elegibilidade de Avaliação exige.
 */
import { randomInt } from 'node:crypto';
import { RelayOutboxJob } from '../src/modules/notificacoes/relay-outbox.job.js';
import type { ClienteTeste } from './apoio-pagamentos.js';
import { AmbientePedidos, type ClienteCompra, type ItemCarrinhoTeste } from './apoio-pedidos.js';
import { pendentesDe } from './apoio-sse.js';

/** Cartão de aprovação do Gateway Simulado (docs/guia-desenvolvimento.md 5.1). */
export const CARTAO_APROVA = '4242424242424242';

export interface PedidoCompra {
  id: string;
}

export interface EntradaOcorrencia {
  /** ESTOQUE_DIVERGENTE, AVARIA ou ENDERECO_INVALIDO; texto livre para os casos de 400. */
  tipo: string;
  descricao: string;
}

export interface EntradaExpedicao {
  transportadora: string;
  codigoRastreio: string;
}

export interface LinhaHistorico {
  status_anterior: string | null;
  status_novo: string;
  autor_id: string | null;
  autor_papel: string;
}

/** Código de Rastreio no formato dos Correios, único por chamada. */
export function codigoRastreio(): string {
  return `BR${String(randomInt(100_000_000, 1_000_000_000))}BR`;
}

export class AmbienteLogistica extends AmbientePedidos {
  /** Operadores Logísticos O1 e O2 (TC-LOG-02, TC-LOG-05). */
  operador!: ClienteTeste;
  operador2!: ClienteTeste;

  override async iniciar(): Promise<void> {
    await super.iniciar();
    this.operador = await this.criarUsuarioInternoAutenticado('OPERADOR_LOGISTICO', `log-o1-${this.sufixo}`);
    this.operador2 = await this.criarUsuarioInternoAutenticado('OPERADOR_LOGISTICO', `log-o2-${this.sufixo}`);
  }

  /**
   * Pedido Pago pelas rotas reais: Carrinho só com os itens dados, revisão, POST /v1/pedidos
   * com cartão em 1x e POST /v1/pedidos/:id/pagamentos com o cartão 4242… (aprovação síncrona).
   */
  async pedidoPago(cliente: ClienteCompra, itens: ItemCarrinhoTeste[]): Promise<PedidoCompra> {
    await this.banco.query(
      'DELETE FROM itens_carrinho WHERE carrinho_id IN (SELECT id FROM carrinhos WHERE cliente_id = $1)',
      [cliente.id],
    );
    await this.encherCarrinho(cliente.id, itens);
    const entrada = { enderecoEntregaId: cliente.enderecoId, formaPagamento: 'CARTAO_CREDITO' as const, parcelas: 1 };
    const revisaoHash = await this.revisaoHash(cliente.id, entrada);
    const criado = await this.criarPedidoHttp(cliente.auth, { ...entrada, revisaoHash }).expect(201);
    const pedidoId = criado.body.id as string;
    const pagamento = await this.criarPagamento(cliente.auth, pedidoId, {
      forma: 'CARTAO_CREDITO',
      parcelas: 1,
      cartao: { numero: CARTAO_APROVA, nomeTitular: 'Cliente Logistica', validadeMes: 12, validadeAno: 2030, cvv: '8427' },
    }).expect(201);
    if (pagamento.body.status !== 'APROVADO') throw new Error(`Pagamento não aprovado: ${pagamento.body.status}`);
    const status = await this.statusPedido(pedidoId);
    if (status !== 'PAGO') throw new Error(`Pedido não ficou Pago: ${status}`);
    return { id: pedidoId };
  }

  async pedidoEmSeparacao(cliente: ClienteCompra, itens: ItemCarrinhoTeste[]): Promise<PedidoCompra> {
    const pedido = await this.pedidoPago(cliente, itens);
    await this.separar(this.operador.auth, pedido.id).expect(200);
    return pedido;
  }

  async pedidoEnviado(cliente: ClienteCompra, itens: ItemCarrinhoTeste[]): Promise<PedidoCompra> {
    const pedido = await this.pedidoEmSeparacao(cliente, itens);
    await this.expedir(this.operador.auth, pedido.id).expect(200);
    return pedido;
  }

  async pedidoEntregue(cliente: ClienteCompra, itens: ItemCarrinhoTeste[]): Promise<PedidoCompra> {
    const pedido = await this.pedidoEnviado(cliente, itens);
    await this.entregar(this.operador.auth, pedido.id).expect(200);
    return pedido;
  }

  /** POST /v1/operacao/pedidos/:id/separacao */
  separar(auth: string, pedidoId: string) {
    return this.http().post(`/v1/operacao/pedidos/${pedidoId}/separacao`).set('Authorization', auth);
  }

  /** POST /v1/operacao/pedidos/:id/ocorrencias */
  registrarOcorrencia(
    auth: string,
    pedidoId: string,
    corpo: EntradaOcorrencia = { tipo: 'AVARIA', descricao: 'Caixa violada' },
  ) {
    return this.http().post(`/v1/operacao/pedidos/${pedidoId}/ocorrencias`).set('Authorization', auth).send(corpo);
  }

  /** POST /v1/operacao/pedidos/:id/expedicao (Correios e rastreio único por padrão). */
  expedir(auth: string, pedidoId: string, corpo: EntradaExpedicao = { transportadora: 'CORREIOS', codigoRastreio: codigoRastreio() }) {
    return this.http().post(`/v1/operacao/pedidos/${pedidoId}/expedicao`).set('Authorization', auth).send(corpo);
  }

  /** POST /v1/operacao/pedidos/:id/entrega */
  entregar(auth: string, pedidoId: string) {
    return this.http().post(`/v1/operacao/pedidos/${pedidoId}/entrega`).set('Authorization', auth);
  }

  /** POST /v1/pedidos/:id/cancelamento pelo Cliente dono. */
  cancelarComoCliente(auth: string, pedidoId: string) {
    return this.http().post(`/v1/pedidos/${pedidoId}/cancelamento`).set('Authorization', auth);
  }

  async historico(pedidoId: string): Promise<LinhaHistorico[]> {
    return (await this.banco.query(
      'SELECT status_anterior, status_novo, autor_id, autor_papel FROM historico_pedido WHERE pedido_id = $1 ORDER BY criado_em, id',
      [pedidoId],
    )) as LinhaHistorico[];
  }

  /** Ids dos eventos PEDIDO_STATUS_ALTERADO do Pedido com o `statusNovo` indicado. */
  async eventosDeStatus(pedidoId: string, statusNovo: string): Promise<string[]> {
    const linhas = (await this.banco.query(
      "SELECT id FROM outbox_eventos WHERE agregado_id = $1 AND tipo = 'PEDIDO_STATUS_ALTERADO' AND payload->>'statusNovo' = $2 ORDER BY sequencia",
      [pedidoId, statusNovo],
    )) as Array<{ id: string }>;
    return linhas.map((l) => l.id);
  }

  async ativos(papel: 'ADMINISTRADOR' | 'OPERADOR_LOGISTICO'): Promise<number> {
    return this.contar('SELECT count(*) AS n FROM usuarios WHERE papel = $1 AND ativo', [papel]);
  }

  /**
   * Roda lotes do relay até os eventos indicados saírem do outbox. O outbox é compartilhado
   * e pode ter mais de 50 sobras de outras suítes à frente deles.
   */
  async publicar(eventoIds: string[], maxRodadas = 200): Promise<void> {
    const relay = this.app.get(RelayOutboxJob);
    for (let rodada = 0; (await pendentesDe(this.banco, eventoIds)) > 0; rodada++) {
      if (rodada >= maxRodadas) throw new Error(`Relay não publicou os eventos em ${maxRodadas} lotes`);
      await relay.processarLote();
    }
  }

  async slug(produtoId: string): Promise<string> {
    const [linha] = (await this.banco.query('SELECT slug FROM produtos WHERE id = $1', [produtoId])) as Array<{
      slug: string;
    }>;
    return linha!.slug;
  }
}
