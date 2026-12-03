import { Inject, Injectable } from '@nestjs/common';
import type { components } from '@loja/contrato';
import { DataSource } from 'typeorm';
import { ProblemaException } from '../../common/errors/problema.exception.js';
import { SQL_PROMOCAO_VIGENTE } from './preco-vigente.js';
import type { BuscaProdutos } from './produtos.controller.js';
import { opcoesParcelamento } from './parcelamento.js';

type Resumo = components['schemas']['ProdutoResumoSaida'];
type Detalhe = components['schemas']['ProdutoDetalheSaida'];
type Comparacao = components['schemas']['ComparacaoProdutosSaida'];
type Pagina = { page: number; total: number; itens: Linha[]; sugestoes: string[] };
interface Linha {
  id: string;
  nome: string;
  slug: string;
  marca: string;
  descricao: string;
  ativo: boolean;
  categoria_id: string;
  categoria_nome: string;
  categoria_slug: string;
  subcategoria_id: string;
  subcategoria_nome: string;
  subcategoria_slug: string;
  preco_original: string;
  preco_atual: string;
  promocao_id: string | null;
  inicio_em: Date | null;
  fim_em: Date | null;
  peso_gramas: number;
  estoque: number;
  garantia_contratual_meses: number | null;
  nota_media: string | null;
  total_avaliacoes: number;
  parcela_minima: string;
  max_unidades: number;
  imagens: Detalhe['imagens'];
  especificacoes: Detalhe['especificacoes'];
}
const campos = `p.id, p.nome, p.slug, p.marca, p.descricao, p.ativo,
  c.id AS categoria_id, c.nome AS categoria_nome, c.slug AS categoria_slug,
  s.id AS subcategoria_id, s.nome AS subcategoria_nome, s.slug AS subcategoria_slug,
  p.preco_centavos AS preco_original, COALESCE(pp.preco_promocional_centavos, p.preco_centavos) AS preco_atual,
  pp.id AS promocao_id, pp.inicio_em, pp.fim_em, p.peso_gramas, p.estoque, p.garantia_contratual_meses,
  p.nota_media, p.total_avaliacoes, cfg.parcela_minima_centavos AS parcela_minima,
  cfg.max_unidades_por_produto AS max_unidades`;
const joins = `JOIN categorias s ON s.id = p.categoria_id JOIN categorias c ON c.id = s.categoria_pai_id
  CROSS JOIN configuracoes_loja cfg ${SQL_PROMOCAO_VIGENTE}`;
const agregados = `COALESCE((SELECT jsonb_agg(jsonb_build_object('id', i.id, 'url', '/imagens/' || i.arquivo,
  'arquivo', i.arquivo, 'ordem', i.ordem, 'principal', i.principal, 'larguraPx', i.largura_px, 'alturaPx', i.altura_px)
  ORDER BY i.ordem, i.id) FROM imagens_produto i WHERE i.produto_id = p.id), '[]'::jsonb) AS imagens,
  COALESCE((SELECT jsonb_agg(jsonb_build_object('nome', e.nome, 'valor', e.valor, 'ordem', e.ordem)
  ORDER BY e.ordem, e.id) FROM especificacoes_produto e WHERE e.produto_id = p.id), '[]'::jsonb) AS especificacoes`;

