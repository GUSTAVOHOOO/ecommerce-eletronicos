import { Inject, Injectable } from '@nestjs/common';
import type { components } from '@loja/contrato';
import { DataSource } from 'typeorm';

type ListaCategoriasSaida = components['schemas']['ListaCategoriasSaida'];
type CategoriaPublicaSaida = components['schemas']['CategoriaPublicaSaida'];
type SubcategoriaPublicaSaida = components['schemas']['SubcategoriaPublicaSaida'];

interface LinhaCategoria {
  categoria_id: string;
  categoria_nome: string;
  categoria_slug: string;
  categoria_ordem: number;
  subcategoria_id: string | null;
  subcategoria_nome: string | null;
  subcategoria_slug: string | null;
  subcategoria_ordem: number | null;
}

@Injectable()
export class CategoriasService {
  constructor(@Inject(DataSource) private readonly dataSource: DataSource) {}

  async listar(): Promise<ListaCategoriasSaida> {
    const linhas = (await this.dataSource.query(`
      SELECT
        categoria.id AS categoria_id,
        categoria.nome AS categoria_nome,
        categoria.slug AS categoria_slug,
        categoria.ordem AS categoria_ordem,
        subcategoria.id AS subcategoria_id,
        subcategoria.nome AS subcategoria_nome,
        subcategoria.slug AS subcategoria_slug,
        subcategoria.ordem AS subcategoria_ordem
      FROM categorias AS categoria
      LEFT JOIN categorias AS subcategoria
        ON subcategoria.categoria_pai_id = categoria.id
        AND subcategoria.nivel = 2
      WHERE categoria.nivel = 1
      ORDER BY categoria.ordem, categoria.id, subcategoria.ordem, subcategoria.id
    `)) as LinhaCategoria[];

    const categoriasPorId = new Map<string, CategoriaPublicaSaida>();
    const itens: CategoriaPublicaSaida[] = [];

    for (const linha of linhas) {
      let categoria = categoriasPorId.get(linha.categoria_id);
      if (!categoria) {
        categoria = {
          id: linha.categoria_id,
          nome: linha.categoria_nome,
          slug: linha.categoria_slug,
          ordem: linha.categoria_ordem,
          subcategorias: [],
        };
        categoriasPorId.set(linha.categoria_id, categoria);
        itens.push(categoria);
      }

      if (
        linha.subcategoria_id !== null &&
        linha.subcategoria_nome !== null &&
        linha.subcategoria_slug !== null &&
        linha.subcategoria_ordem !== null
      ) {
        const subcategoria: SubcategoriaPublicaSaida = {
          id: linha.subcategoria_id,
          nome: linha.subcategoria_nome,
          slug: linha.subcategoria_slug,
          ordem: linha.subcategoria_ordem,
        };
        categoria.subcategorias.push(subcategoria);
      }
    }

    return { itens };
  }
}
