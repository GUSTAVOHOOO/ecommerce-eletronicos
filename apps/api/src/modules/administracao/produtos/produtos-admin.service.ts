import { randomUUID } from 'node:crypto';
import { Inject, Injectable } from '@nestjs/common';
import type { components } from '@loja/contrato';
import { DataSource, type EntityManager } from 'typeorm';
import { diffAlteracao, registrarAuditoria, type AcaoAuditoria } from '../../../common/auditoria/registrar-auditoria.js';
import { ProblemaException, type CodigoErro } from '../../../common/errors/problema.exception.js';
import { SQL_PROMOCAO_VIGENTE } from '../../catalogo/preco-vigente.js';
import { gerarSlug } from '../categorias/categorias-admin.service.js';

import type { AtualizarProduto, CriarProduto, FiltroProdutos } from './produtos-admin.controller.js';

type S = components['schemas'];
type Saida = S['ProdutoAdminSaida'];
type Especificacao = NonNullable<CriarProduto['especificacoes']>[number];

/** Campo da entrada → coluna editável (e chave na auditoria). O Estoque fica de fora de propósito. */
const COLUNA = {
  categoriaId: 'categoria_id', nome: 'nome', marca: 'marca', descricao: 'descricao', precoCentavos: 'preco_centavos',
  pesoGramas: 'peso_gramas', estoqueMinimo: 'estoque_minimo', garantiaContratualMeses: 'garantia_contratual_meses',
} as const;
const NOMES = Object.values(COLUNA);
type Colunas = Record<string, unknown>;

/** Só o que veio na entrada; `null` é valor (limpa a garantia). */
const paraColunas = (e: AtualizarProduto): Colunas =>
  Object.fromEntries(Object.entries(COLUNA).map(([campo, coluna]) => [coluna, e[campo as keyof typeof COLUNA]]).filter(([, v]) => v !== undefined));

/** A consulta já devolve os nomes do contrato; sobra converter bigint, numeric, datas e a Promoção. */
type Linha = Omit<Saida, 'precoCentavos' | 'notaMedia' | 'abaixoEstoqueMinimo' | 'promocaoVigente' | 'criadoEm' | 'atualizadoEm'> & {
  precoCentavos: string;
  notaMedia: string | null;
  promocaoId: string | null;
  precoPromocionalCentavos: string;
  inicioEm: Date | string;
  fimEm: Date | string;
  criadoEm: Date | string;
  atualizadoEm: Date | string;
};

const SELECT_PRODUTO = `SELECT p.id, p.nome, p.slug, p.marca, p.descricao, c.id AS "categoriaId", c.nome AS "categoriaNome",
  s.id AS "subcategoriaId", s.nome AS "subcategoriaNome", p.preco_centavos AS "precoCentavos", p.peso_gramas AS "pesoGramas",
  p.estoque, p.estoque_minimo AS "estoqueMinimo", p.garantia_contratual_meses AS "garantiaContratualMeses", p.ativo,
  p.nota_media AS "notaMedia", p.total_avaliacoes AS "totalAvaliacoes", p.criado_em AS "criadoEm", p.atualizado_em AS "atualizadoEm",
  pp.id AS "promocaoId", pp.preco_promocional_centavos AS "precoPromocionalCentavos", pp.inicio_em AS "inicioEm", pp.fim_em AS "fimEm",
  COALESCE((SELECT jsonb_agg(jsonb_build_object('id', i.id, 'url', '/imagens/' || i.arquivo, 'arquivo', i.arquivo,
    'ordem', i.ordem, 'principal', i.principal, 'larguraPx', i.largura_px, 'alturaPx', i.altura_px) ORDER BY i.ordem, i.id)
    FROM imagens_produto i WHERE i.produto_id = p.id), '[]'::jsonb) AS imagens,
  COALESCE((SELECT jsonb_agg(jsonb_build_object('nome', e.nome, 'valor', e.valor, 'ordem', e.ordem) ORDER BY e.ordem, e.id)
    FROM especificacoes_produto e WHERE e.produto_id = p.id), '[]'::jsonb) AS especificacoes
  FROM produtos p JOIN categorias s ON s.id = p.categoria_id JOIN categorias c ON c.id = s.categoria_pai_id
  ${SQL_PROMOCAO_VIGENTE}`;