function maxParcelas(preco: number, minimo: number): number {
  return opcoesParcelamento(preco, minimo).length;
}
function resumo(l: Linha): Resumo {
  const preco = Number(l.preco_atual);
  return {
    id: l.id,
    nome: l.nome,
    slug: l.slug,
    marca: l.marca,
    categoriaId: l.categoria_id,
    categoriaNome: l.categoria_nome,
    subcategoriaId: l.subcategoria_id,
    subcategoriaNome: l.subcategoria_nome,
    precoOriginalCentavos: Number(l.preco_original),
    precoAtualCentavos: preco,
    emPromocao: l.promocao_id !== null,
    emEstoque: l.estoque > 0,
    notaMedia: l.nota_media === null ? null : Number(l.nota_media),
    totalAvaliacoes: l.total_avaliacoes,
    imagemPrincipalUrl: l.imagens.find((i) => i.principal)?.url ?? null,
    maxParcelasSemJuros: maxParcelas(preco, Number(l.parcela_minima)),
  };
}
function detalhe(l: Linha): Detalhe {
  const r = resumo(l);
  const preco = r.precoAtualCentavos;
  return {
    id: r.id,
    nome: r.nome,
    slug: r.slug,
    marca: r.marca,
    descricao: l.descricao,
    categoriaId: r.categoriaId,
    categoriaNome: r.categoriaNome,
    categoriaSlug: l.categoria_slug,
    subcategoriaId: r.subcategoriaId,
    subcategoriaNome: r.subcategoriaNome,
    subcategoriaSlug: l.subcategoria_slug,
    precoOriginalCentavos: r.precoOriginalCentavos,
    precoAtualCentavos: preco,
    promocaoVigente:
      l.promocao_id && l.inicio_em && l.fim_em
        ? {
            id: l.promocao_id,
            precoPromocionalCentavos: preco,
            inicioEm: new Date(l.inicio_em).toISOString(),
            fimEm: new Date(l.fim_em).toISOString(),
          }
        : null,
    opcoesParcelamento: opcoesParcelamento(preco, Number(l.parcela_minima)),
    pesoGramas: l.peso_gramas,
    emEstoque: r.emEstoque,
    estoqueDisponivel: l.estoque,
    maxUnidadesPorPedido: l.max_unidades,
    garantiaLegalDias: 90,
    garantiaContratualMeses: l.garantia_contratual_meses,
    notaMedia: r.notaMedia,
    totalAvaliacoes: r.totalAvaliacoes,
    imagens: l.imagens,
    especificacoes: l.especificacoes,
  };
}
function indisponivel(): ProblemaException {
  return new ProblemaException({
    status: 404,
    codigo: 'PRODUTO_INDISPONIVEL',
    title: 'Produto indisponível',
    detail: 'Produto inexistente ou indisponível.',
  });
}

@Injectable()
export class ProdutosService {
  constructor(@Inject(DataSource) private readonly db: DataSource) {}

  async buscar(q: BuscaProdutos): Promise<components['schemas']['BuscaProdutosSaida']> {
    const ordens: Record<BuscaProdutos['ordenacao'], string> = {
      RELEVANCIA: 'relevancia DESC, criado_em DESC, id',
      MENOR_PRECO: 'preco_atual_num ASC, id',
      MAIOR_PRECO: 'preco_atual_num DESC, id',
      MAIS_BEM_AVALIADOS: 'nota_media DESC NULLS LAST, id',
      NOVIDADES: 'criado_em DESC, id',
    };
    const termo = q.busca?.trim() || null;
    const sql = `
      WITH entrada AS (
        SELECT $1::text AS termo,
          f_unaccent(lower($1::text)) AS termo_normalizado,
          plainto_tsquery('portugues_sem_acento', $1::text) AS consulta
      ),
      candidatos AS (
        SELECT p.id FROM produtos p CROSS JOIN entrada
        WHERE p.ativo AND p.busca_vetor @@ entrada.consulta
        UNION
        SELECT p.id FROM produtos p CROSS JOIN entrada
        WHERE p.ativo AND f_unaccent(lower(p.nome)) %> entrada.termo_normalizado
        UNION
        SELECT p.id FROM produtos p
        JOIN categorias s ON s.id = p.categoria_id
        JOIN categorias c ON c.id = s.categoria_pai_id
        CROSS JOIN entrada
        WHERE p.ativo AND (f_unaccent(lower(s.nome)) = entrada.termo_normalizado
          OR f_unaccent(lower(c.nome)) = entrada.termo_normalizado)
      ),
      filtrados AS (SELECT ${campos}, p.criado_em, COALESCE(pp.preco_promocional_centavos,p.preco_centavos) AS preco_atual_num,
        CASE WHEN entrada.termo IS NULL THEN 0 ELSE ts_rank(p.busca_vetor, entrada.consulta) +
          word_similarity(entrada.termo_normalizado, f_unaccent(lower(p.nome))) END AS relevancia
      FROM produtos p ${joins} CROSS JOIN entrada
      WHERE p.ativo AND ($2::uuid IS NULL OR s.id = $2::uuid OR c.id = $2::uuid)
        AND ($3::text IS NULL OR lower(p.marca) = lower($3::text))
        AND ($4::bigint IS NULL OR COALESCE(pp.preco_promocional_centavos,p.preco_centavos) >= $4::bigint)
        AND ($5::bigint IS NULL OR COALESCE(pp.preco_promocional_centavos,p.preco_centavos) <= $5::bigint)
        AND ($6::numeric IS NULL OR p.nota_media >= $6::numeric) AND (NOT $7::boolean OR p.estoque > 0)
        AND (entrada.termo IS NULL OR p.id IN (SELECT id FROM candidatos))),
      contagem AS (SELECT count(*)::int AS total FROM filtrados),
      pagina AS (SELECT GREATEST(1, LEAST($8::bigint, CEIL(total::numeric / $9::int)::bigint))::int AS page, total FROM contagem),
      paginados AS (SELECT * FROM filtrados ORDER BY ${ordens[q.ordenacao]} LIMIT $9::int OFFSET ((SELECT page FROM pagina)-1)*$9::int),
      selecionados AS (SELECT paginados.*, COALESCE((SELECT jsonb_agg(jsonb_build_object('url', '/imagens/' || i.arquivo, 'principal', true))
        FROM imagens_produto i WHERE i.produto_id = paginados.id AND i.principal), '[]'::jsonb) AS imagens FROM paginados)
      SELECT pagina.page, pagina.total, COALESCE((SELECT jsonb_agg(to_jsonb(selecionados) ORDER BY ${ordens[q.ordenacao]}) FROM selecionados), '[]'::jsonb) AS itens,
        CASE WHEN pagina.total = 0 AND $1::text IS NOT NULL THEN COALESCE((SELECT jsonb_agg(nome ORDER BY similaridade DESC, nome) FROM
          (SELECT DISTINCT p.nome, word_similarity(f_unaccent(lower($1::text)), f_unaccent(lower(p.nome))) AS similaridade
           FROM produtos p WHERE p.ativo AND word_similarity(f_unaccent(lower($1::text)), f_unaccent(lower(p.nome))) >= 0.3
           ORDER BY similaridade DESC, p.nome LIMIT 5) sugestoes), '[]'::jsonb) ELSE '[]'::jsonb END AS sugestoes FROM pagina
    `;
    const parametros = [
      termo,
      q.categoriaId ?? null,
      q.marca ?? null,
      q.precoMinCentavos ?? null,
      q.precoMaxCentavos ?? null,
      q.notaMinima ?? null,
      q.emEstoque ?? false,
      q.page,
      q.size,
    ];
    const [resultado] = (
      termo === null
        ? await this.db.query(sql, parametros)
        : await this.db.transaction(async (manager) => {
            // "notbook" tem similaridade ≈ 0,55 com "Notebook", abaixo do padrão 0,60.
            await manager.query('SET LOCAL pg_trgm.word_similarity_threshold = 0.5');
            return manager.query(sql, parametros);
          })
    ) as [Pagina];
    return {
      page: resultado.page,
      size: q.size,
      total: resultado.total,
      itens: resultado.itens.map(resumo),
      sugestoes: resultado.sugestoes,
    };
  }

