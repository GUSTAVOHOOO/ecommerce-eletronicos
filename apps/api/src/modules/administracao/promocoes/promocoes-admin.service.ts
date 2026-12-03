import { Inject, Injectable } from '@nestjs/common';
import type { components } from '@loja/contrato';
import { DataSource, type EntityManager, QueryFailedError } from 'typeorm';
import { registrarAuditoria } from '../../../common/auditoria/registrar-auditoria.js';
import { ProblemaException, type CodigoErro, type ProblemaExceptionOpcoes } from '../../../common/errors/problema.exception.js';
import type { CriarPromocao, FiltroPromocoes } from './promocoes-admin.controller.js';

type S = components['schemas'];
type Saida = S['PromocaoSaida'];
type Linha = {
  id: string;
  produto_id: string;
  preco_promocional_centavos: string;
  inicio_em: Date | string;
  fim_em: Date | string;
  criado_em: Date | string;
  vigente: boolean;
};

// Mesmo intervalo `[)` e mesmo relógio (now) do preço vigente público e do ex_promocoes_sem_sobreposicao.
const COLUNAS = `id, produto_id, preco_promocional_centavos, inicio_em, fim_em, criado_em,
  tstzrange(inicio_em, fim_em, '[)') @> now() AS vigente`;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const iso = (v: Date | string) => new Date(v).toISOString();
const [SEM_PRODUTO, SEM_PROMOCAO] = ['Produto não encontrado', 'Promoção não encontrada'];

function problema(status: number, codigo: CodigoErro, detail: string, extra: Partial<ProblemaExceptionOpcoes> = {}): never {
  throw new ProblemaException({ status, codigo, title: detail, detail, ...extra });
}
const naoEncontrado = (o: string): never => problema(404, 'RECURSO_NAO_ENCONTRADO', `${o}.`);
/** O contrato não declara 400 para o id nas rotas sem corpo: id malformado é um recurso que não existe. */
function exigirUuid(id: string, recurso: string): void {
  if (!UUID.test(id)) naoEncontrado(recurso);
}
const precoInvalido = (campo: string, mensagem: string) =>
  problema(422, 'PRECO_PROMOCIONAL_INVALIDO', mensagem, { erros: [{ campo, mensagem }] });

const saida = (l: Linha): Saida => ({
  id: l.id,
  produtoId: l.produto_id,
  precoPromocionalCentavos: Number(l.preco_promocional_centavos),
  inicioEm: iso(l.inicio_em),
  fimEm: iso(l.fim_em),
  vigente: l.vigente,
  criadaEm: iso(l.criado_em),
});

const paraAuditoria = (l: Linha) =>
  ({ produto_id: l.produto_id, preco_promocional_centavos: Number(l.preco_promocional_centavos), inicio_em: iso(l.inicio_em), fim_em: iso(l.fim_em) });

/** UC-ADM-04 3a: o 409 mostra a Promoção em conflito (ProblemaPromocaoSobreposta). */
async function recusarSobreposicao(db: Pick<EntityManager, 'query'>, produtoId: string, e: CriarPromocao): Promise<void> {
  const [outra] = (await db.query(
    `SELECT ${COLUNAS} FROM promocoes WHERE produto_id = $1
     AND tstzrange(inicio_em, fim_em, '[)') && tstzrange($2::timestamptz, $3::timestamptz, '[)') ORDER BY inicio_em LIMIT 1`,
    [produtoId, e.inicioEm, e.fimEm],
  )) as Linha[];
  if (!outra) return;
  const { id, inicioEm, fimEm, precoPromocionalCentavos } = saida(outra);
  problema(409, 'PROMOCAO_SOBREPOSTA', 'O período se sobrepõe a outra Promoção do Produto.', {
    extensoes: { promocaoConflitante: { id, inicioEm, fimEm, precoPromocionalCentavos } },
  });
}

/** UC-ADM-04: Promoções no painel. Pedidos guardam cópia do preço cobrado e não mudam (RN-PED-02). */
@Injectable()
export class PromocoesAdminService {
  constructor(@Inject(DataSource) private readonly dataSource: DataSource) {}

  async listar(produtoId: string, f: FiltroPromocoes): Promise<S['PromocoesPaginadasSaida']> {
    exigirUuid(produtoId, SEM_PRODUTO);
    return this.dataSource.transaction('REPEATABLE READ', async (m) => {
      const [produto] = (await m.query('SELECT id FROM produtos WHERE id = $1', [produtoId])) as unknown[];
      if (!produto) naoEncontrado(SEM_PRODUTO);
      const linhas = (await m.query(
        `SELECT ${COLUNAS} FROM promocoes WHERE produto_id = $1 ORDER BY inicio_em DESC, id LIMIT $2::int OFFSET $3::bigint`,
        [produtoId, f.size, (f.page - 1) * f.size],
      )) as Linha[];
      const [contagem] = (await m.query('SELECT count(*)::int AS total FROM promocoes WHERE produto_id = $1', [produtoId])) as [{ total: number }];
      return { itens: linhas.map(saida), page: f.page, size: f.size, total: contagem.total };
    });
  }

