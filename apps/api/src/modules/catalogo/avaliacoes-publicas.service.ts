import { Inject, Injectable, NotFoundException } from '@nestjs/common';
import type { components } from '@loja/contrato';
import { DataSource } from 'typeorm';

type AvaliacoesPublicasPaginadasSaida = components['schemas']['AvaliacoesPublicasPaginadasSaida'];

interface ResultadoConsulta {
  produto_id: string | null;
  page: number;
  total: number;
  itens: AvaliacoesPublicasPaginadasSaida['itens'];
}

@Injectable()
export class AvaliacoesPublicasService {
  constructor(@Inject(DataSource) private readonly banco: DataSource) {}

  async listar(
    produtoId: string,
    page: number,
    size: number,
  ): Promise<AvaliacoesPublicasPaginadasSaida> {
    const [resultado] = (await this.banco.query(
      `WITH produto AS (
         SELECT id FROM produtos WHERE id = $1::uuid AND ativo
       ), visiveis AS (
         SELECT a.id, a.nota, a.comentario, a.criado_em, a.atualizado_em,
                CASE WHEN u.anonimizado_em IS NOT NULL THEN 'Cliente' ELSE u.nome END AS autor_nome
         FROM avaliacoes AS a
         JOIN produto AS p ON p.id = a.produto_id
         JOIN usuarios AS u ON u.id = a.cliente_id
         WHERE NOT a.oculta
       ), total AS (
         SELECT count(*)::integer AS quantidade FROM visiveis
       ), pagina AS (
         SELECT CASE WHEN quantidade = 0 THEN 1
                     ELSE LEAST($2::bigint, GREATEST(1, CEIL(quantidade::numeric / $3::integer)::bigint))::integer
                END AS numero
         FROM total
       ), itens AS (
         SELECT COALESCE(jsonb_agg(jsonb_build_object(
           'id', pagina_avaliacao.id,
           'autorNome', pagina_avaliacao.autor_nome,
           'nota', pagina_avaliacao.nota,
           'comentario', pagina_avaliacao.comentario,
           'criadoEm', pagina_avaliacao.criado_em,
           'atualizadoEm', pagina_avaliacao.atualizado_em
         ) ORDER BY pagina_avaliacao.criado_em DESC, pagina_avaliacao.id DESC), '[]'::jsonb) AS valores
         FROM (
           SELECT v.*
           FROM visiveis AS v
           ORDER BY v.criado_em DESC, v.id DESC
           LIMIT $3::integer OFFSET ((SELECT numero FROM pagina) - 1) * $3::integer
         ) AS pagina_avaliacao
       )
       SELECT (SELECT id FROM produto) AS produto_id,
              pagina.numero AS page,
              total.quantidade AS total,
              COALESCE(itens.valores, '[]'::jsonb) AS itens
       FROM pagina CROSS JOIN total CROSS JOIN itens`,
      [produtoId, page, size],
    )) as ResultadoConsulta[];

    if (!resultado?.produto_id) throw new NotFoundException();
    return {
      itens: resultado.itens,
      page: resultado.page,
      size,
      total: resultado.total,
    };
  }
}
