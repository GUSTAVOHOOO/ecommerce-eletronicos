import { Inject, Injectable } from '@nestjs/common';
import type { components } from '@loja/contrato';
import { DataSource, QueryFailedError, type EntityManager } from 'typeorm';
import { ProblemaException } from '../../common/errors/problema.exception.js';

type S = components['schemas'];
export type SalvarAvaliacao = { nota: number; comentario: string | null };

export interface LinhaAvaliacao {
  id: string;
  produto_id: string;
  produto_nome: string;
  produto_slug: string;
  nota: number;
  comentario: string | null;
  oculta: boolean;
  motivo_ocultacao: string | null;
  criado_em: Date;
  atualizado_em: Date;
}

export const SELECIONAR = `SELECT a.id, a.produto_id, p.nome AS produto_nome, p.slug AS produto_slug, a.nota, a.comentario, a.oculta,
       a.motivo_ocultacao, a.criado_em, a.atualizado_em
  FROM avaliacoes AS a JOIN produtos AS p ON p.id = a.produto_id`;

function problema(status: number, codigo: 'AVALIACAO_NAO_PERMITIDA' | 'AVALIACAO_JA_EXISTE' | 'RECURSO_NAO_ENCONTRADO', detail: string): never {
  throw new ProblemaException({ status, codigo, title: detail, detail });
}

export function saida(l: LinhaAvaliacao): S['AvaliacaoClienteSaida'] {
  return {
    id: l.id,
    produtoId: l.produto_id,
    produtoNome: l.produto_nome,
    produtoSlug: l.produto_slug,
    nota: l.nota,
    comentario: l.comentario,
    oculta: l.oculta,
    motivoOcultacao: l.motivo_ocultacao,
    criadoEm: l.criado_em.toISOString(),
    atualizadoEm: l.atualizado_em.toISOString(),
  };
}

/** Serializa, por Produto, tudo o que muda a nota média: criar, editar e moderar Avaliações. */
export async function travarProdutoAvaliado(m: EntityManager, produtoId: string): Promise<void> {
  const achado = await m.query('SELECT id FROM produtos WHERE id = $1 FOR UPDATE', [produtoId]);
  if (!(achado as unknown[]).length) problema(404, 'RECURSO_NAO_ENCONTRADO', 'Produto não encontrado.');
}

/** RN-AVA-04: só as visíveis contam; sem nenhuma, nota nula e total 0 (ck_produtos_nota). */
export async function recalcularNotaProduto(m: EntityManager, produtoId: string): Promise<void> {
  await m.query(
    `UPDATE produtos SET
       total_avaliacoes = (SELECT count(*) FROM avaliacoes WHERE produto_id = $1 AND NOT oculta),
       nota_media = (SELECT round(avg(nota), 2) FROM avaliacoes WHERE produto_id = $1 AND NOT oculta)
     WHERE id = $1`,
    [produtoId],
  );
}

/**
 * UC-COM-07: Avaliações do Cliente. O `FOR UPDATE` no Produto serializa criação, edição e o
 * recálculo de `nota_media`/`total_avaliacoes`, que só conta Avaliações visíveis (RN-AVA-04).
 */
@Injectable()
export class AvaliacoesService {
  constructor(@Inject(DataSource) private readonly banco: DataSource) {}

