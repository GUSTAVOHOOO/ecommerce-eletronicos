import { Inject, Injectable, Logger } from '@nestjs/common';
import type { components } from '@loja/contrato';
import type { EntityManager } from 'typeorm';
import { ProblemaException } from '../../common/errors/problema.exception.js';
import { ConsultaPedidosService } from './consulta-pedidos.service.js';
import { avisarEstoqueMinimo } from './estoque-minimo.js';
import type { RevisaoPedidoEntrada } from './revisao-pedido.controller.js';
import { RevisaoPedidoService, type RetratoRevisao } from './revisao-pedido.service.js';

type Entrada = RevisaoPedidoEntrada & { revisaoHash: string };
type Detalhe = components['schemas']['PedidoDetalheSaida'];
type Alteracao = components['schemas']['AlteracaoValorRevisaoSaida'];
type Valores = Awaited<ReturnType<RevisaoPedidoService['calcular']>>;

/** O que mudou entre o retrato da revisão e os valores atuais (RN-PED-06, UC-COM-04 8b). */
export function compararComRetrato(visto: RetratoRevisao, atual: Valores): Alteracao[] {
  const alteracoes: Alteracao[] = [];
  for (const item of atual.itens) {
    const antes = visto.itens.find((i) => i.produtoId === item.produtoId);
    const precoAtualCentavos = item.precoUnitarioCentavos;
    if (!antes) {
      alteracoes.push({
        produtoId: item.produtoId,
        motivo: 'Item incluído no carrinho após a revisão',
        precoAnteriorCentavos: null,
        precoAtualCentavos,
      });
    } else if (antes.precoUnitarioCentavos !== precoAtualCentavos || antes.promocaoId !== item.promocaoId) {
      const motivo =
        antes.promocaoId === item.promocaoId
          ? precoAtualCentavos > antes.precoUnitarioCentavos
            ? 'Preço aumentou'
            : 'Preço reduzido'
          : item.promocaoId === null
            ? 'Promoção encerrada antes da confirmação'
            : antes.promocaoId === null
              ? 'Promoção iniciada após a revisão'
              : 'Promoção alterada após a revisão';
      alteracoes.push({
        produtoId: item.produtoId,
        motivo,
        precoAnteriorCentavos: antes.precoUnitarioCentavos,
        precoAtualCentavos,
      });
    } else if (antes.quantidade !== item.quantidade) {
      alteracoes.push({
        produtoId: item.produtoId,
        motivo: `Quantidade alterada de ${antes.quantidade} para ${item.quantidade}`,
        precoAnteriorCentavos: null,
        precoAtualCentavos: null,
      });
    }
  }
  for (const antes of visto.itens)
    if (!atual.itens.some((i) => i.produtoId === antes.produtoId))
      alteracoes.push({
        produtoId: antes.produtoId,
        motivo: 'Item removido do carrinho após a revisão',
        precoAnteriorCentavos: antes.precoUnitarioCentavos,
        precoAtualCentavos: null,
      });
  // Sem campo próprio para totais no contrato: vão com produtoId nulo. Subtotal e total já
  // se explicam pelos itens e por `novosValores`.
  const totais = [
    ['freteCentavos', 'Frete alterado'],
    ['descontoCupomCentavos', 'Desconto do Cupom alterado'],
  ] as const;
  for (const [campo, motivo] of totais)
    if (visto[campo] !== atual[campo])
      alteracoes.push({
        produtoId: null,
        motivo,
        precoAnteriorCentavos: visto[campo],
        precoAtualCentavos: atual[campo],
      });
  return alteracoes;
}

function erro(
  status: number,
  codigo: components['schemas']['CodigoErro'],
  detail: string,
  extensoes?: Record<string, unknown>,
): never {
  throw new ProblemaException({
    status,
    codigo,
    title: status === 403 ? 'Acesso negado' : status === 422 ? 'Dados inválidos' : 'Conflito',
    detail,
    extensoes,
  });
}

@Injectable()
export class CriacaoPedidoService {
  private readonly logger = new Logger(CriacaoPedidoService.name);
  constructor(
    @Inject(RevisaoPedidoService) private readonly revisao: RevisaoPedidoService,
    @Inject(ConsultaPedidosService) private readonly consulta: ConsultaPedidosService,
  ) {}

