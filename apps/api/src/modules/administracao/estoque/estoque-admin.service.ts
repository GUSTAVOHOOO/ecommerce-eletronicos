import { Inject, Injectable } from '@nestjs/common';
import type { components } from '@loja/contrato';
import { DataSource } from 'typeorm';
import { registrarAuditoria } from '../../../common/auditoria/registrar-auditoria.js';
import { ProblemaException } from '../../../common/errors/problema.exception.js';
import { avisarEstoqueMinimo } from '../../pedidos/estoque-minimo.js';
import type { FiltroMovimentacoes, RegistrarMovimentacao } from './estoque-admin.controller.js';

type S = components['schemas'];
type Saida = S['MovimentacaoEstoqueSaida'];
type Linha = {
  id: string;
  produto_id: string;
  tipo: Saida['tipo'];
  quantidade: number;
  estoque_resultante: number;
  motivo: string;
  pedido_id: string | null;
  autor_id: string | null;
  autor_nome: string | null;
  criado_em: Date | string;
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
// O autor de uma Reserva é o Cliente: anonimizado, aparece só como "Cliente" (como nas Avaliações).
const AUTOR = `LEFT JOIN usuarios u ON u.id = m.autor_id`;
const COLUNAS = `m.*, CASE WHEN u.anonimizado_em IS NOT NULL THEN 'Cliente' ELSE u.nome END AS autor_nome`;

function naoEncontrado(): never {
  throw new ProblemaException({ status: 404, codigo: 'RECURSO_NAO_ENCONTRADO', title: 'Produto não encontrado', detail: 'Produto não encontrado.' });
}
/** O contrato trata id malformado como recurso que não existe (mesma regra das Promoções). */
function exigirUuid(id: string): void {
  if (!UUID.test(id)) naoEncontrado();
}

const saida = (l: Linha): Saida => ({
  id: l.id,
  produtoId: l.produto_id,
  tipo: l.tipo,
  quantidade: Number(l.quantidade),
  estoqueResultante: Number(l.estoque_resultante),
  motivo: l.motivo,
  pedidoId: l.pedido_id,
  autorId: l.autor_id,
  autorNome: l.autor_nome,
  criadoEm: new Date(l.criado_em).toISOString(),
});

/** UC-ADM-03; RN-EST-01, RN-EST-02, RN-EST-05, RN-EST-06, ADR-0005. */
@Injectable()
export class EstoqueAdminService {
  constructor(@Inject(DataSource) private readonly dataSource: DataSource) {}

  async listar(produtoId: string, f: FiltroMovimentacoes): Promise<S['MovimentacoesEstoquePaginadasSaida']> {
    exigirUuid(produtoId);
    return this.dataSource.transaction('REPEATABLE READ', async (m) => {
      const [produto] = (await m.query('SELECT estoque, estoque_minimo FROM produtos WHERE id = $1', [produtoId])) as Array<{
        estoque: number;
        estoque_minimo: number;
      }>;
      if (!produto) return naoEncontrado();
      // `criado_em` é o início da transação e se repete; o id (uuidv7) desempata a paginação.
      const linhas = (await m.query(
        `SELECT ${COLUNAS} FROM movimentacoes_estoque m ${AUTOR} WHERE m.produto_id = $1
         ORDER BY m.criado_em DESC, m.id DESC LIMIT $2::int OFFSET $3::bigint`,
        [produtoId, f.size, (f.page - 1) * f.size],
      )) as Linha[];
      const [contagem] = (await m.query('SELECT count(*)::int AS total FROM movimentacoes_estoque WHERE produto_id = $1', [
        produtoId,
      ])) as [{ total: number }];
      return {
        produtoId,
        estoqueAtual: Number(produto.estoque),
        estoqueMinimo: Number(produto.estoque_minimo),
        itens: linhas.map(saida),
        page: f.page,
        size: f.size,
        total: contagem.total,
      };
    });
  }

  /** A trava no Produto serializa com a Reserva: o ajuste vale sobre o Estoque atual (UC-ADM-03 3b). */
  async registrar(adminId: string, produtoId: string, e: RegistrarMovimentacao): Promise<Saida> {
    exigirUuid(produtoId);
    return this.dataSource.transaction('READ COMMITTED', async (m) => {
      const [produto] = (await m.query('SELECT nome, estoque, estoque_minimo FROM produtos WHERE id = $1 FOR UPDATE', [produtoId])) as Array<{
        nome: string;
        estoque: number;
        estoque_minimo: number;
      }>;
      if (!produto) return naoEncontrado();
      const antes = Number(produto.estoque);
      const depois = antes + e.quantidade;
      if (depois > 2_147_483_647) {
        throw new ProblemaException({
          status: 400,
          codigo: 'VALIDACAO_ENTRADA',
          title: 'Dados de entrada inválidos',
          detail: 'A quantidade resultante excede o limite permitido.',
          erros: [{ campo: 'quantidade', ponteiro: '/quantidade', mensagem: 'A quantidade resultante não pode exceder 2147483647.' }],
        });
      }
      if (depois < 0) {
        const detail = `O ajuste deixaria o Estoque negativo. Estoque atual: ${antes}.`;
        throw new ProblemaException({ status: 409, codigo: 'ESTOQUE_INSUFICIENTE', title: 'Estoque insuficiente', detail, extensoes: { estoqueAtual: antes } });
      }
      await m.query('UPDATE produtos SET estoque = $2, atualizado_em = now() WHERE id = $1', [produtoId, depois]);
      const [criada] = (await m.query(
        `WITH m AS (
           INSERT INTO movimentacoes_estoque (produto_id, tipo, quantidade, estoque_resultante, motivo, autor_id)
           VALUES ($1, $2, $3, $4, $5, $6) RETURNING *
         ) SELECT ${COLUNAS} FROM m ${AUTOR}`,
        [produtoId, e.tipo, e.quantidade, depois, e.motivo, adminId],
      )) as Linha[];
      await avisarEstoqueMinimo(m, { produtoId, nomeProduto: produto.nome, antes, depois, minimo: Number(produto.estoque_minimo) });
      const registro = { produto_id: produtoId, tipo: e.tipo, quantidade: e.quantidade, estoque_resultante: depois, motivo: e.motivo };
      await registrarAuditoria(m, { entidade: 'movimentacoes_estoque', entidadeId: criada!.id, acao: 'CRIACAO', depois: registro });
      return saida(criada!);
    });
  }
}