  criar(clienteId: string, produtoId: string, entrada: SalvarAvaliacao): Promise<S['AvaliacaoClienteSaida']> {
    return this.banco.transaction('READ COMMITTED', async (m) => {
      await travarProdutoAvaliado(m, produtoId);
      const entregue = await m.query(
        `SELECT 1 AS ok FROM pedidos AS p JOIN itens_pedido AS i ON i.pedido_id = p.id
          WHERE p.cliente_id = $1 AND p.status = 'ENTREGUE' AND i.produto_id = $2 LIMIT 1`,
        [clienteId, produtoId],
      );
      if (!(entregue as unknown[]).length) {
        problema(403, 'AVALIACAO_NAO_PERMITIDA', 'Só é possível avaliar um Produto de um Pedido Entregue.');
      }
      const existente = await m.query('SELECT id FROM avaliacoes WHERE cliente_id = $1 AND produto_id = $2', [clienteId, produtoId]);
      if ((existente as unknown[]).length) problema(409, 'AVALIACAO_JA_EXISTE', 'Você já avaliou este Produto.');
      let criada: Array<{ id: string }>;
      try {
        criada = (await m.query(
          'INSERT INTO avaliacoes (cliente_id, produto_id, nota, comentario) VALUES ($1, $2, $3, $4) RETURNING id',
          [clienteId, produtoId, entrada.nota, entrada.comentario],
        )) as Array<{ id: string }>;
      } catch (erro) {
        if (erro instanceof QueryFailedError && (erro.driverError as { code?: string }).code === '23505') {
          problema(409, 'AVALIACAO_JA_EXISTE', 'Você já avaliou este Produto.');
        }
        throw erro;
      }
      await recalcularNotaProduto(m, produtoId);
      return this.obter(m, criada[0]!.id);
    });
  }

  /** Só o autor edita (RN-CON-08); a ocultação não muda (RN-AVA-04/05). */
  editar(clienteId: string, avaliacaoId: string, entrada: SalvarAvaliacao): Promise<S['AvaliacaoClienteSaida']> {
    return this.banco.transaction('READ COMMITTED', async (m) => {
      const [propria] = (await m.query('SELECT id, produto_id FROM avaliacoes WHERE id = $1 AND cliente_id = $2', [
        avaliacaoId,
        clienteId,
      ])) as Array<{ id: string; produto_id: string }>;
      if (!propria) problema(404, 'RECURSO_NAO_ENCONTRADO', 'Avaliação não encontrada.');
      await travarProdutoAvaliado(m, propria.produto_id);
      await m.query('UPDATE avaliacoes SET nota = $2, comentario = $3 WHERE id = $1', [avaliacaoId, entrada.nota, entrada.comentario]);
      await recalcularNotaProduto(m, propria.produto_id);
      return this.obter(m, avaliacaoId);
    });
  }

  /** RN-AVA-05: as ocultas aparecem para o autor, com o motivo. Mais recente primeiro. */
  async listarMinhas(clienteId: string, page: number, size: number): Promise<S['AvaliacoesClientePaginadasSaida']> {
    const [r] = (await this.banco.query(
      `WITH minhas AS (${SELECIONAR} WHERE a.cliente_id = $1)
       SELECT (SELECT count(*)::integer FROM minhas) AS total,
              COALESCE((SELECT jsonb_agg(jsonb_build_object(
                'id', t.id, 'produtoId', t.produto_id, 'produtoNome', t.produto_nome, 'produtoSlug', t.produto_slug, 'nota', t.nota,
                'comentario', t.comentario, 'oculta', t.oculta, 'motivoOcultacao', t.motivo_ocultacao,
                'criadoEm', t.criado_em, 'atualizadoEm', t.atualizado_em) ORDER BY t.criado_em DESC, t.id DESC)
                FROM (SELECT * FROM minhas ORDER BY criado_em DESC, id DESC LIMIT $3::integer OFFSET ($2::integer - 1) * $3::integer) AS t
              ), '[]'::jsonb) AS itens`,
      [clienteId, page, size],
    )) as Array<{ total: number; itens: S['AvaliacaoClienteSaida'][] }>;
    return { itens: r!.itens, page, size, total: r!.total };
  }

  private async obter(m: EntityManager, id: string): Promise<S['AvaliacaoClienteSaida']> {
    const [linha] = (await m.query(`${SELECIONAR} WHERE a.id = $1`, [id])) as LinhaAvaliacao[];
    return saida(linha!);
  }
}
