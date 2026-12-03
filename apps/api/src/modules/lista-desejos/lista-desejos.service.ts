import { Inject, Injectable } from '@nestjs/common';
import type { components } from '@loja/contrato';
import { DataSource, QueryFailedError } from 'typeorm';
import { ProblemaException, type CodigoErro } from '../../common/errors/problema.exception.js';
import { SQL_PROMOCAO_VIGENTE } from '../catalogo/preco-vigente.js';

type ItemSaida = components['schemas']['ItemListaDesejosSaida'];
type PaginaSaida = components['schemas']['ListaDesejosPaginadaSaida'];
export interface Linha {
  id: string;
  produto_id: string;
  nome: string;
  slug: string;
  arquivo: string | null;
  preco: string;
  ativo: boolean;
  estoque: number;
  criado_em: Date | string;
}

const LIMITE = 100;
export const SELECT_ITEM = `SELECT i.id, i.produto_id, p.nome, p.slug, img.arquivo, i.criado_em, p.ativo, p.estoque,
  COALESCE(pp.preco_promocional_centavos, p.preco_centavos) AS preco
  FROM itens_lista_desejos i JOIN produtos p ON p.id = i.produto_id ${SQL_PROMOCAO_VIGENTE}
  LEFT JOIN imagens_produto img ON img.produto_id = p.id AND img.principal`;

function falha(status: 404 | 409, codigo: CodigoErro, detail: string): never {
  throw new ProblemaException({
    status,
    codigo,
    title: status === 404 ? 'Recurso não encontrado' : 'Conflito',
    detail,
  });
}
const jaNaLista = () => falha(409, 'ITEM_JA_NA_LISTA_DESEJOS', 'O Produto já está na Lista de Desejos.');

export function mapear(l: Linha): ItemSaida {
  return {
    id: l.id,
    produtoId: l.produto_id,
    produtoNome: l.nome,
    produtoSlug: l.slug,
    imagemPrincipalUrl: l.arquivo ? `/imagens/${l.arquivo}` : null,
    precoAtualCentavos: Number(l.preco),
    produtoDesativado: !l.ativo,
    emEstoque: l.estoque > 0,
    adicionadoEm: new Date(l.criado_em).toISOString(),
  };
}

/** Lista de Desejos (UC-CAR-02): toda consulta e escrita é restrita ao `cliente_id` da sessão (RN-CON-08). */
@Injectable()
export class ListaDesejosService {
  constructor(@Inject(DataSource) private readonly banco: DataSource) {}

  async listar(clienteId: string, f: { page: number; size: number }): Promise<PaginaSaida> {
    const [linhas, [contagem]] = (await Promise.all([
      this.banco.query(
        `${SELECT_ITEM} WHERE i.cliente_id = $1 ORDER BY i.criado_em DESC, i.id DESC LIMIT $2::int OFFSET $3::int`,
        [clienteId, f.size, (f.page - 1) * f.size],
      ),
      this.banco.query('SELECT count(*)::int AS total FROM itens_lista_desejos WHERE cliente_id = $1', [clienteId]),
    ])) as [Linha[], { total: number }[]];
    return { itens: linhas.map(mapear), page: f.page, size: f.size, total: contagem?.total ?? 0 };
  }

  /** Produto inexistente ou desativado é 404 (RN-CAT-08; o contrato não declara outro código). Não reserva Estoque (RN-CAR-06). */
  async adicionar(clienteId: string, produtoId: string): Promise<ItemSaida> {
    return this.banco.transaction(async (m) => {
      // A trava na linha do Cliente serializa as adições concorrentes: o teto de 100 vale sob corrida.
      await m.query('SELECT id FROM usuarios WHERE id = $1 FOR UPDATE', [clienteId]);
      const [produto] = (await m.query('SELECT id FROM produtos WHERE id = $1 AND ativo', [produtoId])) as unknown[];
      if (!produto) falha(404, 'RECURSO_NAO_ENCONTRADO', 'Produto não encontrado.');
      const [lista] = (await m.query(
        'SELECT count(*)::int AS total, COALESCE(bool_or(produto_id = $2), false) AS existe FROM itens_lista_desejos WHERE cliente_id = $1',
        [clienteId, produtoId],
      )) as { total: number; existe: boolean }[];
      if (lista!.existe) jaNaLista();
      if (lista!.total >= LIMITE)
        falha(409, 'LIMITE_LISTA_DESEJOS_ATINGIDO', 'A Lista de Desejos já tem 100 Produtos; remova algum.');
      let id: string;
      try {
        [{ id }] = (await m.query(
          'INSERT INTO itens_lista_desejos (cliente_id, produto_id) VALUES ($1, $2) RETURNING id',
          [clienteId, produtoId],
        )) as [{ id: string }];
      } catch (e) {
        const origem =
          e instanceof QueryFailedError ? (e.driverError as { code?: string; constraint?: string }) : undefined;
        if (origem?.code === '23505' && origem.constraint === 'uq_itens_lista_desejos') return jaNaLista();
        throw e;
      }
      const [item] = (await m.query(`${SELECT_ITEM} WHERE i.id = $1`, [id])) as Linha[];
      return mapear(item!);
    });
  }

  /** Item ausente e item de outro Cliente são indistinguíveis (404, nunca 403). */
  async remover(clienteId: string, produtoId: string): Promise<void> {
    const removidos = (await this.banco.query(
      'WITH removidos AS (DELETE FROM itens_lista_desejos WHERE cliente_id = $1 AND produto_id = $2 RETURNING id) SELECT id FROM removidos',
      [clienteId, produtoId],
    )) as unknown[];
    if (removidos.length === 0) falha(404, 'RECURSO_NAO_ENCONTRADO', 'Produto não está na Lista de Desejos.');
  }
}
