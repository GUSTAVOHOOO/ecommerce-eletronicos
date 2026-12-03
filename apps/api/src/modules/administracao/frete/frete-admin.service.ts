import { Inject, Injectable } from '@nestjs/common';
import type { components } from '@loja/contrato';
import { DataSource, type EntityManager, QueryFailedError } from 'typeorm';
import { diffAlteracao, registrarAuditoria } from '../../../common/auditoria/registrar-auditoria.js';
import { type ErroCampo, ProblemaException } from '../../../common/errors/problema.exception.js';
import type { AtualizarConfiguracoes, AtualizarRegiao } from './frete-admin.controller.js';

type S = components['schemas'];
type Faixa = AtualizarRegiao['faixas'][number];
type Regiao = { id: string; digito_cep: string; prazo_entrega_dias_uteis: number };
type LinhaFaixa = { id: string; regiao_frete_id: string; peso_min_gramas: number; peso_max_gramas: number | null; valor_centavos: string };
type Config = {
  id: string;
  frete_gratis_acima_de_centavos: string;
  max_unidades_por_produto: number;
  max_pedidos_aguardando: number;
  parcela_minima_centavos: string;
  atualizado_em: Date | string;
};

const REGIOES = 'SELECT id, digito_cep, prazo_entrega_dias_uteis FROM regioes_frete';
const FAIXAS = 'SELECT id, regiao_frete_id, peso_min_gramas, peso_max_gramas, valor_centavos FROM faixas_frete';
const COLUNAS_CONFIG = `id, frete_gratis_acima_de_centavos, max_unidades_por_produto, max_pedidos_aguardando,
  parcela_minima_centavos, atualizado_em`;
const CONFIG = `SELECT ${COLUNAS_CONFIG} FROM configuracoes_loja LIMIT 1`;

function faixasInvalidas(erros: ErroCampo[]): never {
  const detail = 'As faixas precisam começar em 0 g, sem buraco nem sobreposição, e só a última fica sem limite superior.';
  throw new ProblemaException({ status: 422, codigo: 'FAIXAS_FRETE_INVALIDAS', title: 'Faixas de Frete inválidas', detail, erros });
}

/** UC-ADM-06 3a (RN-FRT-02/07): confere em ordem de peso e aponta o índice enviado. Intervalos `[min, max)`. */
function validarFaixas(faixas: Faixa[]): void {
  const erros: ErroCampo[] = [];
  const marcar = (i: number, campo: keyof Faixa, mensagem: string) =>
    erros.push({ campo: `faixas.${i}.${campo}`, ponteiro: `/faixas/${i}/${campo}`, mensagem });
  const fim = (f: Faixa) => f.pesoMaxGramas ?? Infinity;
  const ordem = faixas.map((f, i) => ({ f, i })).sort((a, b) => a.f.pesoMinGramas - b.f.pesoMinGramas || fim(a.f) - fim(b.f));
  let coberto = 0;
  ordem.forEach(({ f, i }, posicao) => {
    const ultima = posicao === ordem.length - 1;
    if (posicao === 0 && f.pesoMinGramas !== 0) marcar(i, 'pesoMinGramas', 'A primeira faixa precisa começar em 0 g.');
    else if (posicao > 0 && f.pesoMinGramas > coberto) marcar(i, 'pesoMinGramas', `Há um buraco antes desta faixa, a partir de ${coberto} g.`);
    else if (posicao > 0 && f.pesoMinGramas < coberto) marcar(i, 'pesoMinGramas', 'Esta faixa se sobrepõe a outra.');
    if (fim(f) <= f.pesoMinGramas) marcar(i, 'pesoMaxGramas', 'O limite superior precisa ser maior que o inferior.');
    else if (ultima && f.pesoMaxGramas !== null) marcar(i, 'pesoMaxGramas', 'A última faixa não pode ter limite superior.');
    else if (!ultima && f.pesoMaxGramas === null) marcar(i, 'pesoMaxGramas', 'Só a última faixa fica sem limite superior.');
    coberto = Math.max(coberto, fim(f));
  });
  if (erros.length) faixasInvalidas(erros);
}

const colunasFaixa = (min: number, max: number | null, valor: number) => ({ peso_min_gramas: min, peso_max_gramas: max, valor_centavos: valor });

const saidaRegiao = (r: Regiao, faixas: LinhaFaixa[]): S['RegiaoFreteSaida'] => ({
  id: r.id,
  digitoCep: r.digito_cep,
  prazoEntregaDiasUteis: r.prazo_entrega_dias_uteis,
  faixas: faixas.map((f) => ({
    id: f.id,
    pesoMinGramas: f.peso_min_gramas,
    pesoMaxGramas: f.peso_max_gramas,
    valorCentavos: Number(f.valor_centavos),
  })),
});

const colunasConfig = (c: Config) => ({
  frete_gratis_acima_de_centavos: Number(c.frete_gratis_acima_de_centavos),
  max_unidades_por_produto: c.max_unidades_por_produto,
  max_pedidos_aguardando: c.max_pedidos_aguardando,
  parcela_minima_centavos: Number(c.parcela_minima_centavos),
});

const saidaConfig = (c: Config): S['ConfiguracoesLojaSaida'] => ({
  freteGratisAcimaDeCentavos: Number(c.frete_gratis_acima_de_centavos),
  maxUnidadesPorProduto: c.max_unidades_por_produto,
  maxPedidosAguardando: c.max_pedidos_aguardando,
  parcelaMinimaCentavos: Number(c.parcela_minima_centavos),
  atualizadoEm: new Date(c.atualizado_em).toISOString(),
});

