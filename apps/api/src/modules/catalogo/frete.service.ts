import { Inject, Injectable } from '@nestjs/common';
import type { components } from '@loja/contrato';
import { DataSource } from 'typeorm';
import { ProblemaException } from '../../common/errors/problema.exception.js';
import { SQL_PROMOCAO_VIGENTE } from './preco-vigente.js';
import { aplicarCupom, calcularFreteGratis, type CupomCalculo } from './frete-calculo.js';

type Entrada = components['schemas']['CalcularFreteEntrada'];
type Saida = components['schemas']['CalculoFreteSaida'];
type Produto = { id: string; preco: string; peso_gramas: number; promocao: boolean };

function erro(
  status: number,
  codigo: 'RECURSO_NAO_ENCONTRADO' | 'CUPOM_INVALIDO' | 'ERRO_INTERNO' | 'VALIDACAO_ENTRADA',
  detail: string,
): never {
  throw new ProblemaException({
    status,
    codigo,
    title:
      status === 500
        ? 'Erro interno'
        : status === 404
          ? 'Recurso não encontrado'
          : status === 422
            ? 'Cupom inválido'
            : 'Dados de entrada inválidos',
    detail,
  });
}

function seguro(valor: bigint): number {
  if (valor < 0n || valor > BigInt(Number.MAX_SAFE_INTEGER))
    erro(500, 'ERRO_INTERNO', 'Valor calculado fora do intervalo suportado.');
  return Number(valor);
}

@Injectable()
export class FreteService {
  constructor(@Inject(DataSource) private readonly dataSource: DataSource) {}

  async calcular(entrada: Entrada): Promise<Saida> {
    return this.dataSource.transaction('REPEATABLE READ', async (manager) => {
      const config = (await manager.query(
        'SELECT frete_gratis_acima_de_centavos FROM configuracoes_loja LIMIT 1',
      )) as { frete_gratis_acima_de_centavos: string }[];
      const configuracao = config[0];
      if (!configuracao) erro(500, 'ERRO_INTERNO', 'Configuração da loja indisponível.');
      const quantidades = new Map<string, number>();
      for (const item of entrada.itens) {
        const id = item.produtoId.toLowerCase();
        const quantidade = (quantidades.get(id) ?? 0) + item.quantidade;
        quantidades.set(id, quantidade);
      }
      const produtos = (await manager.query(
        `
      SELECT p.id, COALESCE(pp.preco_promocional_centavos, p.preco_centavos) AS preco,
        p.peso_gramas, (pp.id IS NOT NULL) AS promocao
      FROM produtos p ${SQL_PROMOCAO_VIGENTE}
      WHERE p.ativo AND p.id = ANY($1::uuid[])
    `,
        [[...quantidades.keys()]],
      )) as Produto[];
      if (produtos.length !== quantidades.size)
        erro(404, 'RECURSO_NAO_ENCONTRADO', 'Produto não encontrado ou inativo.');
      let peso = 0n;
      let subtotal = 0n;
      let elegivelSemPromocao = 0n;
      for (const produto of produtos) {
        const quantidade = BigInt(quantidades.get(produto.id.toLowerCase())!);
        const valor = BigInt(produto.preco) * quantidade;
        peso += BigInt(produto.peso_gramas) * quantidade;
        subtotal += valor;
        if (!produto.promocao) elegivelSemPromocao += valor;
      }
      if (entrada.cupomCodigo !== undefined) {
        const cupons = (await manager.query(
          `SELECT tipo, valor_centavos, percentual, teto_desconto_centavos,
        valor_minimo_pedido_centavos, acumula_com_promocao FROM cupons
        WHERE codigo = $1::citext AND ativo AND valido_de <= now() AND now() < valido_ate
        AND (limite_usos IS NULL OR usos < limite_usos)`,
          [entrada.cupomCodigo],
        )) as CupomCalculo[];
        const cupom = cupons[0];
        const valorComDesconto = cupom ? aplicarCupom(subtotal, elegivelSemPromocao, cupom) : null;
        if (valorComDesconto === null)
          erro(422, 'CUPOM_INVALIDO', 'Cupom inválido para os itens informados.');
        subtotal = valorComDesconto;
      }
      const regioes = (await manager.query(
        'SELECT id, prazo_entrega_dias_uteis FROM regioes_frete WHERE digito_cep = $1',
        [entrada.cep[0]],
      )) as { id: string; prazo_entrega_dias_uteis: number }[];
      const regiao = regioes[0];
      if (!regiao) erro(404, 'RECURSO_NAO_ENCONTRADO', 'Região de frete não encontrada.');
      const faixas = (await manager.query(
        `SELECT valor_centavos FROM faixas_frete
      WHERE regiao_frete_id = $1 AND peso_min_gramas <= $2::bigint
      AND (peso_max_gramas IS NULL OR $2::bigint < peso_max_gramas)`,
        [regiao.id, peso.toString()],
      )) as { valor_centavos: string }[];
      if (faixas.length !== 1)
        erro(500, 'ERRO_INTERNO', 'Faixa de frete não configurada para o peso informado.');
      const limite = BigInt(configuracao.frete_gratis_acima_de_centavos);
      const { gratis, falta } = calcularFreteGratis(subtotal, limite);
      return {
        cep: entrada.cep,
        regiaoFreteDigito: entrada.cep[0]!,
        pesoTotalGramas: seguro(peso),
        valorCentavos: seguro(gratis ? 0n : BigInt(faixas[0]!.valor_centavos)),
        freteGratis: gratis,
        prazoEntregaDiasUteis: regiao.prazo_entrega_dias_uteis,
        faltaParaFreteGratisCentavos: seguro(falta),
      };
    });
  }
}