  /** O chamador é responsável pela transação READ COMMITTED e pelo rollback. */
  async criar(m: EntityManager, clienteId: string, entrada: Entrada): Promise<Detalhe> {
    const [cliente] = (await m.query(
      'SELECT ativo, papel, email_verificado_em FROM usuarios WHERE id = $1 FOR UPDATE',
      [clienteId],
    )) as Array<{ ativo: boolean; papel: string; email_verificado_em: Date | null }>;
    if (!cliente?.ativo || cliente.papel !== 'CLIENTE')
      erro(403, 'ACESSO_NEGADO', 'Conta indisponível.');
    if (!cliente.email_verificado_em)
      erro(403, 'EMAIL_NAO_VERIFICADO', 'Verifique seu e-mail antes de realizar o pedido.');

    // Carrinho antes de produtos é a mesma ordem usada pelas operações do carrinho.
    const [carrinho] = (await m.query('SELECT id FROM carrinhos WHERE cliente_id = $1 FOR UPDATE', [
      clienteId,
    ])) as Array<{ id: string }>;
    if (!carrinho) erro(409, 'CARRINHO_VAZIO', 'Carrinho vazio.');
    await m.query(
      'SELECT id FROM itens_carrinho WHERE carrinho_id = $1 ORDER BY produto_id FOR UPDATE',
      [carrinho.id],
    );
    await m.query(
      'SELECT p.id FROM produtos p JOIN itens_carrinho i ON i.produto_id = p.id WHERE i.carrinho_id = $1 ORDER BY p.id FOR UPDATE OF p',
      [carrinho.id],
    );
    await m.query(
      'SELECT pr.id FROM promocoes pr JOIN itens_carrinho i ON i.produto_id = pr.produto_id WHERE i.carrinho_id = $1 ORDER BY pr.produto_id, pr.id FOR SHARE OF pr',
      [carrinho.id],
    );
    await m.query('SELECT id FROM enderecos_entrega WHERE id = $1 AND cliente_id = $2 FOR SHARE', [
      entrada.enderecoEntregaId,
      clienteId,
    ]);
    const [cupom] =
      entrada.cupomCodigo === undefined
        ? []
        : ((await m.query(
            'SELECT id, um_uso_por_cliente FROM cupons WHERE codigo = $1::citext FOR UPDATE',
            [entrada.cupomCodigo],
          )) as Array<{ id: string; um_uso_por_cliente: boolean }>);

    const valores = await this.revisao.calcular(m, clienteId, entrada);
    if (valores.totalCentavos < 1)
      erro(422, 'CUPOM_INVALIDO', 'O desconto do Cupom não pode zerar o valor total do Pedido.');
    if (valores.cupomCodigo !== null && valores.descontoCupomCentavos <= 0)
      erro(422, 'CUPOM_INVALIDO', 'O Cupom não gera desconto para este Pedido.');
    if (valores.revisaoHash !== entrada.revisaoHash) {
      const [guardada] = (await m.query(
        'SELECT retrato FROM revisoes_pedido WHERE cliente_id = $1 AND revisao_hash = $2 AND expira_em > now()',
        [clienteId, entrada.revisaoHash],
      )) as Array<{ retrato: RetratoRevisao }>;
      if (!guardada)
        this.logger.log('Retrato da revisão ausente ou expirado: 409 VALORES_ALTERADOS sem alterações.');
      erro(409, 'VALORES_ALTERADOS', 'Os valores da revisão foram alterados.', {
        novosValores: {
          subtotalCentavos: valores.subtotalCentavos,
          descontoCupomCentavos: valores.descontoCupomCentavos,
          freteCentavos: valores.freteCentavos,
          totalCentavos: valores.totalCentavos,
          alteracoes: guardada ? compararComRetrato(guardada.retrato, valores) : [],
        },
      });
    }

    if (valores.descontoCupomCentavos > 0) {
      if (!cupom) erro(422, 'CUPOM_INVALIDO', 'Cupom inválido ou indisponível.');
      const consumidos = (await m.query(
        `WITH atualizados AS (
        UPDATE cupons SET usos = usos + 1 WHERE id = $1 AND ativo AND valido_de <= now() AND now() < valido_ate AND (limite_usos IS NULL OR usos < limite_usos) RETURNING id
      ) SELECT id FROM atualizados`,
        [cupom.id],
      )) as Array<{ id: string }>;
      if (!consumidos.length) erro(422, 'CUPOM_INVALIDO', 'Cupom inválido ou indisponível.');
    }

    const e = valores.enderecoEntrega;
    const [pedido] = (await m.query(
      `INSERT INTO pedidos (cliente_id, forma_pagamento, parcelas, subtotal_centavos, desconto_cupom_centavos, cupom_codigo, frete_centavos, frete_gratis, total_centavos, peso_total_gramas, regiao_frete_digito, prazo_entrega_dias_uteis, entrega_destinatario, entrega_cep, entrega_logradouro, entrega_numero, entrega_complemento, entrega_bairro, entrega_cidade, entrega_uf, prazo_pagamento_em)
      VALUES ($1,$2::forma_pagamento,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,
        now() + CASE WHEN $2::forma_pagamento = 'BOLETO' THEN interval '3 days' ELSE interval '30 minutes' END)
      RETURNING id`,
      [
        clienteId,
        valores.formaPagamento,
        valores.parcelas,
        valores.subtotalCentavos,
        valores.descontoCupomCentavos,
        valores.cupomCodigo,
        valores.freteCentavos,
        valores.freteGratis,
        valores.totalCentavos,
        valores.pesoTotalGramas,
        valores.regiaoFreteDigito,
        valores.prazoEntregaDiasUteis,
        e.destinatario,
        e.cep,
        e.logradouro,
        e.numero,
        e.complemento,
        e.bairro,
        e.cidade,
        e.uf,
      ],
    )) as Array<{ id: string }>;
    if (!pedido) throw new Error('Pedido não foi criado.');

    if (valores.descontoCupomCentavos > 0 && cupom) {
      const usos = (await m.query(
        `WITH inseridos AS (
        INSERT INTO usos_cupom (cupom_id, cliente_id, pedido_id, exclusivo_por_cliente, desconto_centavos)
        VALUES ($1,$2,$3,$4,$5) ON CONFLICT (cupom_id, cliente_id) WHERE exclusivo_por_cliente AND devolvido_em IS NULL DO NOTHING RETURNING id
      ) SELECT id FROM inseridos`,
        [cupom.id, clienteId, pedido.id, cupom.um_uso_por_cliente, valores.descontoCupomCentavos],
      )) as Array<{ id: string }>;
      if (!usos.length) erro(422, 'CUPOM_INVALIDO', 'Cupom já utilizado pelo cliente.');
    }
    await m.query(
      "INSERT INTO historico_pedido (pedido_id, status_novo, autor_id, autor_papel) VALUES ($1, 'AGUARDANDO_PAGAMENTO', $2, 'CLIENTE')",
      [pedido.id, clienteId],
    );
    for (const item of [...valores.itens].sort((a, b) => a.produtoId.localeCompare(b.produtoId))) {
      await m.query(
        `INSERT INTO itens_pedido (pedido_id, produto_id, produto_nome, produto_marca, quantidade, preco_unitario_original_centavos, preco_unitario_centavos, promocao_id, desconto_cupom_centavos, total_centavos, peso_unitario_gramas)
        VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)`,
        [
          pedido.id,
          item.produtoId,
          item.produtoNome,
          item.produtoMarca,
          item.quantidade,
          item.precoUnitarioOriginalCentavos,
          item.precoUnitarioCentavos,
          item.promocaoId,
          item.descontoCupomCentavos,
          item.totalCentavos,
          item.pesoUnitarioGramas,
        ],
      );
      const [estoque] = (await m.query(
        `WITH atualizados AS (UPDATE produtos SET estoque = estoque - $2 WHERE id = $1 AND estoque >= $2 RETURNING estoque, estoque_minimo) SELECT estoque, estoque_minimo FROM atualizados`,
        [item.produtoId, item.quantidade],
      )) as Array<{ estoque: number; estoque_minimo: number }>;
      if (!estoque) {
        const [atual] = (await m.query('SELECT estoque FROM produtos WHERE id = $1', [
          item.produtoId,
        ])) as Array<{ estoque: number }>;
        if (!atual) throw new Error('Produto da revisão não encontrado.');
        erro(409, 'ESTOQUE_INSUFICIENTE', 'Estoque insuficiente.', {
          itensSemEstoque: [
            {
              produtoId: item.produtoId,
              produtoNome: item.produtoNome,
              quantidadeSolicitada: item.quantidade,
              estoqueDisponivel: atual.estoque,
            },
          ],
        });
      }
      await m.query(
        "INSERT INTO movimentacoes_estoque (produto_id, tipo, quantidade, estoque_resultante, motivo, pedido_id, autor_id) VALUES ($1,'RESERVA',$2,$3,'Reserva para pedido',$4,$5)",
        [item.produtoId, -item.quantidade, estoque.estoque, pedido.id, clienteId],
      );
      const [depois, minimo] = [Number(estoque.estoque), Number(estoque.estoque_minimo)];
      await avisarEstoqueMinimo(m, { produtoId: item.produtoId, nomeProduto: item.produtoNome, antes: depois + item.quantidade, depois, minimo });
    }
    await m.query('DELETE FROM itens_carrinho WHERE carrinho_id = $1', [carrinho.id]);
    return this.consulta.obterDetalhe(m, clienteId, pedido.id);
  }
}
