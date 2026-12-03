import { Inject, Injectable } from '@nestjs/common';
import type { components } from '@loja/contrato';
import { DataSource, type EntityManager } from 'typeorm';
import { ProblemaException, type CodigoErro } from '../../../common/errors/problema.exception.js';
import { EnvioEstornosJob } from '../../pagamentos/envio-estornos.job.js';
import { EstornosService } from '../../pagamentos/estornos.service.js';
import { cancelarPedidoNaTransacao } from '../../pedidos/cancelamento-na-transacao.js';
import { mapearOcorrencia, SELECT_OCORRENCIA, type LinhaOcorrencia } from '../../pedidos/ocorrencias-saida.js';
import { resolverOcorrenciasAbertas, type DecisaoOcorrencia } from '../../pedidos/resolucao-ocorrencia.js';
import type { PedidoTravado } from '../../pedidos/transicao-pedido.js';

type S = components['schemas'];
export type FiltroOcorrencias = { status?: S['StatusOcorrencia']; tipo?: S['TipoOcorrencia']; pedidoId?: string; page: number; size: number };
export type EntradaResolucao = Pick<DecisaoOcorrencia, 'resolucao' | 'observacao'>;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const problema = (status: 404 | 409, codigo: CodigoErro, title: string, detail: string, extensoes?: Record<string, unknown>) =>
  new ProblemaException({ status, codigo, title, detail, ...(extensoes ? { extensoes } : {}) });
const naoEncontrada = () => problema(404, 'RECURSO_NAO_ENCONTRADO', 'Recurso não encontrado', 'Ocorrência não encontrada.');

/**
 * UC-ADM-09. A resolução trava o Pedido antes da Ocorrência (a ordem da L2 e do cancelamento) e só
 * muda Ocorrência ABERTA: duas decisões concorrentes se excluem, e a segunda recebe a primeira (4a).
 */
@Injectable()
export class OcorrenciasAdminService {
  constructor(
    @Inject(DataSource) private readonly banco: DataSource,
    @Inject(EstornosService) private readonly estornos: EstornosService,
    @Inject(EnvioEstornosJob) private readonly envio: EnvioEstornosJob,
  ) {}

  listar(f: FiltroOcorrencias): Promise<S['OcorrenciasPaginadasSaida']> {
    const onde = `($1::text IS NULL OR o.status = $1::text) AND ($2::text IS NULL OR o.tipo = $2::text)
    AND ($3::uuid IS NULL OR o.pedido_id = $3::uuid)`;
    const filtros = [f.status ?? null, f.tipo ?? null, f.pedidoId ?? null];
    return this.banco.transaction('REPEATABLE READ', async (m) => {
      await m.query('SET TRANSACTION READ ONLY');
      const linhas = (await m.query(
        `${SELECT_OCORRENCIA} WHERE ${onde} ORDER BY o.criado_em DESC, o.id DESC
        LIMIT $4::int OFFSET $5::bigint`,
        [...filtros, f.size, (f.page - 1) * f.size],
      )) as LinhaOcorrencia[];
      const [contagem] = (await m.query(`SELECT count(*)::int AS total FROM ocorrencias o WHERE ${onde}`, filtros)) as Array<{ total: number }>;
      return { itens: linhas.map(mapearOcorrencia), page: f.page, size: f.size, total: contagem?.total ?? 0 };
    });
  }

  async detalhar(ocorrenciaId: string): Promise<S['OcorrenciaSaida']> {
    if (!UUID.test(ocorrenciaId)) throw naoEncontrada();
    return this.buscar(this.banco, ocorrenciaId);
  }

  private async buscar(m: Pick<EntityManager, 'query'>, ocorrenciaId: string): Promise<S['OcorrenciaSaida']> {
    const [linha] = (await m.query(`${SELECT_OCORRENCIA} WHERE o.id = $1`, [ocorrenciaId])) as LinhaOcorrencia[];
    if (!linha) throw naoEncontrada();
    return mapearOcorrencia(linha);
  }

  async resolver(adminId: string, ocorrenciaId: string, entrada: EntradaResolucao): Promise<S['OcorrenciaSaida']> {
    if (!UUID.test(ocorrenciaId)) throw naoEncontrada();
    const decisao = { ...entrada, adminId };
    const criados: string[] = [];
    const saida = await this.banco.transaction('READ COMMITTED', async (m) => {
      // O Pedido de uma Ocorrência nunca muda: lido sem trava só para travar o Pedido primeiro.
      const [alvo] = (await m.query('SELECT pedido_id FROM ocorrencias WHERE id = $1', [ocorrenciaId])) as Array<{ pedido_id: string }>;
      if (!alvo) throw naoEncontrada();
      const [pedido] = (await m.query('SELECT id, numero, status, cliente_id FROM pedidos WHERE id = $1 FOR UPDATE', [alvo.pedido_id])) as PedidoTravado[];
      if (!pedido) throw new Error('Pedido da Ocorrência não encontrado.');
      if ((await resolverOcorrenciasAbertas(m, { ocorrenciaId }, decisao)).length === 0)
        await this.jaResolvida(m, ocorrenciaId);
      if (entrada.resolucao === 'SEPARACAO_LIBERADA') await this.liberar(m, pedido, decisao);
      else {
        // Decisão P1: Pedido já Cancelado pelo Cliente é no-op aqui, e a resolução só fecha a Ocorrência.
        const r = await cancelarPedidoNaTransacao(m, this.estornos, {
          pedidoId: pedido.id,
          ator: { papel: 'ADMINISTRADOR', usuarioId: adminId },
          motivo: entrada.observacao,
        });
        criados.push(...r.estornos);
      }
      return this.buscar(m, ocorrenciaId);
    });
    // Depois do commit e sem aguardar: `enviar` nunca rejeita e o job cobre a falha (D-57).
    for (const id of criados) void this.envio.enviar(id);
    return saida;
  }

  /** UC-ADM-09 4a: a decisão já tomada vai no corpo (ProblemaOcorrenciaJaResolvida). */
  private async jaResolvida(m: EntityManager, ocorrenciaId: string): Promise<never> {
    const [atual] = (await m.query('SELECT resolucao, resolvida_em FROM ocorrencias WHERE id = $1', [ocorrenciaId])) as Array<{
      resolucao: S['ResolucaoOcorrencia'];
      resolvida_em: Date | string;
    }>;
    if (!atual) throw naoEncontrada();
    const decisao = { resolucao: atual.resolucao, resolvidaEm: new Date(atual.resolvida_em).toISOString() };
    throw problema(409, 'OCORRENCIA_JA_RESOLVIDA', 'Ocorrência já resolvida', 'Outro Administrador já resolveu esta Ocorrência.', decisao);
  }

  /**
   * UC-ADM-09 passo 4: `transicionarPedido` não escreve quando o Status não muda, então a observação
   * entra direto no Histórico com o mesmo Status (o ck_historico_transicao aceita, RN-PED-09).
   */
  private async liberar(m: EntityManager, pedido: PedidoTravado, d: DecisaoOcorrencia): Promise<void> {
    if (pedido.status !== 'PAGO' && pedido.status !== 'EM_SEPARACAO')
      throw problema(409, 'TRANSICAO_INVALIDA', 'Transição inválida', 'O Status atual do Pedido não permite liberar a separação.');
    await m.query(
      `INSERT INTO historico_pedido (pedido_id, status_anterior, status_novo, autor_id, autor_papel, observacao)
      VALUES ($1, $2, $2, $3, 'ADMINISTRADOR', $4)`,
      [pedido.id, pedido.status, d.adminId, d.observacao],
    );
  }
}
