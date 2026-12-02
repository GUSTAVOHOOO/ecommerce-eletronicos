import { Inject, Injectable } from '@nestjs/common';
import type { components } from '@loja/contrato';
import { DataSource, type EntityManager, QueryFailedError } from 'typeorm';
import { diffAlteracao, registrarAuditoria } from '../../../common/auditoria/registrar-auditoria.js';
import { ProblemaException, type CodigoErro, type ProblemaExceptionOpcoes } from '../../../common/errors/problema.exception.js';
import { validarEntrada } from '../../auth/validar-entrada.js';
import { coerenteSchema, type AtualizarCupom, type CriarCupom, type FiltroCupons, type PaginaUsos } from './cupons-admin.schemas.js';

type S = components['schemas'];
type Saida = S['CupomAdminSaida'];
/** As consultas já devolvem os nomes do contrato; sobra converter bigint e datas. */
type Linha = Record<keyof Saida, unknown>;
type LinhaUso = Record<keyof S['UsoCupomSaida'], unknown>;

const CAMPOS = ['codigo', 'tipo', 'valorCentavos', 'percentual', 'tetoDescontoCentavos', 'validoDe', 'validoAte', 'limiteUsos',
  'valorMinimoPedidoCentavos', 'umUsoPorCliente', 'acumulaComPromocao', 'ativo'] as const;
type Campo = (typeof CAMPOS)[number];
/** Coluna (e chave na auditoria) do campo. */
const coluna = (campo: Campo) => campo.replace(/[A-Z]/g, (letra) => `_${letra.toLowerCase()}`);
/** RN-PRC-15: o que ainda muda depois do primeiro uso. */
const LIVRES = ['valido_de', 'valido_ate', 'limite_usos', 'ativo'];

const SELECT_CUPOM = `SELECT c.id, ${CAMPOS.map((campo) => `c.${coluna(campo)} AS "${campo}"`).join(', ')}, c.usos,
  EXISTS (SELECT 1 FROM usos_cupom u WHERE u.cupom_id = c.id) AS "jaUtilizado", c.criado_em AS "criadoEm" FROM cupons c`;
/** strpos em vez de LIKE: dispensa escape. */
const FILTRO = `($1::text IS NULL OR strpos(lower(c.codigo::text), lower($1::text)) > 0) AND ($2::boolean IS NULL OR c.ativo = $2::boolean)`;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const iso = (v: unknown) => new Date(v as Date | string).toISOString();
const numero = (v: unknown) => (v === null ? null : Number(v));

function problema(status: number, codigo: CodigoErro, detail: string, extra: Partial<ProblemaExceptionOpcoes> = {}): never {
  throw new ProblemaException({ status, codigo, title: detail, detail, ...extra });
}
const naoEncontrado = (): never => problema(404, 'RECURSO_NAO_ENCONTRADO', 'Cupom não encontrado.');
const duplicado = (): never => problema(409, 'CUPOM_DUPLICADO', 'Já existe um Cupom com esse código.');
/** O contrato não declara 400 para o id nas rotas sem corpo: id malformado é um Cupom que não existe. */
function exigirUuid(id: string): void {
  if (!UUID.test(id)) naoEncontrado();
}

const saida = (l: Linha) =>
  ({ ...l, valorCentavos: numero(l.valorCentavos), tetoDescontoCentavos: numero(l.tetoDescontoCentavos),
    valorMinimoPedidoCentavos: numero(l.valorMinimoPedidoCentavos), validoDe: iso(l.validoDe), validoAte: iso(l.validoAte), criadoEm: iso(l.criadoEm) }) as Saida;
const saidaUso = (l: LinhaUso) =>
  ({ ...l, numeroPedido: Number(l.numeroPedido), descontoCentavos: Number(l.descontoCentavos), criadoEm: iso(l.criadoEm),
    devolvidoEm: l.devolvidoEm === null ? null : iso(l.devolvidoEm) }) as S['UsoCupomSaida'];

