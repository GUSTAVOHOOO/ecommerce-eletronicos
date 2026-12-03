/**
 * Apoio dos e2e de revisão e criação de Pedido (M2-BE-03/04, aceite do Marco 2).
 * Não é um spec: o jest-e2e só executa arquivos `*.e2e-spec.ts`.
 *
 * Estende o ambiente de Pagamentos (app escutando, clientes com login, limpeza de
 * sessões e chaves de idempotência) com Produtos, Carrinhos, Cupons e Pedidos.
 *
 * Invariante de Estoque (RNF-CON-03): todo Estoque nasce de uma Movimentação de
 * ENTRADA e todo ajuste do teste grava uma de AJUSTE, para que
 * `produtos.estoque = SUM(movimentacoes_estoque.quantidade)` valha nos Produtos do teste.
 *
 * Limpeza: Pedidos, Histórico, Movimentações e usos de Cupom são imutáveis ou presos
 * por FK RESTRICT. No fim, os Pedidos ainda pendentes do teste são vencidos e
 * cancelados pelo próprio job de expiração (devolvendo Estoque e Cupom), os Carrinhos
 * são apagados e os Produtos do teste são desativados.
 */
import { randomUUID } from 'node:crypto';
import { ExpiracaoPrazoJob } from '../src/modules/pagamentos/expiracao-prazo.job.js';
import { RevisaoPedidoService } from '../src/modules/pedidos/revisao-pedido.service.js';
import { AmbientePagamentos, type ClienteTeste, type Forma } from './apoio-pagamentos.js';

export const CEP_TESTE = '60000000';

export interface ClienteCompra extends ClienteTeste {
  enderecoId: string;
}

export interface EntradaRevisao {
  enderecoEntregaId: string;
  formaPagamento: Forma;
  parcelas?: number;
  cupomCodigo?: string;
}

export interface ItemCarrinhoTeste {
  produtoId: string;
  quantidade: number;
}

export interface OpcoesCupom {
  tipo: 'VALOR_FIXO' | 'PERCENTUAL';
  valorCentavos?: number;
  percentual?: number;
  tetoCentavos?: number;
  limiteUsos?: number;
  umUsoPorCliente?: boolean;
  acumulaComPromocao?: boolean;
}

export interface PedidoPagoTeste {
  id: string;
  pagamentoId: string;
  totalCentavos: number;
}

export interface SaldoEstoque {
  id: string;
  estoque: number;
  soma: number;
}

export class AmbientePedidos extends AmbientePagamentos {
  /** Sufixo curto e sem hífen: entra em slugs, códigos de Cupom e nomes de objetos SQL. */
  readonly sufixo = randomUUID().replace(/-/g, '').slice(0, 16);
  admin!: string;
  private subcategoria!: string;
  private faixa: string | undefined;
  private readonly produtos: string[] = [];
  private readonly clientes: string[] = [];

  override async iniciar(): Promise<void> {
    await super.iniciar();
    this.admin = await this.criarUsuarioInterno('ADMINISTRADOR', `pedidos-${this.sufixo}`);
    const categoria = await this.id(
      // Nome único: uq_categorias_nome é NULLS NOT DISTINCT na raiz e as suítes de Pedido rodam no mesmo banco.
      'INSERT INTO categorias (nivel, nome, slug) VALUES (1, $2, $1) RETURNING id',
      [`pedidos-${this.sufixo}`, `Teste Pedidos ${this.sufixo}`],
    );
    this.subcategoria = await this.id(
      "INSERT INTO categorias (categoria_pai_id, nivel, nivel_pai, nome, slug) VALUES ($1, 2, 1, 'Sub', $2) RETURNING id",
      [categoria, `sub-pedidos-${this.sufixo}`],
    );
    // Mesma proteção do e2e de Carrinho: só cria a faixa da região 6 se o banco não tiver.
    const regiao = await this.id("SELECT id FROM regioes_frete WHERE digito_cep = '6'", []);
    const faixas = (await this.banco.query('SELECT id FROM faixas_frete WHERE regiao_frete_id = $1 LIMIT 1', [
      regiao,
    ])) as unknown[];
    if (faixas.length === 0) {
      this.faixa = await this.id(
        'INSERT INTO faixas_frete (regiao_frete_id, peso_min_gramas, valor_centavos) VALUES ($1, 0, 1590) RETURNING id',
        [regiao],
      );
    }
  }