/** strpos em vez de LIKE: o termo não precisa de escape para `%` e `_`. */
const FILTRO = `($1::text IS NULL OR strpos(f_unaccent(lower(p.nome)), f_unaccent(lower($1::text))) > 0
    OR strpos(f_unaccent(lower(p.marca)), f_unaccent(lower($1::text))) > 0)
  AND ($2::uuid IS NULL OR p.categoria_id = $2::uuid) AND ($3::boolean IS NULL OR p.ativo = $3::boolean)
  AND (NOT $4::boolean OR p.estoque <= p.estoque_minimo)`;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const iso = (v: Date | string) => new Date(v).toISOString();

function problema(status: number, codigo: CodigoErro, detail: string): never {
  throw new ProblemaException({ status, codigo, title: detail, detail });
}
const naoEncontrado = () => problema(404, 'RECURSO_NAO_ENCONTRADO', 'Produto não encontrado.');
/** O contrato não declara 400 para o id nas rotas sem corpo: id malformado é um Produto que não existe. */
function exigirUuid(id: string): void {
  if (!UUID.test(id)) naoEncontrado();
}

function saida(linha: Linha): Saida {
  const { promocaoId, precoPromocionalCentavos, inicioEm, fimEm, ...l } = linha;
  return {
    ...l,
    precoCentavos: Number(l.precoCentavos),
    notaMedia: l.notaMedia === null ? null : Number(l.notaMedia),
    abaixoEstoqueMinimo: l.estoque <= l.estoqueMinimo,
    promocaoVigente: promocaoId
      ? { id: promocaoId, precoPromocionalCentavos: Number(precoPromocionalCentavos), inicioEm: iso(inicioEm), fimEm: iso(fimEm) }
      : null,
    criadoEm: iso(l.criadoEm),
    atualizadoEm: iso(l.atualizadoEm),
  };
}

/** Mesma forma e ordem das linhas lidas do banco, para o diff só acusar mudança real. */
const normalizar = (lista: Especificacao[]) =>
  lista.map(({ nome, valor, ordem = 0 }) => ({ nome, valor, ordem })).sort((a, b) => a.ordem - b.ordem);

/** UC-ADM-02: Produtos no painel. O Estoque só muda por Movimentação (RN-EST-01) e Produto nunca é excluído (RN-CAT-07). */
@Injectable()
export class ProdutosAdminService {
  constructor(@Inject(DataSource) private readonly dataSource: DataSource) {}

  listar(f: FiltroProdutos): Promise<S['ProdutosAdminPaginadosSaida']> {
    const filtros = [f.busca || null, f.categoriaId ?? null, f.ativo ?? null, f.abaixoEstoqueMinimo ?? false];
    return this.dataSource.transaction('REPEATABLE READ', async (m) => {
      const linhas = (await m.query(
        `${SELECT_PRODUTO} WHERE ${FILTRO} ORDER BY p.criado_em DESC, p.id LIMIT $5::int OFFSET $6::bigint`,
        [...filtros, f.size, (f.page - 1) * f.size],
      )) as Linha[];
      const [contagem] = (await m.query(`SELECT count(*)::int AS total FROM produtos p WHERE ${FILTRO}`, filtros)) as Array<{
        total: number;
      }>;
      return { itens: linhas.map(saida), page: f.page, size: f.size, total: contagem!.total };
    });
  }

  async detalhar(id: string): Promise<Saida> {
    exigirUuid(id);
    return this.dataSource.transaction('READ COMMITTED', (m) => this.obter(m, id));
  }