async function lerConfig(db: Pick<EntityManager, 'query'>, trava = ''): Promise<Config> {
  const [config] = (await db.query(`${CONFIG}${trava}`)) as Config[];
  if (!config) throw new Error('Configuração da loja ausente.');
  return config;
}

/** UC-ADM-06: Frete e limites. Nada é guardado em memória e os Pedidos já feitos têm cópia dos valores. */
@Injectable()
export class FreteAdminService {
  constructor(@Inject(DataSource) private readonly dataSource: DataSource) {}

  async listar(): Promise<S['ListaRegioesFreteSaida']> {
    return this.dataSource.transaction('REPEATABLE READ', async (m) => {
      const regioes = (await m.query(`${REGIOES} ORDER BY digito_cep`)) as Regiao[];
      const faixas = (await m.query(`${FAIXAS} ORDER BY peso_min_gramas`)) as LinhaFaixa[];
      return { itens: regioes.map((r) => saidaRegiao(r, faixas.filter((f) => f.regiao_frete_id === r.id))) };
    });
  }

  /** Prazo e conjunto completo de faixas trocados com a Região travada. */
  async atualizar(digito: string, e: AtualizarRegiao): Promise<S['RegiaoFreteSaida']> {
    validarFaixas(e.faixas);
    const novas = [...e.faixas]
      .sort((a, b) => a.pesoMinGramas - b.pesoMinGramas)
      .map((f) => colunasFaixa(f.pesoMinGramas, f.pesoMaxGramas, f.valorCentavos));
    try {
      return await this.dataSource.transaction('READ COMMITTED', async (m) => {
        const [regiao] = (await m.query(`${REGIOES} WHERE digito_cep = $1 FOR UPDATE`, [digito])) as Regiao[];
        if (!regiao) {
          const detail = 'Região de Frete não encontrada.';
          throw new ProblemaException({ status: 404, codigo: 'RECURSO_NAO_ENCONTRADO', title: detail, detail });
        }
        const ler = async () => (await m.query(`${FAIXAS} WHERE regiao_frete_id = $1 ORDER BY peso_min_gramas`, [regiao.id])) as LinhaFaixa[];
        const atuais = await ler();
        const diff = diffAlteracao(
          {
            prazo_entrega_dias_uteis: regiao.prazo_entrega_dias_uteis,
            faixas: atuais.map((f) => colunasFaixa(f.peso_min_gramas, f.peso_max_gramas, Number(f.valor_centavos))),
          },
          { prazo_entrega_dias_uteis: e.prazoEntregaDiasUteis, faixas: novas },
        );
        if (!Object.keys(diff.depois).length) return saidaRegiao(regiao, atuais);
        await m.query('UPDATE regioes_frete SET prazo_entrega_dias_uteis = $2 WHERE id = $1', [regiao.id, e.prazoEntregaDiasUteis]);
        await m.query('DELETE FROM faixas_frete WHERE regiao_frete_id = $1', [regiao.id]);
        await m.query(
          `INSERT INTO faixas_frete (regiao_frete_id, peso_min_gramas, peso_max_gramas, valor_centavos)
           SELECT $1, f.* FROM jsonb_to_recordset($2::jsonb)
             AS f(peso_min_gramas integer, peso_max_gramas integer, valor_centavos bigint)`,
          [regiao.id, JSON.stringify(novas)],
        );
        await registrarAuditoria(m, { entidade: 'regioes_frete', entidadeId: regiao.id, acao: 'ALTERACAO', ...diff });
        return saidaRegiao({ ...regiao, prazo_entrega_dias_uteis: e.prazoEntregaDiasUteis }, await ler());
      });
    } catch (erro) {
      const banco = erro instanceof QueryFailedError ? (erro.driverError as { code?: string; constraint?: string }) : undefined;
      if (banco?.code === '23P01' || banco?.constraint === 'uq_faixas_ultima')
        faixasInvalidas([{ campo: 'faixas', ponteiro: '/faixas', mensagem: 'Há faixas sobrepostas ou mais de uma sem limite superior.' }]);
      throw erro;
    }
  }

  async obterConfiguracoes(): Promise<S['ConfiguracoesLojaSaida']> {
    return saidaConfig(await lerConfig(this.dataSource));
  }

  async atualizarConfiguracoes(adminId: string, e: AtualizarConfiguracoes): Promise<S['ConfiguracoesLojaSaida']> {
    return this.dataSource.transaction('READ COMMITTED', async (m) => {
      const atual = await lerConfig(m, ' FOR UPDATE');
      const valores = {
        frete_gratis_acima_de_centavos: e.freteGratisAcimaDeCentavos,
        max_unidades_por_produto: e.maxUnidadesPorProduto,
        max_pedidos_aguardando: e.maxPedidosAguardando,
        parcela_minima_centavos: e.parcelaMinimaCentavos,
      };
      const diff = diffAlteracao(colunasConfig(atual), valores);
      if (!Object.keys(diff.depois).length) return saidaConfig(atual);
      const [nova] = (await m.query(
        `WITH x AS (UPDATE configuracoes_loja SET frete_gratis_acima_de_centavos = $2, max_unidades_por_produto = $3,
           max_pedidos_aguardando = $4, parcela_minima_centavos = $5, atualizado_por_id = $6 WHERE id = $1 RETURNING *)
         SELECT ${COLUNAS_CONFIG} FROM x`,
        [atual.id, ...Object.values(valores), adminId],
      )) as Config[];
      await registrarAuditoria(m, { entidade: 'configuracoes_loja', entidadeId: atual.id, acao: 'ALTERACAO', ...diff });
      return saidaConfig(nova!);
    });
  }
}
