import { Inject, Injectable } from '@nestjs/common';
import type { components } from '@loja/contrato';
import { DataSource } from 'typeorm';
import { ProblemaException } from '../../common/errors/problema.exception.js';

type NotificacaoSaida = components['schemas']['NotificacaoSaida'];
type PaginaSaida = components['schemas']['NotificacoesPaginadasSaida'];
export interface FiltroNotificacoes {
  apenasNaoLidas: boolean;
  page: number;
  size: number;
}
interface Linha {
  id: string;
  tipo: NotificacaoSaida['tipo'];
  titulo: string;
  texto: string;
  pedido_id: string | null;
  produto_id: string | null;
  ocorrencia_id: string | null;
  lida_em: Date | string | null;
  criado_em: Date | string;
}

const COLUNAS = 'id, tipo, titulo, texto, pedido_id, produto_id, ocorrencia_id, lida_em, criado_em';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function mapear(l: Linha): NotificacaoSaida {
  return {
    id: l.id,
    tipo: l.tipo,
    titulo: l.titulo,
    texto: l.texto,
    pedidoId: l.pedido_id,
    produtoId: l.produto_id,
    ocorrenciaId: l.ocorrencia_id,
    lidaEm: l.lida_em === null ? null : new Date(l.lida_em).toISOString(),
    criadoEm: new Date(l.criado_em).toISOString(),
  };
}

function naoEncontrada(): never {
  throw new ProblemaException({
    status: 404,
    codigo: 'RECURSO_NAO_ENCONTRADO',
    title: 'Recurso não encontrado',
    detail: 'Notificação não encontrada.',
  });
}

/** Central de Notificações (UC-COM-08): toda consulta e escrita é restrita ao `usuario_id` da sessão. */
@Injectable()
export class NotificacoesService {
  constructor(@Inject(DataSource) private readonly banco: DataSource) {}

  async listar(usuarioId: string, f: FiltroNotificacoes): Promise<PaginaSaida> {
    const [linhas, [contagem]] = (await Promise.all([
      this.banco.query(
        `SELECT ${COLUNAS} FROM notificacoes
         WHERE usuario_id = $1 AND ($2::boolean IS NOT TRUE OR lida_em IS NULL)
         ORDER BY criado_em DESC, id DESC LIMIT $3::int OFFSET $4::int`,
        [usuarioId, f.apenasNaoLidas, f.size, (f.page - 1) * f.size],
      ),
      this.banco.query(
        `SELECT count(*) FILTER (WHERE $2::boolean IS NOT TRUE OR lida_em IS NULL)::int AS total,
                count(*) FILTER (WHERE lida_em IS NULL)::int AS nao_lidas
         FROM notificacoes WHERE usuario_id = $1`,
        [usuarioId, f.apenasNaoLidas],
      ),
    ])) as [Linha[], { total: number; nao_lidas: number }[]];
    return {
      itens: linhas.map(mapear),
      page: f.page,
      size: f.size,
      total: contagem?.total ?? 0,
      totalNaoLidas: contagem?.nao_lidas ?? 0,
    };
  }

  /** Alheia e inexistente são indistinguíveis (404, nunca 403); o Pedido/Produto referenciado não é consultado. */
  async marcarLida(usuarioId: string, notificacaoId: string): Promise<NotificacaoSaida> {
    if (!UUID.test(notificacaoId)) return naoEncontrada();
    const [linha] = (await this.banco.query(
      `WITH atualizada AS (
         UPDATE notificacoes SET lida_em = COALESCE(lida_em, now())
         WHERE id = $1 AND usuario_id = $2 RETURNING ${COLUNAS}
       ) SELECT ${COLUNAS} FROM atualizada`,
      [notificacaoId, usuarioId],
    )) as Linha[];
    return linha ? mapear(linha) : naoEncontrada();
  }

  async marcarTodasLidas(usuarioId: string): Promise<void> {
    await this.banco.query('UPDATE notificacoes SET lida_em = now() WHERE usuario_id = $1 AND lida_em IS NULL', [
      usuarioId,
    ]);
  }
}