const paraColunas = (c: Partial<Record<Campo, unknown>>) => Object.fromEntries(CAMPOS.map((campo) => [coluna(campo), c[campo] ?? null]));

/** UC-ADM-05: Cupons no painel. */
@Injectable()
export class CuponsAdminService {
  constructor(@Inject(DataSource) private readonly dataSource: DataSource) {}

  listar(f: FiltroCupons): Promise<S['CuponsAdminPaginadosSaida']> {
    const filtros = [f.busca || null, f.ativo ?? null];
    return this.dataSource.transaction('REPEATABLE READ', async (m) => {
      const linhas = (await m.query(
        `${SELECT_CUPOM} WHERE ${FILTRO} ORDER BY c.criado_em DESC, c.id LIMIT $3::int OFFSET $4::bigint`,
        [...filtros, f.size, (f.page - 1) * f.size],
      )) as Linha[];
      const [contagem] = (await m.query(`SELECT count(*)::int AS total FROM cupons c WHERE ${FILTRO}`, filtros)) as [{ total: number }];
      return { itens: linhas.map(saida), page: f.page, size: f.size, total: contagem.total };
    });
  }

  async detalhar(id: string): Promise<Saida> {
    exigirUuid(id);
    return this.dataSource.transaction('READ COMMITTED', (m) => this.obter(m, id));
  }

  criar(adminId: string, e: CriarCupom): Promise<Saida> {
    const colunas = paraColunas({ ...e, ativo: true });
    const nomes = [...Object.keys(colunas), 'criado_por_id'];
    return this.gravar(async (m) => {
      await this.exigirCodigoLivre(m, e.codigo, null);
      const [criado] = (await m.query(
        `INSERT INTO cupons (${nomes.join(', ')}) VALUES (${nomes.map((_, i) => `$${i + 1}`).join(', ')}) RETURNING id`,
        [...Object.values(colunas), adminId],
      )) as [{ id: string }];
      await registrarAuditoria(m, { entidade: 'cupons', entidadeId: criado.id, acao: 'CRIACAO', depois: colunas });
      return this.obter(m, criado.id);
    });
  }

  /**
   * RN-PRC-15. O checkout faz UPDATE nesta mesma linha, então a trava serializa com o uso. `usos_cupom` é
   * lido numa instrução posterior à trava: só assim enxerga o uso confirmado durante a espera.
   */
  async atualizar(id: string, e: AtualizarCupom): Promise<Saida> {
    exigirUuid(id);
    return this.gravar(async (m) => {
      const [travado] = (await m.query('SELECT id FROM cupons WHERE id = $1 FOR UPDATE', [id])) as unknown[];
      if (!travado) naoEncontrado();
      const atual = await this.obter(m, id);
      // Ao trocar o tipo, os campos do tipo anterior caem sem precisar vir como null.
      const base = e.tipo && e.tipo !== atual.tipo ? { ...atual, valorCentavos: null, percentual: null, tetoDescontoCentavos: null } : atual;
      const junto = { ...base, ...e } as Saida;
      const novo: Saida = { ...junto, validoDe: iso(junto.validoDe), validoAte: iso(junto.validoAte) };
      const diff = diffAlteracao(paraColunas(atual), paraColunas(novo));
      const mudou = Object.keys(diff.depois);
      if (!mudou.length) return atual;
      if (atual.jaUtilizado && mudou.some((nome) => !LIVRES.includes(nome)))
        problema(409, 'CUPOM_JA_UTILIZADO', 'Cupom já utilizado: só a validade, o limite de usos e a situação podem mudar.');
      validarEntrada(coerenteSchema, novo);
      // O contrato não tem código próprio, e o ck_cupons_limite não aceita limite abaixo dos usos: erro no campo.
      if (mudou.includes('limite_usos') && novo.limiteUsos !== null && novo.limiteUsos < atual.usos) {
        const mensagem = `O limite não pode ser menor que os ${atual.usos} usos atuais.`;
        problema(400, 'VALIDACAO_ENTRADA', mensagem, { erros: [{ campo: 'limiteUsos', ponteiro: '/limiteUsos', mensagem }] });
      }
      if (mudou.includes('codigo')) await this.exigirCodigoLivre(m, novo.codigo, id);
      const atribuicoes = mudou.map((nome, i) => `${nome} = $${i + 2}`).join(', ');
      await m.query(`UPDATE cupons SET ${atribuicoes} WHERE id = $1`, [id, ...Object.values(diff.depois)]);
      const soSituacao = mudou.length === 1 && mudou[0] === 'ativo';
      const acao = !soSituacao ? 'ALTERACAO' : novo.ativo ? 'ATIVACAO' : 'DESATIVACAO';
      await registrarAuditoria(m, { entidade: 'cupons', entidadeId: id, acao, ...diff });
      return this.obter(m, id);
    });
  }

