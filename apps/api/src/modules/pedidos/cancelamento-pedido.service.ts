import { Inject, Injectable } from '@nestjs/common';
import type { components } from '@loja/contrato';
import { DataSource, type EntityManager } from 'typeorm';
import { ProblemaException } from '../../common/errors/problema.exception.js';
import { EnvioEstornosJob } from '../pagamentos/envio-estornos.job.js';
import { EstornosService } from '../pagamentos/estornos.service.js';
import { cancelarPedidoNaTransacao, type AtorCancelamento } from './cancelamento-na-transacao.js';
import { ConsultaPedidosService } from './consulta-pedidos.service.js';
import { listarOcorrenciasDoPedido } from './ocorrencias-saida.js';
import { resolverOcorrenciasAbertas } from './resolucao-ocorrencia.js';
import type { PedidoTravado } from './transicao-pedido.js';

type S = components['schemas'];

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function naoEncontrado(): never {
  throw new ProblemaException({
    status: 404,
    codigo: 'RECURSO_NAO_ENCONTRADO',
    title: 'Recurso não encontrado',
    detail: 'Pedido não encontrado.',
  });
}

/**
 * UC-COM-06 e UC-ADM-08 (passos 4-5): o mesmo cancelamento (`cancelarPedidoNaTransacao`) para
 * Cliente e Administrador, numa transação. Repetir sobre um Pedido já Cancelado devolve o estado
 * atual sem efeitos (4b). O envio ao Gateway só acontece depois do commit.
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
    ator: AtorCancelamento,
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
      const r = await cancelarPedidoNaTransacao(m, this.estornos, { pedidoId, ator, motivo });
      criados.push(...r.estornos);
      // Decisão P1: o Administrador fecha a Ocorrência aberta junto; a do Cliente fica para o UC-ADM-09.
      if (r.mudou && ator.papel === 'ADMINISTRADOR' && motivo !== null)
        await resolverOcorrenciasAbertas(m, { pedidoId }, { resolucao: 'PEDIDO_CANCELADO', observacao: motivo, adminId: ator.usuarioId });
      return montar(m, r.pedido);
    });
    // Depois do commit e sem aguardar: `enviar` nunca rejeita e o job cobre a falha (D-57).
    for (const id of criados) void this.envio.enviar(id);
    return saida;
  }
}
