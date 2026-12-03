import { Inject, Injectable, Logger } from '@nestjs/common';
import type { components } from '@loja/contrato';
import { DataSource, type EntityManager } from 'typeorm';
import { ProblemaException } from '../../common/errors/problema.exception.js';
import { executarIdempotente, TRAVA_IDEMPOTENCIA } from '../../common/idempotencia/idempotencia.js';
import type { RespostaIdempotente, ResultadoIdempotente } from '../../common/idempotencia/idempotencia.js';
import { opcoesParcelamento } from '../catalogo/parcelamento.js';
import { transicionarPedido } from '../pedidos/transicao-pedido.js';
import { EnvioEstornosJob } from './envio-estornos.job.js';
import { EstornosService } from './estornos.service.js';
import { ErroGatewayPagamento, GATEWAY_PAGAMENTO } from './gateway-pagamento.js';
import type { DadosCartaoGateway, GatewayPagamento, ResultadoGatewayPagamento } from './gateway-pagamento.js';
import { COLUNAS_PAGAMENTO, mapearPagamentoSaida, type PagamentoLinha, type PagamentoSaida } from './pagamento-saida.js';

export type CriarPagamentoDto =
  | { forma: 'CARTAO_CREDITO'; parcelas: number; cartao: DadosCartaoGateway }
  | { forma: 'PIX' | 'BOLETO'; parcelas: number };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MOTIVO_ESTORNO_AUTOMATICO = 'Pagamento aprovado após o encerramento do Pedido (RN-PAG-08).';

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
export function traduzirErroGateway(
  erro: unknown,
  contexto?: { forma?: CriarPagamentoDto['forma']; prazoPagamentoEm?: Date; agora?: Date },
): never {
  if (!(erro instanceof ErroGatewayPagamento)) throw erro;
  if (erro.codigo === 'VALIDACAO_ENTRADA') {
    const agora = contexto?.agora ?? new Date();
    if (
      contexto?.prazoPagamentoEm instanceof Date &&
      Number.isFinite(contexto.prazoPagamentoEm.getTime()) &&
      contexto.prazoPagamentoEm.getTime() <= agora.getTime()
    ) {
      falha(409, 'PRAZO_PAGAMENTO_EXPIRADO', 'O Prazo de Pagamento do Pedido venceu.');
    }
    if (contexto?.forma === 'CARTAO_CREDITO') {
      falha(400, 'VALIDACAO_ENTRADA', 'Dados do cartão recusados pelo gateway. Confira número, validade e CVV.');
    }
    falha(400, 'VALIDACAO_ENTRADA', 'Dados do pagamento recusados pelo gateway.');
  }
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
type Resposta = RespostaIdempotente<PagamentoSaida>;
type Aplicado = { resposta: Resposta; estornoId: string | null };

/** Sinal da T1: tudo válido e nada a responder ainda. Leva só o Pedido, nunca o cartão (RNF-SEG-15). */
class SeguirParaGateway {
  constructor(readonly pedido: PedidoLinha) {}
}

const resposta = (linha: PagamentoLinha): Resposta => ({ status: 201, corpo: mapearPagamentoSaida(linha), recursoId: linha.id });

/**
 * UC-COM-02/03/04: o Gateway é chamado sem transação aberta nem linha travada (RNF-CON-04).
 * T1 curta: idempotência (replay), trava e valida o Pedido, sem gravar nada, para que o 503 deixe tudo
 * como estava (contrato, TC-PAG-04). Gateway fora de transação. T2: idempotência de novo (repetição
 * concorrente com a mesma chave), trava, revalida, grava o resultado e conclui a chave.
 * O cartão vive só em memória, nesta chamada.
 */
@Injectable()
export class CriacaoPagamentoService {
  private readonly logger = new Logger(CriacaoPagamentoService.name);

  constructor(
    @Inject(DataSource) private readonly banco: DataSource,
    @Inject(GATEWAY_PAGAMENTO) private readonly gateway: GatewayPagamento,
    @Inject(EstornosService) private readonly estornos: EstornosService,
    @Inject(EnvioEstornosJob) private readonly envioEstornos: EnvioEstornosJob,
  ) {}

  /**
   * Uma tentativa por Pedido de cada vez (RN-PAG-05): advisory lock de SESSÃO por Cliente e Pedido, numa
   * conexão dedicada, da T1 ao fim da T2, sem linha travada durante o Gateway. A mesma conexão segura também
   * a trava da Idempotency-Key, para a mesma chave em andamento seguir em IDEMPOTENCIA_EM_ANDAMENTO.
   * Webhook e cancelamento não usam esta trava.
   */
  async criar(clienteId: string, pedidoId: string, chave: string, dto: CriarPagamentoDto): Promise<ResultadoIdempotente<PagamentoSaida>> {
    const conexao = this.banco.createQueryRunner();
    await conexao.connect();
    try {
      return await this.criarComTrava(conexao.manager, clienteId, pedidoId, chave, dto);
    } finally {
      // Solta as travas mesmo após erro ou timeout do Gateway; sem isso a conexão voltaria travada ao pool.
      try {
        await conexao.query('SELECT pg_advisory_unlock_all()');
      } finally {
        await conexao.release();
      }
    }
  }

  private async criarComTrava(c: EntityManager, clienteId: string, pedidoId: string, chave: string, dto: CriarPagamentoDto) {
    const entrada = { usuarioId: clienteId, chave, operacao: 'CRIAR_PAGAMENTO' as const, recursoEfetivo: pedidoId, dto: dtoIdempotente(dto) };
    // c.transaction usa a conexão dedicada (o EntityManager do QueryRunner), dona das travas de sessão.
    const transacao = (executar: (m: EntityManager) => Promise<Resposta>) =>
      c.transaction('READ COMMITTED', (m) => executarIdempotente(m, entrada, executar));
    const [trava] = (await c.query(
      // $1 sempre como uuid, como em TRAVA_IDEMPOTENCIA: dois casts diferentes no mesmo parâmetro falham no PostgreSQL.
      `SELECT pg_try_advisory_lock(hashtextextended('pagamento:' || ($1::uuid)::text || ':' || $3::text, 0)) AS pedido,
        pg_try_advisory_lock(${TRAVA_IDEMPOTENCIA}) AS chave`,
      [clienteId, chave, pedidoId],
    )) as Array<{ pedido: boolean; chave: boolean }>;
    if (!trava?.pedido) {
      // Chave já concluída responde o replay; a mesma chave em andamento, EM_ANDAMENTO; outra chave, 409. Sem Gateway.
      return transacao(async () =>
        falha(409, 'PAGAMENTO_PENDENTE_EXISTENTE', 'Já existe uma tentativa de Pagamento em andamento para este Pedido.'),
      );
    }
    let pedido: PedidoLinha;
    try {
      // O sinal desfaz a T1 de propósito: ela só leu (e limpou chaves vencidas).
      return await transacao(async (m) => {
        const { pedido: p, pendente } = await this.validar(m, clienteId, pedidoId, dto.forma);
        if (dto.forma !== 'CARTAO_CREDITO' && dto.parcelas !== 1)
          falha(422, 'PARCELAMENTO_INVALIDO', 'Parcelamento inválido para este Pedido.');
        if (pendente) return resposta(pendente);
        const total = Number(p.total_centavos);
        if (dto.forma === 'CARTAO_CREDITO' && !(await this.parcelasValidas(m, total, dto.parcelas)))
          falha(422, 'PARCELAMENTO_INVALIDO', 'Parcelamento inválido para este Pedido.');
        throw new SeguirParaGateway(p);
      });
    } catch (e) {
      if (!(e instanceof SeguirParaGateway)) throw e;
      pedido = e.pedido;
    }
    const r = this.chamarGateway(pedido, chave, dto);
    let estornoId: string | null = null;
    const resultado = await transacao(async (m) => {
      const aplicado = await this.aplicar(m, clienteId, pedidoId, dto.parcelas, r);
      estornoId = aplicado.estornoId;
      return aplicado.resposta;
    });
    // Só depois do commit e sem aguardar, como no webhook; o EnvioEstornosJob cobre falhas.
    if (estornoId) void this.envioEstornos.enviar(estornoId);
    return resultado;
  }

  private chamarGateway(pedido: PedidoLinha, chave: string, dto: CriarPagamentoDto): ResultadoGatewayPagamento {
    const valorCentavos = Number(pedido.total_centavos);
    const prazoPagamentoEm = new Date(pedido.prazo_pagamento_em);
    const base = { pedidoId: pedido.id, idempotencyKey: chave, valorCentavos, prazoPagamentoEm };
    try {
      return this.gateway.criarTentativa(
        dto.forma === 'CARTAO_CREDITO' ? { ...base, forma: dto.forma, parcelas: dto.parcelas, cartao: dto.cartao } : { ...base, forma: dto.forma },
      );
    } catch (erro) {
      return traduzirErroGateway(erro, { forma: dto.forma, prazoPagamentoEm });
    }
  }

  /** Mesmas regras na T1 e na T2 (RN-PAG-03 a 05): o Pedido travado e o PIX/boleto pendente reaproveitável. */
  private async validar(m: EntityManager, clienteId: string, pedidoId: string, forma: CriarPagamentoDto['forma']) {
    const pedido = await this.travar(m, clienteId, pedidoId);
    if (pedido.status !== 'AGUARDANDO_PAGAMENTO')
      falha(409, 'TRANSICAO_INVALIDA', 'O Pedido não está aguardando pagamento.');
    if (!pedido.no_prazo) falha(409, 'PRAZO_PAGAMENTO_EXPIRADO', 'O Prazo de Pagamento do Pedido venceu.');
    // RN-PAG-04: boleto não troca de meio; PIX e cartão podem alternar dentro do prazo.
    if ((pedido.forma_pagamento === 'BOLETO') !== (forma === 'BOLETO'))
      falha(409, 'FORMA_PAGAMENTO_NAO_PERMITIDA', 'Não é possível trocar de ou para boleto após a criação do Pedido.');
    const [pendente] = (await m.query(
      `SELECT ${COLUNAS_PAGAMENTO} FROM pagamentos WHERE pedido_id = $1 AND status = 'PENDENTE'`,
      [pedido.id],
    )) as PagamentoLinha[];
    // RN-PAG-05 e UC-COM-02 2a: o mesmo PIX/boleto em aberto é reaproveitado.
    if (pendente && pendente.forma !== forma)
      falha(409, 'PAGAMENTO_PENDENTE_EXISTENTE', 'Já existe um Pagamento pendente para este Pedido.');
    return { pedido, pendente };
  }

  private async travar(m: EntityManager, clienteId: string, pedidoId: string): Promise<PedidoLinha> {
    if (!UUID.test(pedidoId)) falha(404, 'RECURSO_NAO_ENCONTRADO', 'Pedido não encontrado.');
    const [pedido] = (await m.query(
      `SELECT id, numero, status, forma_pagamento, total_centavos, prazo_pagamento_em, prazo_pagamento_em > now() AS no_prazo
       FROM pedidos WHERE id = $1 AND cliente_id = $2 FOR UPDATE`,
      [pedidoId, clienteId],
    )) as PedidoLinha[];
    if (!pedido) falha(404, 'RECURSO_NAO_ENCONTRADO', 'Pedido não encontrado.');
    return pedido;
  }

  /** T2. Sem cobrança (PIX, boleto, recusa) revalida tudo; cartão aprovado é dinheiro recebido e sempre fica gravado. */
  private async aplicar(m: EntityManager, clienteId: string, pedidoId: string, parcelas: number, r: ResultadoGatewayPagamento): Promise<Aplicado> {
    if (r.status !== 'APROVADO') {
      const { pedido, pendente } = await this.validar(m, clienteId, pedidoId, r.forma);
      if (pendente) return { resposta: resposta(pendente), estornoId: null };
      const linha = await this.inserir(m, pedido, parcelas, r, false);
      // D-08: o Pedido segue aguardando pagamento sem renovar o prazo.
      if (r.status === 'RECUSADO') {
        const evento = { pedidoId: pedido.id, numeroPedido: Number(pedido.numero), pagamentoId: linha.id, motivoRecusa: r.motivoRecusa };
        await this.outbox(m, 'PAGAMENTO_RECUSADO', evento);
      }
      return { resposta: resposta(linha), estornoId: null };
    }
    const pedido = await this.travar(m, clienteId, pedidoId);
    if (pedido.status !== 'AGUARDANDO_PAGAMENTO') {
      // RN-PAG-08 (D-54, como a E2 no webhook): o Pedido encerrou entre a T1 e a T2; o Status não muda
      // e o valor é estornado. Nada pode falhar depois daqui: é o único registro de uma cobrança real.
      const linha = await this.inserir(m, pedido, parcelas, r, true);
      const estorno = await this.estornos.solicitar(m, { pagamentoId: linha.id, motivo: MOTIVO_ESTORNO_AUTOMATICO, solicitadoPorId: null });
      const estornoId = estorno?.id ?? null;
      this.logger.warn({ evento: 'PAGAMENTO_APROVADO_PEDIDO_ENCERRADO', pedidoId: pedido.id, statusPedido: pedido.status, pagamentoId: linha.id, estornoId });
      return { resposta: resposta(linha), estornoId };
    }
    const linha = await this.inserir(m, pedido, parcelas, r, false);
    const t = await transicionarPedido(m, {
      pedidoId: pedido.id,
      para: 'PAGO',
      ator: { papel: 'SISTEMA', usuarioId: null },
      carimbos: { pagoEm: r.aprovadoEm },
      evento: { pagamentoId: linha.id },
    });
    if (!t.mudou) throw new Error('Pedido mudou de Status durante o pagamento.');
    return { resposta: resposta(linha), estornoId: null };
  }

  private async inserir(m: EntityManager, pedido: PedidoLinha, parcelas: number, r: ResultadoGatewayPagamento, duplicado: boolean) {
    const cartao = r.forma === 'CARTAO_CREDITO' ? r : null;
    const [linha] = (await m.query(
      `INSERT INTO pagamentos (pedido_id, forma, status, valor_centavos, parcelas, referencia_externa, cartao_bandeira, cartao_ultimos4,
        pix_copia_e_cola, boleto_linha_digitavel, expira_em, motivo_recusa, aprovado_em, duplicado_para_estorno)
       VALUES ($1, $2::forma_pagamento, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14) RETURNING ${COLUNAS_PAGAMENTO}`,
      [
        pedido.id,
        r.forma,
        r.status,
        Number(pedido.total_centavos),
        parcelas,
        r.referenciaExterna,
        cartao?.cartaoBandeira ?? null,
        cartao?.cartaoUltimos4 ?? null,
        r.forma === 'PIX' ? r.pixCopiaECola : null,
        r.forma === 'BOLETO' ? r.boletoLinhaDigitavel : null,
        r.forma === 'CARTAO_CREDITO' ? null : r.expiraEm,
        r.status === 'RECUSADO' ? r.motivoRecusa : null,
        r.status === 'APROVADO' ? r.aprovadoEm : null,
        duplicado,
      ],
    )) as PagamentoLinha[];
    if (!linha) throw new Error('Pagamento não foi criado.');
    return linha;
  }

  private async parcelasValidas(m: EntityManager, total: number, parcelas: number): Promise<boolean> {
    const [config] = (await m.query('SELECT parcela_minima_centavos FROM configuracoes_loja LIMIT 1')) as Array<{
      parcela_minima_centavos: string;
    }>;
    if (!config) throw new Error('Configuração da loja ausente.');
    return opcoesParcelamento(total, Number(config.parcela_minima_centavos)).some((o) => o.parcelas === parcelas);
  }

  private async outbox(m: EntityManager, tipo: 'PAGAMENTO_RECUSADO', payload: Record<string, unknown>) {
    await m.query(
      "INSERT INTO outbox_eventos (tipo, agregado_tipo, agregado_id, payload) VALUES ($1, 'PEDIDO', $2, $3::jsonb)",
      [tipo, payload.pedidoId, JSON.stringify(payload)],
    );
  }
}