  /** UC-ADM-05 passo 4 e RN-PRC-14. Cliente anonimizado perde o nome, não o uso. */
  async listarUsos(id: string, p: PaginaUsos): Promise<S['UsosCupomPaginadosSaida']> {
    exigirUuid(id);
    return this.dataSource.transaction('REPEATABLE READ', async (m) => {
      const [cupom] = (await m.query('SELECT id FROM cupons WHERE id = $1', [id])) as unknown[];
      if (!cupom) naoEncontrado();
      const linhas = (await m.query(
        `SELECT u.id, u.pedido_id AS "pedidoId", p.numero AS "numeroPedido", u.cliente_id AS "clienteId",
           CASE WHEN c.anonimizado_em IS NOT NULL THEN 'Cliente' ELSE c.nome END AS "clienteNome",
           u.desconto_centavos AS "descontoCentavos", u.criado_em AS "criadoEm", u.devolvido_em AS "devolvidoEm"
         FROM usos_cupom u JOIN pedidos p ON p.id = u.pedido_id JOIN usuarios c ON c.id = u.cliente_id
         WHERE u.cupom_id = $1 ORDER BY u.criado_em DESC, u.id LIMIT $2::int OFFSET $3::bigint`,
        [id, p.size, (p.page - 1) * p.size],
      )) as LinhaUso[];
      const [totais] = (await m.query(
        `SELECT count(*)::int AS total, count(*) FILTER (WHERE devolvido_em IS NULL)::int AS "totalUsosAtivos",
           count(*) FILTER (WHERE devolvido_em IS NOT NULL)::int AS "totalDevolvidos" FROM usos_cupom WHERE cupom_id = $1`,
        [id],
      )) as [{ total: number; totalUsosAtivos: number; totalDevolvidos: number }];
      return { ...totais, itens: linhas.map(saidaUso), page: p.page, size: p.size };
    });
  }

  /** UC-ADM-05 3a: a corrida que passa pela consulta cai no uq_cupons_codigo. */
  private async gravar(fn: (m: EntityManager) => Promise<Saida>): Promise<Saida> {
    try {
      return await this.dataSource.transaction('READ COMMITTED', fn);
    } catch (erro) {
      if (erro instanceof QueryFailedError && (erro.driverError as { constraint?: string }).constraint === 'uq_cupons_codigo') duplicado();
      throw erro;
    }
  }

  private async exigirCodigoLivre(m: EntityManager, codigo: string, proprio: string | null): Promise<void> {
    const sql = 'SELECT id FROM cupons WHERE codigo = $1::citext AND ($2::uuid IS NULL OR id <> $2::uuid)';
    const [outro] = (await m.query(sql, [codigo, proprio])) as unknown[];
    if (outro) duplicado();
  }

  private async obter(m: EntityManager, id: string): Promise<Saida> {
    const [linha] = (await m.query(`${SELECT_CUPOM} WHERE c.id = $1`, [id])) as Linha[];
    return linha ? saida(linha) : naoEncontrado();
  }
}
