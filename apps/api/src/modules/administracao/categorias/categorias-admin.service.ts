import { Inject, Injectable } from '@nestjs/common';
import type { components } from '@loja/contrato';
import { DataSource, QueryFailedError, type EntityManager } from 'typeorm';
import { diffAlteracao, registrarAuditoria } from '../../../common/auditoria/registrar-auditoria.js';
import { ProblemaException, type CodigoErro } from '../../../common/errors/problema.exception.js';

type S = components['schemas'];
export type CriarCategoria = { nome: string; categoriaPaiId?: string | null; ordem?: number };
export type AtualizarCategoria = { nome?: string; ordem?: number };

interface Linha {
  id: string;
  categoria_pai_id: string | null;
  nivel: 1 | 2;
  nome: string;
  slug: string;
  ordem: number;
  total_produtos: number;
}

const COLUNAS = `c.id, c.categoria_pai_id, c.nivel, c.nome, c.slug, c.ordem,
  (SELECT count(*)::int FROM produtos AS p WHERE p.categoria_id = c.id) AS total_produtos
  FROM categorias AS c`;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function problema(status: number, codigo: CodigoErro, detail: string, extensoes?: Record<string, unknown>): never {
  throw new ProblemaException({ status, codigo, title: detail, detail, extensoes });
}

const codigoPg = (e: unknown) => (e instanceof QueryFailedError ? (e.driverError as { code?: string }).code : undefined);

/** Slug da URL (UC-CAT-01): sem acento, minúsculo, hifenizado. Nome só de símbolos não gera slug. */
export function gerarSlug(nome: string): string {
  const slug = nome
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
  if (!slug) problema(400, 'VALIDACAO_ENTRADA', 'O nome precisa ter letras ou números.');
  return slug;
}

/** Monta a árvore; um nó sem pai na seleção (Subcategoria avulsa) vira raiz. */
function montar(linhas: Linha[]): S['CategoriaAdminSaida'][] {
  const nos = new Map<string, S['CategoriaAdminSaida']>();
  for (const l of linhas) {
    const { id, categoria_pai_id: categoriaPaiId, nivel, nome, slug, ordem, total_produtos: totalProdutos } = l;
    nos.set(id, { id, categoriaPaiId, nivel, nome, slug, ordem, totalProdutos, subcategorias: [] });
  }
  const raizes: S['CategoriaAdminSaida'][] = [];
  for (const no of nos.values()) {
    const pai = no.categoriaPaiId ? nos.get(no.categoriaPaiId) : undefined;
    if (!pai) {
      raizes.push(no);
      continue;
    }
    const { subcategorias: _vazias, ...sub } = no;
    pai.subcategorias.push({ ...sub, categoriaPaiId: pai.id, nivel: 2 });
    pai.totalProdutos += no.totalProdutos;
  }
  return raizes;
}

const valores = (l: Pick<Linha, 'categoria_pai_id' | 'nome' | 'slug' | 'ordem'>) => ({
  categoria_pai_id: l.categoria_pai_id, nome: l.nome, slug: l.slug, ordem: l.ordem,
});

/** UC-ADM-01: o banco (uq_categorias_nome, fk_categorias_pai, RESTRICT) segura a corrida; a violação vira o mesmo código. */
@Injectable()
export class CategoriasAdminService {
  constructor(@Inject(DataSource) private readonly dataSource: DataSource) {}

  async listar(): Promise<S['ListaCategoriasAdminSaida']> {
    const linhas = (await this.dataSource.query(`SELECT ${COLUNAS} ORDER BY c.ordem, c.id`)) as Linha[];
    return { itens: montar(linhas) };
  }

  criar(entrada: CriarCategoria): Promise<S['CategoriaAdminSaida']> {
    const nome = entrada.nome.trim();
    const slug = gerarSlug(nome);
    const paiId = entrada.categoriaPaiId ?? null;
    const ordem = entrada.ordem ?? 0;
    return this.dataSource.transaction('READ COMMITTED', async (m) => {
      if (paiId) {
        const pai = (await m.query('SELECT id, nivel FROM categorias WHERE id = $1 FOR SHARE', [paiId])) as Array<{ nivel: number }>;
        if (!pai.length) problema(404, 'RECURSO_NAO_ENCONTRADO', 'Categoria não encontrada.');
        if (pai[0]!.nivel !== 1) {
          problema(422, 'HIERARQUIA_CATEGORIA_INVALIDA', 'Uma Subcategoria não pode conter outra Subcategoria.');
        }
      }
      let criada: Array<{ id: string }>;
      try {
        criada = (await m.query(
          `INSERT INTO categorias (categoria_pai_id, nivel, nivel_pai, nome, slug, ordem)
           VALUES ($1, $2, $3, $4, $5, $6) RETURNING id`,
          [paiId, paiId ? 2 : 1, paiId ? 1 : null, nome, slug, ordem],
        )) as Array<{ id: string }>;
      } catch (erro) {
        this.traduzir(erro);
      }
      const id = criada[0]!.id;
      await registrarAuditoria(m, {
        entidade: 'categorias',
        entidadeId: id,
        acao: 'CRIACAO',
        depois: valores({ categoria_pai_id: paiId, nome, slug, ordem }),
      });
      return this.obter(m, id);
    });
  }