  /** Falha na limpeza não pode deixar a app e o banco abertos (o Jest ficaria pendurado). */
  override async encerrar(): Promise<void> {
    try {
      await this.limparPedidos();
    } finally {
      await super.encerrar();
    }
  }

  private async limparPedidos(): Promise<void> {
    if (this.app && this.banco?.isInitialized) {
      const pendentes = (await this.banco.query(
        "SELECT id FROM pedidos WHERE cliente_id = ANY($1::uuid[]) AND status = 'AGUARDANDO_PAGAMENTO'",
        [this.clientes],
      )) as Array<{ id: string }>;
      if (pendentes.length) await this.vencer(pendentes.map((p) => p.id));
      await this.banco.query('DELETE FROM carrinhos WHERE cliente_id = ANY($1::uuid[])', [this.clientes]);
      await this.banco.query('UPDATE produtos SET ativo = false WHERE id = ANY($1::uuid[])', [this.produtos]);
      if (this.faixa) await this.banco.query('DELETE FROM faixas_frete WHERE id = $1', [this.faixa]);
    }
  }

  /** Produto ativo do teste; o Estoque inicial entra por Movimentação de ENTRADA. */
  async criarProduto(
    rotulo: string,
    opcoes: { estoque: number; precoCentavos?: number; pesoGramas?: number },
  ): Promise<string> {
    const id = await this.id(
      "INSERT INTO produtos (categoria_id, nome, slug, marca, descricao, preco_centavos, peso_gramas, estoque, ativo) VALUES ($1, $2, $3, 'Marca', 'Descricao', $4, $5, 0, true) RETURNING id",
      [
        this.subcategoria,
        `Produto ${rotulo}`,
        `${rotulo.toLowerCase()}-${randomUUID()}`,
        opcoes.precoCentavos ?? 10000,
        opcoes.pesoGramas ?? 100,
      ],
    );
    this.produtos.push(id);
    if (opcoes.estoque > 0) await this.movimentar(id, 'ENTRADA', opcoes.estoque);
    return id;
  }

  /** Leva o Estoque ao valor pedido com uma Movimentação de AJUSTE (sem quebrar o invariante). */
  async ajustarEstoque(produtoId: string, novo: number): Promise<void> {
    const delta = novo - (await this.estoque(produtoId));
    if (delta !== 0) await this.movimentar(produtoId, 'AJUSTE', delta);
  }

  private async movimentar(produtoId: string, tipo: 'ENTRADA' | 'AJUSTE', delta: number): Promise<void> {
    // Um só comando: a atualização do Estoque e a Movimentação são atômicas.
    await this.banco.query(
      `WITH novo AS (UPDATE produtos SET estoque = estoque + $2::int WHERE id = $1 RETURNING estoque)
       INSERT INTO movimentacoes_estoque (produto_id, tipo, quantidade, estoque_resultante, motivo, autor_id)
       SELECT $1, $3, $2::int, estoque, 'Ajuste do teste e2e', $4 FROM novo`,
      [produtoId, delta, tipo, this.admin],
    );
  }

  async estoque(produtoId: string): Promise<number> {
    const [linha] = (await this.banco.query('SELECT estoque FROM produtos WHERE id = $1', [produtoId])) as Array<{
      estoque: number;
    }>;
    return linha!.estoque;
  }