  /** `estoque` (0) e `ativo` (false) ficam com o padrão do banco: todo Produto nasce assim (UC-ADM-02, passo 3). */
  criar(e: CriarProduto): Promise<Saida> {
    const colunas = paraColunas({ ...e, estoqueMinimo: e.estoqueMinimo ?? 5, garantiaContratualMeses: e.garantiaContratualMeses ?? null });
    const especificacoes = normalizar(e.especificacoes ?? []);
    const base = gerarSlug(e.nome).slice(0, 200).replace(/-$/, '');
    return this.dataSource.transaction('READ COMMITTED', async (m) => {
      await this.exigirSubcategoria(m, e.categoriaId);
      const id = await this.inserir(m, colunas, base);
      await this.gravarEspecificacoes(m, id, especificacoes);
      await registrarAuditoria(m, {
        entidade: 'produtos',
        entidadeId: id,
        acao: 'CRIACAO',
        depois: { ...colunas, estoque: 0, ativo: false, especificacoes },
      });
      return this.obter(m, id);
    });
  }

  /** O slug (URL) não muda na edição. Pedidos guardam cópia do preço e do nome (RN-PED-02). */
  async atualizar(id: string, e: AtualizarProduto): Promise<Saida> {
    exigirUuid(id);
    return this.dataSource.transaction('READ COMMITTED', async (m) => {
      const { ativo: _ativo, ...lido } = await this.travar(m, id);
      const atual: Colunas = { ...lido, preco_centavos: Number(lido.preco_centavos) }; // bigint chega como texto
      const novo: Colunas = { ...atual, ...paraColunas(e) };
      if (e.categoriaId && e.categoriaId !== atual.categoria_id) await this.exigirSubcategoria(m, e.categoriaId);
      if (Number(novo.preco_centavos) < Number(atual.preco_centavos)) {
        const [promocao] = (await m.query(
          'SELECT 1 FROM promocoes WHERE produto_id = $1 AND fim_em > now() AND preco_promocional_centavos >= $2 LIMIT 1',
          [id, novo.preco_centavos],
        )) as unknown[];
        if (promocao) {
          const mensagem = 'O novo preço não pode ser menor ou igual ao preço de uma Promoção vigente ou agendada. Encerre ou exclua a Promoção antes.';
          throw new ProblemaException({
            status: 422,
            codigo: 'PRECO_PROMOCIONAL_INVALIDO',
            title: mensagem,
            detail: mensagem,
            erros: [{ campo: 'precoCentavos', ponteiro: '/precoCentavos', mensagem }],
          });
        }
      }
      let antes = atual;
      let depois = novo;
      let novas: ReturnType<typeof normalizar> | undefined;
      if (e.especificacoes) {
        const anteriores = (await m.query(
          'SELECT nome, valor, ordem FROM especificacoes_produto WHERE produto_id = $1 ORDER BY ordem, id',
          [id],
        )) as Especificacao[];
        novas = normalizar(e.especificacoes);
        antes = { ...antes, especificacoes: normalizar(anteriores) };
        depois = { ...depois, especificacoes: novas };
      }
      const diff = diffAlteracao(antes, depois);
      if (Object.keys(diff.depois).length === 0) return this.obter(m, id);
      const atribuicoes = NOMES.map((coluna, i) => `${coluna} = $${i + 2}`).join(', ');
      await m.query(`UPDATE produtos SET ${atribuicoes}, atualizado_em = now() WHERE id = $1`, [id, ...NOMES.map((c) => novo[c])]);
      if (novas) {
        await m.query('DELETE FROM especificacoes_produto WHERE produto_id = $1', [id]);
        await this.gravarEspecificacoes(m, id, novas);
      }
      await registrarAuditoria(m, { entidade: 'produtos', entidadeId: id, acao: 'ALTERACAO', ...diff });
      return this.obter(m, id);
    });
  }

