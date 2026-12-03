import { Inject, Injectable } from '@nestjs/common';
import type { components } from '@loja/contrato';
import { DataSource, type EntityManager } from 'typeorm';
import { diffAlteracao, registrarAuditoria } from '../../../common/auditoria/registrar-auditoria.js';
import { ProblemaException } from '../../../common/errors/problema.exception.js';
import { recalcularNotaProduto, travarProdutoAvaliado } from '../../avaliacoes/avaliacoes.service.js';

type S = components['schemas'];
export type FiltroAvaliacoes = { nota?: number; produtoId?: string; oculta?: boolean; criadoDe?: string; criadoAte?: string; page: number; size: number };
type Linha = Omit<S['AvaliacaoAdminSaida'], 'ocultadaEm' | 'criadoEm' | 'atualizadoEm'> & { ocultadaEm: Date | null; criadoEm: Date; atualizadoEm: Date };

/** RN-LEG-08: o autor anonimizado aparece como "Cliente", como na página pública. */
const SELECIONAR = `SELECT a.id, a.produto_id AS "produtoId", p.nome AS "produtoNome", a.cliente_id AS "clienteId",
       CASE WHEN u.anonimizado_em IS NOT NULL THEN 'Cliente' ELSE u.nome END AS "autorNome",
       a.nota, a.comentario, a.oculta, a.motivo_ocultacao AS "motivoOcultacao", o.nome AS "ocultadaPorNome",
       a.ocultada_em AS "ocultadaEm", a.criado_em AS "criadoEm", a.atualizado_em AS "atualizadoEm"
  FROM avaliacoes AS a
  JOIN produtos AS p ON p.id = a.produto_id
  JOIN usuarios AS u ON u.id = a.cliente_id
  LEFT JOIN usuarios AS o ON o.id = a.ocultada_por_id`;
const ONDE = `($1::int IS NULL OR a.nota = $1::int) AND ($2::uuid IS NULL OR a.produto_id = $2::uuid)
   AND ($3::boolean IS NULL OR a.oculta = $3::boolean) AND ($4::timestamptz IS NULL OR a.criado_em >= $4::timestamptz)
   AND ($5::timestamptz IS NULL OR a.criado_em <= $5::timestamptz)`;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const naoEncontrada = () =>
  new ProblemaException({ status: 404, codigo: 'RECURSO_NAO_ENCONTRADO', title: 'Recurso não encontrado', detail: 'Avaliação não encontrada.' });

const saida = (l: Linha): S['AvaliacaoAdminSaida'] => ({
  ...l,
  ocultadaEm: l.ocultadaEm?.toISOString() ?? null,
  criadoEm: l.criadoEm.toISOString(),
  atualizadoEm: l.atualizadoEm.toISOString(),
});

/** UC-ADM-10. A Avaliação nunca é apagada, e nota e comentário nunca mudam aqui. */
@Injectable()
export class AvaliacoesAdminService {
  constructor(@Inject(DataSource) private readonly banco: DataSource) {}

  listar(f: FiltroAvaliacoes): Promise<S['AvaliacoesAdminPaginadasSaida']> {
    const filtros = [f.nota ?? null, f.produtoId ?? null, f.oculta ?? null, f.criadoDe ?? null, f.criadoAte ?? null];
    return this.banco.transaction('REPEATABLE READ', async (m) => {
      await m.query('SET TRANSACTION READ ONLY');
      const linhas = (await m.query(`${SELECIONAR} WHERE ${ONDE} ORDER BY a.criado_em DESC, a.id DESC LIMIT $6::int OFFSET $7::bigint`, [
        ...filtros,
        f.size,
        (f.page - 1) * f.size,
      ])) as Linha[];
      const [contagem] = (await m.query(`SELECT count(*)::int AS total FROM avaliacoes AS a WHERE ${ONDE}`, filtros)) as Array<{ total: number }>;
      return { itens: linhas.map(saida), page: f.page, size: f.size, total: contagem?.total ?? 0 };
    });
  }

  ocultar(adminId: string, avaliacaoId: string, motivo: string): Promise<S['AvaliacaoAdminSaida']> {
    const sql = 'UPDATE avaliacoes SET oculta = true, motivo_ocultacao = $2, ocultada_por_id = $3, ocultada_em = now() WHERE id = $1';
    return this.moderar(avaliacaoId, motivo, (m) => m.query(sql, [avaliacaoId, motivo, adminId]));
  }

  /** O modelo de dados 3.2 manda limpar as colunas de ocultação; o histórico fica na auditoria. */
  exibir(avaliacaoId: string): Promise<S['AvaliacaoAdminSaida']> {
    const sql = 'UPDATE avaliacoes SET oculta = false, motivo_ocultacao = NULL, ocultada_por_id = NULL, ocultada_em = NULL WHERE id = $1';
    return this.moderar(avaliacaoId, null, (m) => m.query(sql, [avaliacaoId]));
  }

  /**
   * RN-AVA-04: trava o Produto (a mesma ordem do Cliente) e só então lê a situação. Repetir a decisão
   * é no-op sem auditoria: o contrato não declara 409, e o motivo original é mantido.
   */
  private async moderar(avaliacaoId: string, motivo: string | null, gravar: (m: EntityManager) => Promise<unknown>): Promise<S['AvaliacaoAdminSaida']> {
    if (!UUID.test(avaliacaoId)) throw naoEncontrada();
    return this.banco.transaction('READ COMMITTED', async (m) => {
      // O Produto de uma Avaliação nunca muda: lido sem trava só para saber o que travar.
      const [alvo] = (await m.query('SELECT produto_id FROM avaliacoes WHERE id = $1', [avaliacaoId])) as Array<{ produto_id: string }>;
      if (!alvo) throw naoEncontrada();
      await travarProdutoAvaliado(m, alvo.produto_id);
      const [atual] = (await m.query('SELECT oculta, motivo_ocultacao FROM avaliacoes WHERE id = $1', [avaliacaoId])) as Array<{
        oculta: boolean;
        motivo_ocultacao: string | null;
      }>;
      const oculta = motivo !== null;
      if (atual!.oculta !== oculta) {
        await gravar(m);
        await recalcularNotaProduto(m, alvo.produto_id);
        const diff = diffAlteracao({ oculta: atual!.oculta, motivoOcultacao: atual!.motivo_ocultacao }, { oculta, motivoOcultacao: motivo });
        await registrarAuditoria(m, { entidade: 'avaliacoes', entidadeId: avaliacaoId, acao: 'ALTERACAO', ...diff });
      }
      const [linha] = (await m.query(`${SELECIONAR} WHERE a.id = $1`, [avaliacaoId])) as Linha[];
      return saida(linha!);
    });
  }
}