  /** Estoque atual e soma das Movimentações de cada Produto. */
  async saldos(produtoIds: string[]): Promise<SaldoEstoque[]> {
    return (await this.banco.query(
      `SELECT p.id, p.estoque, COALESCE(SUM(m.quantidade), 0)::int AS soma
         FROM produtos p LEFT JOIN movimentacoes_estoque m ON m.produto_id = p.id
        WHERE p.id = ANY($1::uuid[]) GROUP BY p.id ORDER BY p.id`,
      [produtoIds],
    )) as SaldoEstoque[];
  }

  async alterarPreco(produtoId: string, precoCentavos: number): Promise<void> {
    await this.banco.query('UPDATE produtos SET preco_centavos = $2 WHERE id = $1', [produtoId, precoCentavos]);
  }

  /** Cliente autenticado com Endereço de Entrega (CEP da região 6), verificado ou não. */
  async clienteCompra(rotulo: string, opcoes: { verificado?: boolean } = {}): Promise<ClienteCompra> {
    const cliente = await this.criarCliente(rotulo);
    this.clientes.push(cliente.id);
    if (opcoes.verificado ?? true)
      await this.banco.query('UPDATE usuarios SET email_verificado_em = now() WHERE id = $1', [cliente.id]);
    const enderecoId = await this.id(
      `INSERT INTO enderecos_entrega (cliente_id, apelido, destinatario, cep, logradouro, numero, bairro, cidade, uf)
       VALUES ($1, 'Casa', 'Cliente Pedidos', $2, 'Rua Teste', '123', 'Centro', 'Fortaleza', 'CE') RETURNING id`,
      [cliente.id, CEP_TESTE],
    );
    return { ...cliente, enderecoId };
  }

  /** Adiciona ao Carrinho do Cliente pela API (POST /v1/carrinho/itens). */
  adicionarAoCarrinho(auth: string, produtoId: string, quantidade = 1) {
    return this.http()
      .post('/v1/carrinho/itens')
      .set('Authorization', auth)
      .send({ produtoId, quantidade })
      .expect(200);
  }

  /**
   * Coloca os itens no Carrinho do Cliente por SQL, sem passar pela API: usado nas
   * rodadas de concorrência para não gastar o limite de requisições por minuto.
   */
  async encherCarrinho(clienteId: string, itens: ItemCarrinhoTeste[]): Promise<string> {
    await this.banco.query('INSERT INTO carrinhos (cliente_id) VALUES ($1) ON CONFLICT (cliente_id) DO NOTHING', [
      clienteId,
    ]);
    const carrinho = await this.id('SELECT id FROM carrinhos WHERE cliente_id = $1', [clienteId]);
    for (const item of itens) {
      await this.banco.query(
        `INSERT INTO itens_carrinho (carrinho_id, produto_id, quantidade, preco_referencia_centavos)
         SELECT $1, id, $3, preco_centavos FROM produtos WHERE id = $2
         ON CONFLICT (carrinho_id, produto_id) DO NOTHING`,
        [carrinho, item.produtoId, item.quantidade],
      );
    }
    return carrinho;
  }

  async itensNoCarrinho(clienteId: string): Promise<ItemCarrinhoTeste[]> {
    const linhas = (await this.banco.query(
      `SELECT i.produto_id, i.quantidade FROM itens_carrinho i JOIN carrinhos c ON c.id = i.carrinho_id
        WHERE c.cliente_id = $1 ORDER BY i.produto_id`,
      [clienteId],
    )) as Array<{ produto_id: string; quantidade: number }>;
    return linhas.map((l) => ({ produtoId: l.produto_id, quantidade: l.quantidade }));
  }

