import { createHash } from 'node:crypto';
import { Inject, Injectable } from '@nestjs/common';
import type { components } from '@loja/contrato';
import { DataSource, type EntityManager } from 'typeorm';
import { ProblemaException, type CodigoErro } from '../../common/errors/problema.exception.js';
import { SQL_PROMOCAO_VIGENTE } from '../catalogo/preco-vigente.js';
import { calcularTotais, opcoesParcelamento, type Cupom } from '../totais/calculo.js';
import type { RevisaoPedidoEntrada } from './revisao-pedido.controller.js';

type Endereco = components['schemas']['EnderecoPedidoCopiaSaida'];
type Saida = components['schemas']['RevisaoPedidoSaida'];
/** Validade do retrato da revisão guardado no servidor (RN-PED-06). */
export const VALIDADE_RETRATO_REVISAO_MINUTOS = 30;
/** Valores que o Cliente viu na revisão; o 409 VALORES_ALTERADOS compara com eles. */
export type RetratoRevisao = Pick<
  Saida,
  'subtotalCentavos' | 'descontoCupomCentavos' | 'freteCentavos' | 'totalCentavos'
> & {
  itens: Array<Pick<Saida['itens'][number], 'produtoId' | 'quantidade' | 'precoUnitarioCentavos' | 'promocaoId'>>;
};
type Linha = {
  produto_id: string;
  nome: string;
  marca: string;
  quantidade: number;
  preco_centavos: string;
  preco_promocional_centavos: string | null;
  promocao_id: string | null;
  ativo: boolean;
  estoque: number;
  peso_gramas: number;
};
type Config = {
  max_unidades_por_produto: number;
  max_pedidos_aguardando: number;
  frete_gratis_acima_de_centavos: string;
  parcela_minima_centavos: string;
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
function falha(
  status: number,
  codigo: CodigoErro,
  detail: string,
  extensoes?: Record<string, unknown>,
): never {
  throw new ProblemaException({
    status,
    codigo,
    title:
      status === 403
        ? 'Acesso negado'
        : status === 404
          ? 'Recurso não encontrado'
          : status === 409
            ? 'Conflito'
            : status === 422
              ? 'Dados inválidos'
              : 'Erro interno',
    detail,
    extensoes,
  });
}
function numero(valor: bigint): number {
  if (valor < 0n || valor > BigInt(Number.MAX_SAFE_INTEGER))
    falha(500, 'ERRO_INTERNO', 'Valor fora do intervalo suportado.');
  return Number(valor);
}
@Injectable()
export class RevisaoPedidoService {
  constructor(@Inject(DataSource) private readonly banco: DataSource) {}

  async revisar(clienteId: string, entrada: RevisaoPedidoEntrada): Promise<Saida> {
    const revisao = await this.banco.transaction('REPEATABLE READ', async (m) => {
      await m.query('SET TRANSACTION READ ONLY');
      return this.calcular(m, clienteId, entrada);
    });
    await this.guardarRetrato(clienteId, revisao);
    return revisao;
  }

  /** Fora da leitura (READ ONLY); a limpeza dos expirados é oportunista e limitada. */
  private async guardarRetrato(clienteId: string, r: Saida): Promise<void> {
    await this.banco.query(
      'DELETE FROM revisoes_pedido WHERE id IN (SELECT id FROM revisoes_pedido WHERE expira_em <= now() ORDER BY expira_em LIMIT 100 FOR UPDATE SKIP LOCKED)',
    );
    const retrato: RetratoRevisao = {
      subtotalCentavos: r.subtotalCentavos,
      descontoCupomCentavos: r.descontoCupomCentavos,
      freteCentavos: r.freteCentavos,
      totalCentavos: r.totalCentavos,
      itens: r.itens.map((i) => ({
        produtoId: i.produtoId,
        quantidade: i.quantidade,
        precoUnitarioCentavos: i.precoUnitarioCentavos,
        promocaoId: i.promocaoId,
      })),
    };
    await this.banco.query(
      `INSERT INTO revisoes_pedido (cliente_id, revisao_hash, retrato, expira_em)
       VALUES ($1, $2, $3::jsonb, now() + make_interval(mins => $4::int))
       ON CONFLICT (cliente_id, revisao_hash) DO UPDATE SET retrato = EXCLUDED.retrato, expira_em = EXCLUDED.expira_em`,
      [clienteId, r.revisaoHash, JSON.stringify(retrato), VALIDADE_RETRATO_REVISAO_MINUTOS],
    );
  }

  /** Reutilizável na transação de confirmação; não modifica dados. */
  async calcular(
    m: EntityManager,
    clienteId: string,
    entrada: RevisaoPedidoEntrada,
  ): Promise<Saida> {
    const [usuario] = (await m.query('SELECT email_verificado_em FROM usuarios WHERE id = $1', [
      clienteId,
    ])) as Array<{ email_verificado_em: Date | null }>;
    if (!usuario?.email_verificado_em)
      falha(403, 'EMAIL_NAO_VERIFICADO', 'Verifique seu e-mail antes de realizar o pedido.');
    const [endereco] = (await m.query(
      'SELECT destinatario, cep, logradouro, numero, complemento, bairro, cidade, uf FROM enderecos_entrega WHERE id = $1 AND cliente_id = $2',
      [entrada.enderecoEntregaId, clienteId],
    )) as Endereco[];
    if (!endereco) falha(404, 'RECURSO_NAO_ENCONTRADO', 'Endereço não encontrado.');
    const [config] = (await m.query(
      'SELECT max_unidades_por_produto, max_pedidos_aguardando, frete_gratis_acima_de_centavos, parcela_minima_centavos FROM configuracoes_loja LIMIT 1',
    )) as Config[];
    if (!config) falha(500, 'ERRO_INTERNO', 'Configuração da loja indisponível.');
    const pendentes = (await m.query(
      "SELECT id, numero, total_centavos, prazo_pagamento_em FROM pedidos WHERE cliente_id = $1 AND status = 'AGUARDANDO_PAGAMENTO' ORDER BY numero",
      [clienteId],
    )) as Array<{ id: string; numero: string; total_centavos: string; prazo_pagamento_em: Date }>;
    if (pendentes.length >= config.max_pedidos_aguardando)
      falha(409, 'LIMITE_PEDIDOS_PENDENTES', 'Limite de pedidos pendentes atingido.', {
        limite: config.max_pedidos_aguardando,
        pedidosPendentes: pendentes.map((p) => ({
          id: p.id,
          numero: numero(BigInt(p.numero)),
          totalCentavos: numero(BigInt(p.total_centavos)),
          prazoPagamentoEm: new Date(p.prazo_pagamento_em).toISOString(),
        })),
      });
    const [carrinho] = (await m.query('SELECT id FROM carrinhos WHERE cliente_id = $1', [
      clienteId,
    ])) as Array<{ id: string }>;
    if (!carrinho) falha(409, 'CARRINHO_VAZIO', 'Carrinho vazio.');
    const linhas = (await m.query(
      `SELECT i.produto_id, p.nome, p.marca, i.quantidade, p.preco_centavos, pp.preco_promocional_centavos, pp.id AS promocao_id, p.ativo, p.estoque, p.peso_gramas FROM itens_carrinho i JOIN produtos p ON p.id = i.produto_id ${SQL_PROMOCAO_VIGENTE} WHERE i.carrinho_id = $1 ORDER BY i.produto_id`,
      [carrinho.id],
    )) as Linha[];
    if (!linhas.length) falha(409, 'CARRINHO_VAZIO', 'Carrinho vazio.');
    if (linhas.some((i) => !i.ativo))
      falha(409, 'PRODUTO_INDISPONIVEL', 'Há produto indisponível no carrinho.');
    if (linhas.some((i) => i.quantidade > config.max_unidades_por_produto))
      falha(409, 'LIMITE_QUANTIDADE_PRODUTO', 'Quantidade excede o limite por produto.');
    const semEstoque = linhas
      .filter((i) => i.estoque < i.quantidade)
      .map((i) => ({
        produtoId: i.produto_id,
        produtoNome: i.nome,
        quantidadeSolicitada: i.quantidade,
        estoqueDisponivel: i.estoque,
      }));
    if (semEstoque.length)
      falha(409, 'ESTOQUE_INSUFICIENTE', 'Estoque insuficiente.', { itensSemEstoque: semEstoque });
    let cupomLinha: CupomLinha | undefined;
    let cupom: Cupom | undefined;
    if (entrada.cupomCodigo !== undefined) {
      [cupomLinha] = (await m.query(
        `SELECT id, codigo, tipo, valor_centavos, percentual, teto_desconto_centavos,
                valor_minimo_pedido_centavos, acumula_com_promocao, um_uso_por_cliente, ativo,
                (valido_de <= now() AND now() < valido_ate) AS em_vigencia,
                (limite_usos IS NULL OR usos < limite_usos) AS disponivel
           FROM cupons WHERE codigo = $1::citext`,
        [entrada.cupomCodigo],
      )) as CupomLinha[];
      if (!cupomLinha || !cupomLinha.ativo || !cupomLinha.em_vigencia || !cupomLinha.disponivel)
        falha(422, 'CUPOM_INVALIDO', 'Cupom inválido ou indisponível.');
      if (cupomLinha.um_uso_por_cliente) {
        const uso = (await m.query(
          'SELECT 1 FROM usos_cupom WHERE cupom_id = $1 AND cliente_id = $2 AND devolvido_em IS NULL LIMIT 1',
          [cupomLinha.id, clienteId],
        )) as unknown[];
        if (uso.length) falha(422, 'CUPOM_INVALIDO', 'Cupom já utilizado pelo cliente.');
      }
      const comum = {
        acumulaComPromocao: cupomLinha.acumula_com_promocao,
        tetoDescontoCentavos:
          cupomLinha.teto_desconto_centavos === null ? null : BigInt(cupomLinha.teto_desconto_centavos),
        valorMinimoPedidoCentavos:
          cupomLinha.valor_minimo_pedido_centavos === null
            ? null
            : BigInt(cupomLinha.valor_minimo_pedido_centavos),
      };
      cupom =
        cupomLinha.tipo === 'VALOR_FIXO'
          ? { ...comum, tipo: 'VALOR_FIXO', valorCentavos: BigInt(cupomLinha.valor_centavos!) }
          : { ...comum, tipo: 'PERCENTUAL', percentual: BigInt(cupomLinha.percentual!) };
    }
    const peso = linhas.reduce((s, i) => s + BigInt(i.peso_gramas) * BigInt(i.quantidade), 0n);
    const [faixa] = (await m.query(
      'SELECT r.prazo_entrega_dias_uteis, f.valor_centavos FROM regioes_frete r JOIN faixas_frete f ON f.regiao_frete_id = r.id WHERE r.digito_cep = $1 AND f.peso_min_gramas <= $2::bigint AND (f.peso_max_gramas IS NULL OR $2::bigint < f.peso_max_gramas)',
      [endereco.cep[0], peso.toString()],
    )) as Array<{ prazo_entrega_dias_uteis: number; valor_centavos: string }>;
    if (!faixa) falha(500, 'ERRO_INTERNO', 'Faixa de frete não configurada.');
    const totais = calcularTotais({
      itens: linhas.map((i) => ({
        quantidade: BigInt(i.quantidade),
        precoCentavos: BigInt(i.preco_centavos),
        precoPromocionalCentavos:
          i.preco_promocional_centavos === null ? null : BigInt(i.preco_promocional_centavos),
      })),
      cupom,
      freteBaseCentavos: BigInt(faixa.valor_centavos),
      freteGratisAcimaDeCentavos: BigInt(config.frete_gratis_acima_de_centavos),
    });
    if (!totais) falha(422, 'CUPOM_INVALIDO', 'Cupom não aplicável ao carrinho.');
    if (totais.totalCentavos < 1n)
      falha(422, 'CUPOM_INVALIDO', 'O desconto do Cupom não pode zerar o valor total do Pedido.');
    const parcelas = entrada.parcelas ?? 1;
    const opcoes = opcoesParcelamento(totais.totalCentavos, BigInt(config.parcela_minima_centavos));
    if (
      parcelas !== 1 &&
      (entrada.formaPagamento !== 'CARTAO_CREDITO' || !opcoes.some((o) => o.parcelas === parcelas))
    )
      falha(422, 'PARCELAMENTO_INVALIDO', 'Parcelamento inválido.');
    const saida = {
      formaPagamento: entrada.formaPagamento,
      parcelas,
      opcoesParcelamento: opcoes.map((o) => ({
        parcelas: o.parcelas,
        valorParcelaCentavos: numero(o.valorParcelaCentavos),
        valorPrimeiraParcelaCentavos: numero(o.valorPrimeiraParcelaCentavos),
        totalCentavos: numero(o.totalCentavos),
      })),
      subtotalCentavos: numero(totais.subtotalCentavos),
      descontoCupomCentavos: numero(totais.descontoCentavos),
      cupomCodigo: cupomLinha?.codigo ?? null,
      freteCentavos: numero(totais.freteCentavos),
      freteGratis: totais.freteGratis,
      totalCentavos: numero(totais.totalCentavos),
      pesoTotalGramas: numero(peso),
      regiaoFreteDigito: endereco.cep[0]!,
      prazoEntregaDiasUteis: faixa.prazo_entrega_dias_uteis,
      enderecoEntrega: endereco,
      itens: linhas.map((i, n) => ({
        produtoId: i.produto_id,
        produtoNome: i.nome,
        produtoMarca: i.marca,
        quantidade: i.quantidade,
        precoUnitarioOriginalCentavos: numero(BigInt(i.preco_centavos)),
        precoUnitarioCentavos: numero(BigInt(i.preco_promocional_centavos ?? i.preco_centavos)),
        promocaoId: i.promocao_id,
        descontoCupomCentavos: numero(totais.itens[n]!.descontoCentavos),
        totalCentavos: numero(totais.itens[n]!.totalCentavos),
        pesoUnitarioGramas: i.peso_gramas,
      })),
    };
    const snapshot = {
      clienteId,
      enderecoId: entrada.enderecoEntregaId.toLowerCase(),
      carrinhoId: carrinho.id,
      // Sem o Estoque (RN-PED-06, decisão do dono de 01/12): a falta dele é o 409 ESTOQUE_INSUFICIENTE.
      saida,
      cupom: cupomLinha
        ? {
            id: cupomLinha.id,
            codigo: cupomLinha.codigo,
            tipo: cupomLinha.tipo,
            valor: cupomLinha.valor_centavos,
            percentual: cupomLinha.percentual,
            teto: cupomLinha.teto_desconto_centavos,
            minimo: cupomLinha.valor_minimo_pedido_centavos,
            acumula: cupomLinha.acumula_com_promocao,
            exclusivo: cupomLinha.um_uso_por_cliente,
          }
        : null,
      freteBase: faixa.valor_centavos,
    };
    const revisaoHash = createHash('sha256').update(JSON.stringify(snapshot)).digest('hex');
    return { revisaoHash, ...saida };
  }
}
