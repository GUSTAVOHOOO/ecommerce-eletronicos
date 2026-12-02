import { Inject, Injectable } from '@nestjs/common';
import type { components } from '@loja/contrato';
import { DataSource, type EntityManager } from 'typeorm';
import { ProblemaException, type CodigoErro } from '../../common/errors/problema.exception.js';
import { listarOcorrenciasDoPedido } from '../pedidos/ocorrencias-saida.js';
import { transicionarPedido, type PedidoTravado, type StatusPedido } from '../pedidos/transicao-pedido.js';
import { OperacaoPedidosService } from './operacao-pedidos.service.js';

type S = components['schemas'];
type Detalhe = S['PedidoOperacaoDetalheSaida'];
export type EntradaOcorrencia = { tipo: S['TipoOcorrencia']; descricao: string };
export type EntradaExpedicao = { transportadora: S['Transportadora']; codigoRastreio: string };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const OPERADOR = 'OPERADOR_LOGISTICO' as const;

function problema(status: 404 | 409, codigo: CodigoErro, title: string, detail: string): never {
  throw new ProblemaException({ status, codigo, title, detail });
}
const naoEncontrado = () => problema(404, 'RECURSO_NAO_ENCONTRADO', 'Recurso não encontrado', 'Pedido não encontrado.');
const transicaoInvalida = () =>
  problema(409, 'TRANSICAO_INVALIDA', 'Transição inválida', 'O Status atual do Pedido não permite esta mudança.');

/**
 * UC-LOG-01..04: cada ação trava o Pedido (FOR UPDATE) antes de conferir Ocorrência e Status, então
 * um cancelamento concorrente e a ação se excluem (plano §8.7, RN-CAN-05). Toda mudança de Status
 * passa por `transicionarPedido`, e a resposta é remontada na mesma transação.
 */
@Injectable()
export class AcoesLogisticasService {
  constructor(
    @Inject(DataSource) private readonly banco: DataSource,
    @Inject(OperacaoPedidosService) private readonly operacao: OperacaoPedidosService,
  ) {}

  /** 6a: outro Operador já iniciou (`mudou: false`) também é 409, como diz o contrato. */
  iniciarSeparacao(usuarioId: string, pedidoId: string): Promise<Detalhe> {
    return this.transicionar(pedidoId, async (m) => {
      await this.exigirSemOcorrencia(m, pedidoId);
      return this.mudar(m, pedidoId, 'EM_SEPARACAO', usuarioId);
    });
  }

  /** 4c: já Enviado é 409, o que mantém Transportadora e Código de Rastreio imutáveis (D-62). */
  expedir(usuarioId: string, pedidoId: string, envio: EntradaExpedicao): Promise<Detalhe> {
    return this.transicionar(pedidoId, async (m) => {
      await this.exigirSemOcorrencia(m, pedidoId);
      return this.mudar(m, pedidoId, 'ENVIADO', usuarioId, envio);
    });
  }

  /** 6a: já Entregue devolve o estado atual, sem Histórico nem evento novos. */
  confirmarEntrega(usuarioId: string, pedidoId: string): Promise<Detalhe> {
    return this.transicionar(pedidoId, (m) =>
      transicionarPedido(m, { pedidoId, para: 'ENTREGUE', ator: { papel: OPERADOR, usuarioId } }),
    );
  }

