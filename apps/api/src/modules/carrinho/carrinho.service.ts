import { Inject, Injectable } from '@nestjs/common';
import { createHash, randomBytes } from 'node:crypto';
import type { components } from '@loja/contrato';
import { DataSource, type EntityManager } from 'typeorm';
import { ProblemaException, type CodigoErro } from '../../common/errors/problema.exception.js';
import { SQL_PROMOCAO_VIGENTE } from '../catalogo/preco-vigente.js';
import { calcularFreteGratis, calcularTotais, type Cupom } from '../totais/calculo.js';

type Aviso = components['schemas']['AvisoCarrinhoSaida'];
type Linha = {
  produto_id: string;
  nome: string;
  slug: string;
  arquivo: string | null;
  quantidade: number;
  preco_referencia_centavos: string;
  preco_centavos: string;
  preco_promocional_centavos: string | null;
  ativo: boolean;
  estoque: number;
  peso_gramas: number;
};
type Carrinho = { id: string };
type Config = {
  max_unidades_por_produto: number;
  frete_gratis_acima_de_centavos: string;
};
type CupomLinha = {
  id: string;
  codigo: string;
  tipo: 'VALOR_FIXO' | 'PERCENTUAL';
  valor_centavos: string | null;
  percentual: number | null;
  teto_desconto_centavos: string | null;
  valor_minimo_pedido_centavos: string | null;
  acumula_com_promocao: boolean;
  um_uso_por_cliente: boolean;
  ativo: boolean;
  em_vigencia: boolean;
  disponivel: boolean;
};
const hash = (token: string) => createHash('sha256').update(token).digest();
function falha(status: number, codigo: CodigoErro, detail: string): never {
  throw new ProblemaException({
    status,
    codigo,
    title:
      status === 404
        ? 'Recurso não encontrado'
        : status === 409
          ? 'Conflito'
          : status === 422
            ? 'Cupom inválido'
            : 'Erro interno',
    detail,
  });
}
function numero(n: bigint): number {
  if (n < 0n || n > BigInt(Number.MAX_SAFE_INTEGER))
    falha(500, 'ERRO_INTERNO', 'Valor fora do intervalo suportado.');
  return Number(n);
}
@Injectable()
export class CarrinhoService {
  constructor(@Inject(DataSource) private readonly banco: DataSource) {}
  private async config(m: EntityManager): Promise<Config> {
    const [c] = (await m.query(
      'SELECT max_unidades_por_produto, frete_gratis_acima_de_centavos FROM configuracoes_loja LIMIT 1',
    )) as Config[];
    if (!c) falha(500, 'ERRO_INTERNO', 'Configuração da loja indisponível.');
    return c;
  }
  private async localizar(
    m: EntityManager,
    cliente?: string,
    token?: string,
  ): Promise<Carrinho | undefined> {
    if (!cliente && !token) return undefined;
    const [c] = (await m.query(
      `SELECT id FROM carrinhos WHERE ${cliente ? 'cliente_id = $1' : "token_visitante_hash = $1 AND ultimo_uso_em > now() - interval '30 days'"} FOR UPDATE`,
      [cliente ?? hash(token!)],
    )) as Carrinho[];
    if (c) await m.query('UPDATE carrinhos SET ultimo_uso_em = now() WHERE id = $1', [c.id]);
    return c;
  }
  private async criarCliente(m: EntityManager, cliente: string): Promise<Carrinho> {
    await m.query('INSERT INTO carrinhos (cliente_id) VALUES ($1) ON CONFLICT (cliente_id) DO NOTHING', [
      cliente,
    ]);
    return (await this.localizar(m, cliente))!;
  }
  private async linhas(m: EntityManager, id?: string): Promise<Linha[]> {
    if (!id) return [];
    return (await m.query(
      `SELECT i.produto_id, p.nome, p.slug, img.arquivo, i.quantidade, i.preco_referencia_centavos, p.preco_centavos, pp.preco_promocional_centavos, p.ativo, p.estoque, p.peso_gramas
      FROM itens_carrinho i JOIN produtos p ON p.id = i.produto_id ${SQL_PROMOCAO_VIGENTE}
      LEFT JOIN imagens_produto img ON img.produto_id = p.id AND img.principal
      WHERE i.carrinho_id = $1 ORDER BY i.produto_id`,
      [id],
    )) as Linha[];
  }
  private async saida(
    m: EntityManager,
    id?: string,
    token?: string,
    consulta: { cep?: string; cupomCodigo?: string } = {},
    cliente?: string,
  ) {
    const linhas = await this.linhas(m, id);
    const config = await this.config(m);
    const avisos: Aviso[] = [];
    const itens = linhas.map((i) => {
      const atual = BigInt(i.preco_promocional_centavos ?? i.preco_centavos);
      const alterado = atual !== BigInt(i.preco_referencia_centavos);
      if (alterado)
        avisos.push({
          tipo: 'PRECO_ALTERADO',
          produtoId: i.produto_id,
          mensagem: `O preço de ${i.nome} mudou.`,
        });
      if (!i.ativo)
        avisos.push({
          tipo: 'PRODUTO_DESATIVADO',
          produtoId: i.produto_id,
          mensagem: `${i.nome} está desativado.`,
        });
      if (i.estoque < i.quantidade)
        avisos.push({
          tipo: 'ESTOQUE_INSUFICIENTE',
          produtoId: i.produto_id,
          mensagem: `Estoque insuficiente para ${i.nome}.`,
        });
      return {
        produtoId: i.produto_id,
        produtoNome: i.nome,
        produtoSlug: i.slug,
        imagemPrincipalUrl: i.arquivo ? `/imagens/${i.arquivo}` : null,
        quantidade: i.quantidade,
        precoAnteriorCentavos: numero(BigInt(i.preco_referencia_centavos)),
        precoAtualCentavos: numero(atual),
        precoAlterado: alterado,
        subtotalCentavos: i.ativo ? numero(atual * BigInt(i.quantidade)) : 0,
        produtoDesativado: !i.ativo,
        estoqueDisponivel: i.estoque,
        estoqueInsuficiente: i.estoque < i.quantidade,
      };
    });
    let cupom: Cupom | undefined;
    let codigo: string | null = null;
    if (consulta.cupomCodigo !== undefined) {
      const [c] = (await m.query(
        `SELECT *, (valido_de <= now() AND now() < valido_ate) AS em_vigencia, (limite_usos IS NULL OR usos < limite_usos) AS disponivel FROM cupons WHERE codigo = $1::citext`,
        [consulta.cupomCodigo],
      )) as CupomLinha[];
      if (!c) falha(422, 'CUPOM_INVALIDO', 'Cupom inexistente.');
      if (!c.ativo) falha(422, 'CUPOM_INVALIDO', 'Cupom desativado.');
      if (!c.em_vigencia) falha(422, 'CUPOM_INVALIDO', 'Cupom fora da validade.');
      if (!c.disponivel) falha(422, 'CUPOM_INVALIDO', 'Cupom esgotado.');
      if (cliente && c.um_uso_por_cliente) {
        const [uso] = (await m.query(
          'SELECT 1 FROM usos_cupom WHERE cupom_id = $1 AND cliente_id = $2 AND devolvido_em IS NULL LIMIT 1',
          [c.id, cliente],
        )) as unknown[];
        if (uso) falha(422, 'CUPOM_INVALIDO', 'Este Cupom já foi utilizado pelo Cliente.');
      }
      const comum = {
        acumulaComPromocao: c.acumula_com_promocao,
        tetoDescontoCentavos:
          c.teto_desconto_centavos === null ? null : BigInt(c.teto_desconto_centavos),
        valorMinimoPedidoCentavos:
          c.valor_minimo_pedido_centavos === null ? null : BigInt(c.valor_minimo_pedido_centavos),
      };
      cupom =
        c.tipo === 'VALOR_FIXO'
          ? {
              ...comum,
              tipo: 'VALOR_FIXO',
              valorCentavos: BigInt(c.valor_centavos!),
            }
          : { ...comum, tipo: 'PERCENTUAL', percentual: BigInt(c.percentual!) };
      codigo = c.codigo;
    }
    const calculoItens = linhas
      .filter((i) => i.ativo)
      .map((i) => ({
        quantidade: BigInt(i.quantidade),
        precoCentavos: BigInt(i.preco_centavos),
        precoPromocionalCentavos:
          i.preco_promocional_centavos === null ? null : BigInt(i.preco_promocional_centavos),
      }));
    const limite = BigInt(config.frete_gratis_acima_de_centavos);
    const totais = calcularTotais({
      itens: calculoItens,
      cupom,
      freteBaseCentavos: 0n,
      freteGratisAcimaDeCentavos: limite,
    });
    if (!totais) {
      const subtotal = calculoItens.reduce(
        (n, i) => n + (i.precoPromocionalCentavos ?? i.precoCentavos) * i.quantidade,
        0n,
      );
      const semPromocao = calculoItens.reduce(
        (n, i) => n + (i.precoPromocionalCentavos == null ? i.precoCentavos * i.quantidade : 0n),
        0n,
      );
      const baseElegivel = cupom?.acumulaComPromocao ? subtotal : semPromocao;
      falha(
        422,
        'CUPOM_INVALIDO',
        cupom?.valorMinimoPedidoCentavos && subtotal < cupom.valorMinimoPedidoCentavos
          ? 'O valor mínimo do Cupom não foi atingido.'
          : baseElegivel === 0n
            ? 'Nenhum item do Carrinho é elegível para este Cupom.'
            : 'O Cupom não gera desconto para este Carrinho.',
      );
    }
    let frete: components['schemas']['CalculoFreteSaida'] | null = null;
    if (consulta.cep && linhas.some((i) => i.ativo)) {
      const peso = linhas
        .filter((i) => i.ativo)
        .reduce((n, i) => n + BigInt(i.peso_gramas) * BigInt(i.quantidade), 0n);
      const [faixa] = (await m.query(
        `SELECT r.prazo_entrega_dias_uteis, f.valor_centavos FROM regioes_frete r JOIN faixas_frete f ON f.regiao_frete_id = r.id WHERE r.digito_cep = $1 AND f.peso_min_gramas <= $2::bigint AND (f.peso_max_gramas IS NULL OR $2::bigint < f.peso_max_gramas)`,
        [consulta.cep[0], peso.toString()],
      )) as { prazo_entrega_dias_uteis: number; valor_centavos: string }[];
      if (!faixa) falha(500, 'ERRO_INTERNO', 'Faixa de frete não configurada.');
      const livre = calcularFreteGratis(totais.subtotalComDescontoCentavos, limite);
      frete = {
        cep: consulta.cep,
        regiaoFreteDigito: consulta.cep[0]!,
        pesoTotalGramas: numero(peso),
        valorCentavos: livre.gratis ? 0 : numero(BigInt(faixa.valor_centavos)),
        freteGratis: livre.gratis,
        prazoEntregaDiasUteis: faixa.prazo_entrega_dias_uteis,
        faltaParaFreteGratisCentavos: numero(livre.falta),
      };
    }
    return {
      id: id ?? null,
      tokenVisitante: token ?? null,
      itens,
      subtotalCentavos: numero(totais.subtotalCentavos),
      descontoCupomCentavos: numero(totais.descontoCentavos),
      cupomAplicado: codigo,
      freteSimulado: frete,
      totalEstimadoCentavos: numero(
        totais.subtotalComDescontoCentavos + BigInt(frete?.valorCentavos ?? 0),
      ),
      avisos,
    };
  }
  async obter(cliente?: string, token?: string, consulta: { cep?: string; cupomCodigo?: string } = {}) {
    return this.banco.transaction(async (m) => {
      const c = await this.localizar(m, cliente, token);
      return this.saida(m, c?.id, undefined, consulta, cliente);
    });
  }
  async adicionar(
    cliente: string | undefined,
    token: string | undefined,
    entrada: { produtoId: string; quantidade: number },
  ) {
    return this.banco.transaction(async (m) => {
      let c = await this.localizar(m, cliente, token);
      let novoToken: string | undefined;
      if (!c && cliente) c = await this.criarCliente(m, cliente);
      if (!c) {
        novoToken = randomBytes(32).toString('base64url');
        [c] = (await m.query('INSERT INTO carrinhos (token_visitante_hash) VALUES ($1) RETURNING id', [
          hash(novoToken),
        ])) as Carrinho[];
      }
      const [p] = (await m.query(
        `SELECT p.id, p.ativo, p.estoque, COALESCE(pp.preco_promocional_centavos,p.preco_centavos) AS preco FROM produtos p ${SQL_PROMOCAO_VIGENTE} WHERE p.id = $1 FOR SHARE OF p`,
        [entrada.produtoId],
      )) as { id: string; ativo: boolean; estoque: number; preco: string }[];
      if (!p) falha(404, 'RECURSO_NAO_ENCONTRADO', 'Produto não encontrado.');
      if (!p.ativo) falha(409, 'PRODUTO_INDISPONIVEL', 'Produto desativado.');
      const [item] = (await m.query(
        'SELECT quantidade FROM itens_carrinho WHERE carrinho_id = $1 AND produto_id = $2',
        [c!.id, p.id],
      )) as { quantidade: number }[];
      await this.validarQuantidade(m, (item?.quantidade ?? 0) + entrada.quantidade, p.estoque);
      await m.query(
        `INSERT INTO itens_carrinho (carrinho_id, produto_id, quantidade, preco_referencia_centavos) VALUES ($1,$2,$3,$4) ON CONFLICT (carrinho_id, produto_id) DO UPDATE SET quantidade = itens_carrinho.quantidade + EXCLUDED.quantidade`,
        [c!.id, p.id, entrada.quantidade, p.preco],
      );
      return this.saida(m, c!.id, novoToken);
    });
  }
  private async validarQuantidade(m: EntityManager, quantidade: number, estoque: number) {
    const config = await this.config(m);
    if (quantidade > config.max_unidades_por_produto)
      falha(409, 'LIMITE_QUANTIDADE_PRODUTO', 'Quantidade excede o limite por Produto.');
    if (quantidade > estoque) falha(409, 'ESTOQUE_INSUFICIENTE', 'Estoque insuficiente.');
  }
  async atualizar(
    cliente: string | undefined,
    token: string | undefined,
    produto: string,
    quantidade: number,
  ) {
    return this.banco.transaction(async (m) => {
      const c = await this.localizar(m, cliente, token);
      if (!c) falha(404, 'RECURSO_NAO_ENCONTRADO', 'Item não encontrado.');
      const [p] = (await m.query(
        'SELECT p.ativo, p.estoque FROM itens_carrinho i JOIN produtos p ON p.id = i.produto_id WHERE i.carrinho_id = $1 AND i.produto_id = $2 FOR SHARE OF p',
        [c.id, produto],
      )) as { ativo: boolean; estoque: number }[];
      if (!p) falha(404, 'RECURSO_NAO_ENCONTRADO', 'Item não encontrado.');
      if (!p.ativo) falha(409, 'PRODUTO_INDISPONIVEL', 'Produto desativado.');
      await this.validarQuantidade(m, quantidade, p.estoque);
      await m.query(
        'UPDATE itens_carrinho SET quantidade = $3 WHERE carrinho_id = $1 AND produto_id = $2',
        [c.id, produto, quantidade],
      );
      return this.saida(m, c.id);
    });
  }
  async remover(cliente: string | undefined, token: string | undefined, produto: string) {
    return this.banco.transaction(async (m) => {
      const c = await this.localizar(m, cliente, token);
      if (!c) falha(404, 'RECURSO_NAO_ENCONTRADO', 'Item não encontrado.');
      const removidos = (await m.query(
        'WITH removidos AS (DELETE FROM itens_carrinho WHERE carrinho_id = $1 AND produto_id = $2 RETURNING id) SELECT id FROM removidos',
        [c.id, produto],
      )) as unknown[];
      if (!removidos.length) falha(404, 'RECURSO_NAO_ENCONTRADO', 'Item não encontrado.');
      return this.saida(m, c.id);
    });
  }
  async unir(cliente: string, token: string) {
    return this.banco.transaction(async (m) => {
      const destino = await this.criarCliente(m, cliente);
      const origem = await this.localizar(m, undefined, token);
      if (!origem)
        falha(404, 'RECURSO_NAO_ENCONTRADO', 'Carrinho de Visitante não encontrado ou expirado.');
      const config = await this.config(m);
      const todos = (await m.query(
        `SELECT i.carrinho_id, i.produto_id, i.quantidade, i.preco_referencia_centavos, p.nome, p.ativo, p.estoque, COALESCE(pp.preco_promocional_centavos, p.preco_centavos) AS preco FROM itens_carrinho i JOIN produtos p ON p.id = i.produto_id ${SQL_PROMOCAO_VIGENTE} WHERE i.carrinho_id = ANY($1::uuid[]) ORDER BY i.produto_id, i.carrinho_id FOR SHARE OF p`,
        [[destino.id, origem.id]],
      )) as Array<{
        carrinho_id: string;
        produto_id: string;
        quantidade: number;
        preco_referencia_centavos: string;
        nome: string;
        ativo: boolean;
        estoque: number;
        preco: string;
      }>;
      const avisos: Aviso[] = [];
      const grupos = new Map<string, typeof todos>();
      for (const linha of todos)
        grupos.set(linha.produto_id, [...(grupos.get(linha.produto_id) ?? []), linha]);
      for (const [produto, itens] of grupos) {
        const p = itens[0]!;
        if (!p.ativo) {
          await m.query('DELETE FROM itens_carrinho WHERE carrinho_id = $1 AND produto_id = $2', [
            destino.id,
            produto,
          ]);
          avisos.push({
            tipo: 'PRODUTO_DESATIVADO',
            produtoId: produto,
            mensagem: `${p.nome} foi removido por estar desativado.`,
          });
          continue;
        }
        const total = itens.reduce((n, i) => n + i.quantidade, 0);
        const quantidade = Math.min(total, p.estoque, config.max_unidades_por_produto);
        if (quantidade < total)
          avisos.push({
            tipo: 'QUANTIDADE_REDUZIDA',
            produtoId: produto,
            mensagem: `Quantidade de ${p.nome} reduzida para ${quantidade}.`,
          });
        if (itens.some((i) => BigInt(i.preco_referencia_centavos) !== BigInt(i.preco)))
          avisos.push({
            tipo: 'PRECO_ALTERADO',
            produtoId: produto,
            mensagem: `O preço de ${p.nome} mudou.`,
          });
        if (!quantidade) {
          await m.query('DELETE FROM itens_carrinho WHERE carrinho_id = $1 AND produto_id = $2', [
            destino.id,
            produto,
          ]);
          continue;
        }
        const referencia =
          itens.find((i) => i.carrinho_id === destino.id)?.preco_referencia_centavos ??
          itens[0]!.preco_referencia_centavos;
        await m.query(
          `INSERT INTO itens_carrinho (carrinho_id, produto_id, quantidade, preco_referencia_centavos) VALUES ($1,$2,$3,$4) ON CONFLICT (carrinho_id, produto_id) DO UPDATE SET quantidade = EXCLUDED.quantidade`,
          [destino.id, produto, quantidade, referencia],
        );
      }
      await m.query('DELETE FROM carrinhos WHERE id = $1', [origem.id]);
      return { carrinho: await this.saida(m, destino.id), avisos };
    });
  }
}
