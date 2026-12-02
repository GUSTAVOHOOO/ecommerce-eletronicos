import { Inject, Injectable } from '@nestjs/common';
import type { components } from '@loja/contrato';
import { DataSource, type EntityManager } from 'typeorm';
import { registrarAuditoria } from '../../common/auditoria/registrar-auditoria.js';
import { ProblemaException } from '../../common/errors/problema.exception.js';
import { EnvioEstornosJob } from '../pagamentos/envio-estornos.job.js';
import { EstornosService } from '../pagamentos/estornos.service.js';
import { ConsultaPedidosService } from './consulta-pedidos.service.js';
import { devolverReservas } from './devolucao-reservas.js';
import { listarOcorrenciasDoPedido } from './ocorrencias-saida.js';
import { transicionarPedido, type PedidoTravado } from './transicao-pedido.js';

type S = components['schemas'];
type Ator = { papel: 'CLIENTE' | 'ADMINISTRADOR'; usuarioId: string };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MOTIVO_CLIENTE = 'Cancelamento pelo Cliente';

function naoEncontrado(): never {
  throw new ProblemaException({
    status: 404,
    codigo: 'RECURSO_NAO_ENCONTRADO',
    title: 'Recurso não encontrado',
    detail: 'Pedido não encontrado.',
  });
}

/**
 * UC-COM-06 e UC-ADM-08 (passos 4-5): o mesmo cancelamento para Cliente e Administrador. Numa
 * transação: Status e Histórico, Pagamento pendente cancelado, Estorno de cada Pagamento aprovado
 * (RN-CAN-03) e devolução de Estoque e Cupom (RN-CAN-06). Repetir sobre um Pedido já Cancelado
 * devolve o estado atual sem efeitos (4b). O envio ao Gateway só acontece depois do commit.
 */
@Injectable()
export class CancelamentoPedidoService {
  constructor(
    @Inject(DataSource) private readonly banco: DataSource,
    @Inject(ConsultaPedidosService) private readonly consulta: ConsultaPedidosService,
    @Inject(EstornosService) private readonly estornos: EstornosService,
    @Inject(EnvioEstornosJob) private readonly envio: EnvioEstornosJob,
  ) {}

  cancelarPeloCliente(clienteId: string, pedidoId: string): Promise<S['PedidoDetalheSaida']> {
    return this.cancelar(pedidoId, { papel: 'CLIENTE', usuarioId: clienteId }, null, (m, p) =>
      this.consulta.obterDetalhe(m, p.cliente_id, p.id),
    );
  }

  /** RN-CAN-02: o motivo (já validado) vai para o Histórico, `motivo_cancelamento` e o Estorno. */
  cancelarPeloAdmin(adminId: string, pedidoId: string, motivo: string): Promise<S['PedidoAdminDetalheSaida']> {
    return this.cancelar(pedidoId, { papel: 'ADMINISTRADOR', usuarioId: adminId }, motivo, async (m, p) => {
      const detalhe = await this.consulta.obterDetalhe(m, p.cliente_id, p.id);
      const [cliente] = (await m.query(
        'SELECT id, nome, email, anonimizado_em IS NOT NULL AS anonimizado FROM usuarios WHERE id = $1',
        [p.cliente_id],
      )) as Array<S['ClienteResumoAdminSaida']>;
      if (!cliente) throw new Error('Cliente do Pedido não encontrado.');
      // RN-LOG-06 só conta Pago ou Em Separação; a resposta é sempre de um Pedido Cancelado.
      return { ...detalhe, cliente, atrasado: false, ocorrencias: await listarOcorrenciasDoPedido(m, p.id) };
    });
  }

  private async cancelar<T>(
    pedidoId: string,
    ator: Ator,
    motivo: string | null,
    montar: (m: EntityManager, pedido: PedidoTravado) => Promise<T>,
  ): Promise<T> {
    if (!UUID.test(pedidoId)) return naoEncontrado();
    const criados: string[] = [];
    const saida = await this.banco.transaction('READ COMMITTED', async (m) => {
      if (ator.papel === 'CLIENTE') {
        // Dono conferido sob a mesma trava que a transição usa: Pedido alheio ou inexistente é 404.
        const [dono] = (await m.query('SELECT cliente_id FROM pedidos WHERE id = $1 FOR UPDATE', [
          pedidoId,
        ])) as Array<{ cliente_id: string }>;
        if (dono?.cliente_id !== ator.usuarioId) return naoEncontrado();
      }
      // RN-CAN-05: Enviado ou Entregue dá 409 TRANSICAO_INVALIDA no helper.
      const r = await transicionarPedido(m, {
        pedidoId,
        para: 'CANCELADO',
        ator,
        ...(motivo === null ? {} : { observacao: motivo }),
      });
      if (r.mudou) {
        // Ordem de travas da criação e do webhook: Pedido, Pagamentos, Produtos e Cupom.
        await m.query(`UPDATE pagamentos SET status = 'CANCELADO' WHERE pedido_id = $1 AND status = 'PENDENTE'`, [
          pedidoId,
        ]);
        const aprovados = (await m.query(
          `SELECT id FROM pagamentos WHERE pedido_id = $1 AND status = 'APROVADO' ORDER BY criado_em ASC, id ASC`,
          [pedidoId],
        )) as Array<{ id: string }>;
        for (const { id } of aprovados) {
          const estorno = await this.estornos.solicitar(m, {
            pagamentoId: id,
            motivo: motivo ?? MOTIVO_CLIENTE,
            solicitadoPorId: ator.usuarioId,
          });
          if (estorno) criados.push(estorno.id);
        }
        await devolverReservas(m, pedidoId);
        // RF-ADM-14: só o cancelamento pelo Administrador entra na trilha.
        if (ator.papel === 'ADMINISTRADOR')
          await registrarAuditoria(m, {
            entidade: 'pedidos',
            entidadeId: pedidoId,
            acao: 'ALTERACAO',
            antes: { status: r.de },
            depois: { status: 'CANCELADO', motivo },
          });
      }
      return montar(m, r.pedido);
    });
    // Depois do commit e sem aguardar: `enviar` nunca rejeita e o job cobre a falha (D-57).
    for (const id of criados) void this.envio.enviar(id);
    return saida;
  }
}