  /** RN-LOG-02, RN-LOG-03: a Ocorrência não muda o Status; no máximo uma aberta por Pedido (1b). */
  registrarOcorrencia(usuarioId: string, pedidoId: string, entrada: EntradaOcorrencia): Promise<S['OcorrenciaSaida']> {
    return this.travado(pedidoId, async (m, pedido) => {
      if (pedido.status !== 'PAGO' && pedido.status !== 'EM_SEPARACAO') return transicaoInvalida();
      if (await this.temOcorrenciaAberta(m, pedido.id))
        return problema(409, 'OCORRENCIA_JA_ABERTA', 'Ocorrência já aberta', 'O Pedido já tem uma Ocorrência aberta.');
      const [criada] = (await m.query(
        'INSERT INTO ocorrencias (pedido_id, tipo, descricao, aberta_por_id) VALUES ($1, $2, $3, $4) RETURNING id',
        [pedido.id, entrada.tipo, entrada.descricao, usuarioId],
      )) as Array<{ id: string }>;
      if (!criada) throw new Error('INSERT de Ocorrência sem RETURNING.');
      const payload = { pedidoId: pedido.id, numeroPedido: Number(pedido.numero), ocorrenciaId: criada.id, tipo: entrada.tipo };
      await m.query(
        "INSERT INTO outbox_eventos (tipo, agregado_tipo, agregado_id, payload) VALUES ('OCORRENCIA_ABERTA', 'OCORRENCIA', $1, $2::jsonb)",
        [criada.id, JSON.stringify(payload)],
      );
      const saida = (await listarOcorrenciasDoPedido(m, pedido.id)).find((o) => o.id === criada.id);
      if (!saida) throw new Error('Ocorrência recém-criada não encontrada.');
      return saida;
    });
  }

  private async mudar(
    m: EntityManager,
    pedidoId: string,
    para: StatusPedido,
    usuarioId: string,
    envio?: EntradaExpedicao,
  ): Promise<void> {
    const r = await transicionarPedido(m, {
      pedidoId,
      para,
      ator: { papel: OPERADOR, usuarioId },
      ...(envio ? { envio, evento: { transportadora: envio.transportadora, codigoRastreio: envio.codigoRastreio } } : {}),
    });
    if (r.mudou) return;
    if (para !== 'EM_SEPARACAO') return transicaoInvalida();
    // TC-LOG-02: quem perdeu a corrida sabe quem assumiu (só o nome, sem outro dado pessoal).
    const [quem] = (await m.query(
      `SELECT u.nome FROM historico_pedido h JOIN usuarios u ON u.id = h.autor_id
       WHERE h.pedido_id = $1 AND h.status_anterior = 'PAGO' AND h.status_novo = 'EM_SEPARACAO'
       ORDER BY h.criado_em DESC LIMIT 1`,
      [pedidoId],
    )) as Array<{ nome: string }>;
    if (!quem) return transicaoInvalida();
    return problema(409, 'TRANSICAO_INVALIDA', 'Transição inválida', `A separação já foi iniciada por ${quem.nome}.`);
  }

  private async exigirSemOcorrencia(m: EntityManager, pedidoId: string): Promise<void> {
    if (await this.temOcorrenciaAberta(m, pedidoId))
      problema(409, 'PEDIDO_COM_OCORRENCIA_ABERTA', 'Pedido com Ocorrência aberta', 'O Pedido tem uma Ocorrência aberta (RN-LOG-03).');
  }

  private async temOcorrenciaAberta(m: EntityManager, pedidoId: string): Promise<boolean> {
    const linhas = (await m.query("SELECT 1 FROM ocorrencias WHERE pedido_id = $1 AND status = 'ABERTA' LIMIT 1", [
      pedidoId,
    ])) as unknown[];
    return linhas.length > 0;
  }

  private transicionar(pedidoId: string, acao: (m: EntityManager) => Promise<unknown>): Promise<Detalhe> {
    return this.travado(pedidoId, async (m, pedido) => {
      await acao(m);
      return this.operacao.montarDetalhe(m, pedido.id);
    });
  }

  /** READ COMMITTED com a mesma trava de `transicionarPedido`; inexistente é 404 antes de qualquer conferência. */
  private async travado<T>(pedidoId: string, fn: (m: EntityManager, pedido: PedidoTravado) => Promise<T>): Promise<T> {
    if (!UUID.test(pedidoId)) return naoEncontrado();
    return this.banco.transaction('READ COMMITTED', async (m) => {
      const [pedido] = (await m.query('SELECT id, numero, status, cliente_id FROM pedidos WHERE id = $1 FOR UPDATE', [
        pedidoId,
      ])) as PedidoTravado[];
      return pedido ? fn(m, pedido) : naoEncontrado();
    });
  }
}