  atualizar(id: string, entrada: AtualizarCategoria): Promise<S['CategoriaAdminSaida']> {
    if (!UUID.test(id)) problema(404, 'RECURSO_NAO_ENCONTRADO', 'Categoria não encontrada.');
    return this.dataSource.transaction('READ COMMITTED', async (m) => {
      const atual = await this.travar(m, id);
      const novo = { ...atual, nome: entrada.nome?.trim() ?? atual.nome, ordem: entrada.ordem ?? atual.ordem };
      const { antes, depois } = diffAlteracao(valores(atual), valores(novo));
      if (Object.keys(depois).length === 0) return this.obter(m, id);
      try {
        await m.query('UPDATE categorias SET nome = $2, ordem = $3, atualizado_em = now() WHERE id = $1', [id, novo.nome, novo.ordem]);
      } catch (erro) {
        this.traduzir(erro);
      }
      await registrarAuditoria(m, { entidade: 'categorias', entidadeId: id, acao: 'ALTERACAO', antes, depois });
      return this.obter(m, id);
    });
  }

  async excluir(id: string): Promise<void> {
    if (!UUID.test(id)) problema(404, 'RECURSO_NAO_ENCONTRADO', 'Categoria não encontrada.');
    await this.dataSource.transaction('READ COMMITTED', async (m) => {
      const atual = await this.travar(m, id);
      await this.exigirVazia(m, id);
      try {
        await m.query('DELETE FROM categorias WHERE id = $1', [id]);
      } catch (erro) {
        if (codigoPg(erro) === '23503') await this.exigirVazia(m, id, true);
        throw erro;
      }
      await registrarAuditoria(m, { entidade: 'categorias', entidadeId: id, acao: 'EXCLUSAO', antes: valores(atual) });
    });
  }

  private async travar(m: EntityManager, id: string): Promise<Linha> {
    const sql = 'SELECT id, categoria_pai_id, nivel, nome, slug, ordem FROM categorias WHERE id = $1 FOR UPDATE';
    const linhas = (await m.query(sql, [id])) as Linha[];
    if (!linhas.length) problema(404, 'RECURSO_NAO_ENCONTRADO', 'Categoria não encontrada.');
    return linhas[0]!;
  }

  /** RN-CAT-03: conta Subcategorias e Produtos, inclusive Desativados. `forcar`: a FK já recusou, então sempre lança. */
  private async exigirVazia(m: EntityManager, id: string, forcar = false): Promise<void> {
    const [c] = (await m.query(
      `SELECT (SELECT count(*)::int FROM categorias WHERE categoria_pai_id = $1) AS total_subcategorias,
              (SELECT count(*)::int FROM produtos p JOIN categorias c ON c.id = p.categoria_id
               WHERE p.categoria_id = $1 OR c.categoria_pai_id = $1) AS total_produtos`,
      [id],
    )) as Array<{ total_subcategorias: number; total_produtos: number }>;
    if (!forcar && !c!.total_subcategorias && !c!.total_produtos) return;
    problema(409, 'CATEGORIA_NAO_VAZIA', 'A Categoria possui Subcategorias ou Produtos vinculados.', {
      totalSubcategorias: c!.total_subcategorias,
      totalProdutos: c!.total_produtos,
    });
  }

  private async obter(m: EntityManager, id: string): Promise<S['CategoriaAdminSaida']> {
    const sql = `SELECT ${COLUNAS} WHERE c.id = $1 OR c.categoria_pai_id = $1 ORDER BY c.ordem, c.id`;
    const linhas = (await m.query(sql, [id])) as Linha[];
    return montar(linhas).find((c) => c.id === id)!;
  }

  private traduzir(erro: unknown): never {
    const code = codigoPg(erro);
    if (code === '23505') problema(409, 'CATEGORIA_DUPLICADA', 'Já existe uma Categoria com esse nome entre as irmãs.');
    if (code === '23503') problema(404, 'RECURSO_NAO_ENCONTRADO', 'Categoria não encontrada.');
    throw erro;
  }
}