  ativar(id: string): Promise<Saida> {
    return this.mudarSituacao(id, true, 'ATIVACAO');
  }

  desativar(id: string): Promise<Saida> {
    return this.mudarSituacao(id, false, 'DESATIVACAO');
  }

  /** A trava no Produto serializa com a remoção de imagem; repetir a ação não grava nem audita. */
  private async mudarSituacao(id: string, ativo: boolean, acao: AcaoAuditoria): Promise<Saida> {
    exigirUuid(id);
    return this.dataSource.transaction('READ COMMITTED', async (m) => {
      const atual = await this.travar(m, id);
      if (atual.ativo === ativo) return this.obter(m, id);
      if (ativo) {
        const [imagens] = (await m.query('SELECT count(*)::int AS total FROM imagens_produto WHERE produto_id = $1', [id])) as Array<{ total: number }>;
        if (!imagens!.total) problema(409, 'PRODUTO_SEM_IMAGEM', 'Envie pelo menos 1 imagem antes de ativar o Produto.');
      }
      await m.query('UPDATE produtos SET ativo = $2, atualizado_em = now() WHERE id = $1', [id, ativo]);
      await registrarAuditoria(m, { entidade: 'produtos', entidadeId: id, acao, antes: { ativo: !ativo }, depois: { ativo } });
      return this.obter(m, id);
    });
  }

  private async travar(m: EntityManager, id: string): Promise<Colunas & { ativo: boolean }> {
    const linhas = (await m.query(`SELECT ${NOMES.join(', ')}, ativo FROM produtos WHERE id = $1 FOR UPDATE`, [id])) as Array<Colunas & { ativo: boolean }>;
    return linhas[0] ?? naoEncontrado();
  }

  /** RN-CAT-02. O FOR SHARE segura a Categoria até o fim da transação. */
  private async exigirSubcategoria(m: EntityManager, id: string): Promise<void> {
    const [categoria] = (await m.query('SELECT nivel FROM categorias WHERE id = $1 FOR SHARE', [id])) as Array<{ nivel: number }>;
    if (!categoria) problema(404, 'RECURSO_NAO_ENCONTRADO', 'Categoria não encontrada.');
    if (categoria.nivel !== 2) problema(422, 'HIERARQUIA_CATEGORIA_INVALIDA', 'O Produto precisa de uma Subcategoria.');
  }

  /** ON CONFLICT não aborta a transação: com o slug em uso, tenta de novo com um sufixo aleatório. */
  private async inserir(m: EntityManager, c: Colunas, base: string): Promise<string> {
    const marcadores = [...NOMES, 'slug'].map((_, i) => `$${i + 1}`).join(', ');
    for (const slug of [base, `${base}-${randomUUID().slice(0, 8)}`]) {
      const [criado] = (await m.query(
        `INSERT INTO produtos (${NOMES.join(', ')}, slug) VALUES (${marcadores}) ON CONFLICT ON CONSTRAINT uq_produtos_slug DO NOTHING RETURNING id`,
        [...NOMES.map((coluna) => c[coluna]), slug],
      )) as Array<{ id: string }>;
      if (criado) return criado.id;
    }
    throw new Error('Não foi possível gerar um slug único para o Produto.');
  }

  private async gravarEspecificacoes(m: EntityManager, id: string, lista: ReturnType<typeof normalizar>): Promise<void> {
    for (const e of lista) {
      await m.query('INSERT INTO especificacoes_produto (produto_id, nome, valor, ordem) VALUES ($1, $2, $3, $4)', [id, e.nome, e.valor, e.ordem]);
    }
  }

  private async obter(m: EntityManager, id: string): Promise<Saida> {
    const [linha] = (await m.query(`${SELECT_PRODUTO} WHERE p.id = $1`, [id])) as Linha[];
    return linha ? saida(linha) : naoEncontrado();
  }
}