  async detalhar(slug: string): Promise<Detalhe> {
    if (slug.length > 220 || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)) throw indisponivel();
    const linhas = (await this.db.query(
      `SELECT ${campos}, ${agregados} FROM produtos p ${joins} WHERE p.ativo AND p.slug = $1::text`,
      [slug],
    )) as Linha[];
    if (!linhas[0]) throw indisponivel();
    return detalhe(linhas[0]);
  }

  async comparar(ids: string[]): Promise<Comparacao> {
    const linhas = (await this.db.query(
      `SELECT ${campos}, ${agregados} FROM produtos p ${joins} WHERE p.id = ANY($1::uuid[])`,
      [ids],
    )) as Linha[];
    const porId = new Map(linhas.map((l) => [l.id.toLowerCase(), l]));
    const encontrados = ids.map((id) => porId.get(id.toLowerCase()));
    const referencia = encontrados.find((l) => l?.ativo) ?? encontrados.find((l) => l !== undefined);
    if (!referencia)
      throw new ProblemaException({
        status: 400,
        codigo: 'VALIDACAO_ENTRADA',
        title: 'Dados de entrada inválidos',
        detail: 'Nenhum produto informado foi encontrado.',
      });
    if (encontrados.some((l) => l?.ativo && l.categoria_id !== referencia.categoria_id))
      throw new ProblemaException({
        status: 422,
        codigo: 'CATEGORIAS_DIFERENTES',
        title: 'Categorias diferentes',
        detail: 'Os produtos devem pertencer à mesma categoria.',
      });
    return {
      categoriaId: referencia.categoria_id,
      categoriaNome: referencia.categoria_nome,
      produtos: encontrados.filter((l): l is Linha => !!l && l.ativo).map(detalhe),
      indisponiveis: ids.filter((_, i) => !encontrados[i] || !encontrados[i]?.ativo),
    };
  }
}