  /** A trava no Produto serializa com a edição do preço e com outras criações; o EXCLUDE segura o que escapar. */
  async criar(adminId: string, produtoId: string, e: CriarPromocao): Promise<Saida> {
    exigirUuid(produtoId, SEM_PRODUTO);
    try {
      return await this.dataSource.transaction('READ COMMITTED', async (m) => {
        const [produto] = (await m.query('SELECT preco_centavos FROM produtos WHERE id = $1 FOR UPDATE', [produtoId])) as [{ preco_centavos: string }?];
        if (!produto) return naoEncontrado(SEM_PRODUTO);
        if (e.precoPromocionalCentavos >= Number(produto.preco_centavos))
          precoInvalido('precoPromocionalCentavos', 'O preço promocional precisa ser menor que o preço do Produto.');
        if (Date.parse(e.fimEm) <= Date.parse(e.inicioEm)) precoInvalido('fimEm', 'O fim precisa ser depois do início.');
        await recusarSobreposicao(m, produtoId, e);
        const [criada] = (await m.query(
          `INSERT INTO promocoes (produto_id, preco_promocional_centavos, inicio_em, fim_em, criado_por_id)
           VALUES ($1, $2, $3, $4, $5) RETURNING ${COLUNAS}`,
          [produtoId, e.precoPromocionalCentavos, e.inicioEm, e.fimEm, adminId],
        )) as Linha[];
        await registrarAuditoria(m, { entidade: 'promocoes', entidadeId: criada!.id, acao: 'CRIACAO', depois: paraAuditoria(criada!) });
        return saida(criada!);
      });
    } catch (erro) {
      // A transação abortou: o conflito é lido por outra conexão.
      if (erro instanceof QueryFailedError && (erro.driverError as { code?: string }).code === '23P01')
        await recusarSobreposicao(this.dataSource, produtoId, e);
      throw erro;
    }
  }

  /** UC-ADM-04 2a. */
  async encerrar(id: string): Promise<Saida> {
    exigirUuid(id, SEM_PROMOCAO);
    return this.dataSource.transaction('READ COMMITTED', async (m) => {
      const atual = await this.travar(m, id);
      if (!atual.vigente) problema(409, 'PROMOCAO_NAO_VIGENTE', 'Só a Promoção vigente pode ser encerrada.');
      const [nova] = (await m.query(
        `WITH x AS (UPDATE promocoes SET fim_em = GREATEST(clock_timestamp(), inicio_em + interval '1 microsecond'), atualizado_em = now() WHERE id = $1 RETURNING *)
         SELECT ${COLUNAS} FROM x`,
        [id],
      )) as Linha[];
      const [antes, depois] = [{ fim_em: iso(atual.fim_em) }, { fim_em: iso(nova!.fim_em) }];
      await registrarAuditoria(m, { entidade: 'promocoes', entidadeId: id, acao: 'ALTERACAO', antes, depois });
      // `now()` permanece no início da transação; no limite de início imediato, fim_em pode ficar
      // um microssegundo à frente desse instante. A operação já encerrou a promoção mesmo assim.
      return saida({ ...nova!, vigente: false });
    });
  }

  /** UC-ADM-04 2b. */
  async excluir(id: string): Promise<void> {
    exigirUuid(id, SEM_PROMOCAO);
    await this.dataSource.transaction('READ COMMITTED', async (m) => {
      const atual = await this.travar(m, id);
      if (atual.iniciada) problema(409, 'PROMOCAO_JA_INICIADA', 'Só a Promoção que ainda não começou pode ser excluída.');
      await m.query('DELETE FROM promocoes WHERE id = $1', [id]);
      await registrarAuditoria(m, { entidade: 'promocoes', entidadeId: id, acao: 'EXCLUSAO', antes: paraAuditoria(atual) });
    });
  }

  private async travar(m: EntityManager, id: string): Promise<Linha & { iniciada: boolean }> {
    const sql = `SELECT ${COLUNAS}, inicio_em <= now() AS iniciada FROM promocoes WHERE id = $1 FOR UPDATE`;
    const linhas = (await m.query(sql, [id])) as Array<Linha & { iniciada: boolean }>;
    return linhas[0] ?? naoEncontrado(SEM_PROMOCAO);
  }
}