  /** Cupom vigente do teste com código único (equivalente aos do seed, sem depender dele). */
  async criarCupom(rotulo: string, opcoes: OpcoesCupom): Promise<{ id: string; codigo: string }> {
    const codigo = `${rotulo}-${this.sufixo}`.toUpperCase();
    const id = await this.id(
      `INSERT INTO cupons (codigo, tipo, valor_centavos, percentual, teto_desconto_centavos, limite_usos,
                           um_uso_por_cliente, acumula_com_promocao, valido_de, valido_ate, criado_por_id)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, now() - interval '1 day', now() + interval '1 day', $9) RETURNING id`,
      [
        codigo,
        opcoes.tipo,
        opcoes.valorCentavos ?? null,
        opcoes.percentual ?? null,
        opcoes.tetoCentavos ?? null,
        opcoes.limiteUsos ?? null,
        opcoes.umUsoPorCliente ?? false,
        opcoes.acumulaComPromocao ?? true,
        this.admin,
      ],
    );
    return { id, codigo };
  }

  /** POST /v1/pedidos/revisao pela API. */
  revisar(auth: string, entrada: EntradaRevisao) {
    return this.http().post('/v1/pedidos/revisao').set('Authorization', auth).send(entrada);
  }

  /** Mesma revisão do endpoint, chamada no serviço (sem consumir o limite de requisições). */
  async revisaoHash(clienteId: string, entrada: EntradaRevisao): Promise<string> {
    const revisao = await this.app
      .get(RevisaoPedidoService)
      .revisar(clienteId, { parcelas: 1, ...entrada, enderecoEntregaId: entrada.enderecoEntregaId.toLowerCase() });
    return revisao.revisaoHash;
  }

  /** POST /v1/pedidos; `chave` null omite o cabeçalho Idempotency-Key. */
  criarPedidoHttp(auth: string, corpo: object, chave: string | null = randomUUID()) {
    const requisicao = this.http().post('/v1/pedidos').set('Authorization', auth);
    if (chave !== null) requisicao.set('Idempotency-Key', chave);
    return requisicao.send(corpo);
  }

  /**
   * Pedido real (itens, Reservas e uso de Cupom gravados pela criação) e PAGO no cartão:
   * Carrinho por SQL e revisão no serviço; só a criação e o Pagamento passam pela API.
   */
  async pedidoPagoNoCartao(cliente: ClienteCompra, itens: ItemCarrinhoTeste[], cupomCodigo?: string): Promise<PedidoPagoTeste> {
    await this.encherCarrinho(cliente.id, itens);
    const entrada: EntradaRevisao = {
      enderecoEntregaId: cliente.enderecoId,
      formaPagamento: 'PIX',
      ...(cupomCodigo ? { cupomCodigo } : {}),
    };
    const revisaoHash = await this.revisaoHash(cliente.id, entrada);
    const criacao = await this.criarPedidoHttp(cliente.auth, { ...entrada, revisaoHash }).expect(201);
    const id = criacao.body.id as string;
    const pagamentoId = await this.pagarComCartao(cliente.auth, id);
    return { id, pagamentoId, totalCentavos: criacao.body.totalCentavos as number };
  }

  /** Pedidos do Cliente (qualquer status). */
  async pedidosDoCliente(clienteId: string): Promise<string[]> {
    const linhas = (await this.banco.query('SELECT id FROM pedidos WHERE cliente_id = $1 ORDER BY numero', [
      clienteId,
    ])) as Array<{ id: string }>;
    return linhas.map((l) => l.id);
  }

  /**
   * Vence o Prazo de Pagamento dos Pedidos e roda um lote do job de expiração
   * (UC-SIS-02): cancela, devolve Estoque (DEVOLUCAO) e devolve o uso do Cupom.
   * `criado_em` recua junto por causa do CHECK prazo_pagamento_em > criado_em.
   */
  async vencer(pedidoIds: string[]): Promise<number> {
    await this.banco.query(
      "UPDATE pedidos SET criado_em = now() - interval '4 days', prazo_pagamento_em = now() - interval '1 minute' WHERE id = ANY($1::uuid[]) AND status = 'AGUARDANDO_PAGAMENTO'",
      [pedidoIds],
    );
    return this.app.get(ExpiracaoPrazoJob).processarLote();
  }
}
