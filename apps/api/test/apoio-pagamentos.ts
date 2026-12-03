/**
 * Apoio dos e2e de Pagamentos e do webhook (M2-BE-05). Não é um spec: o jest-e2e
 * só executa arquivos `*.e2e-spec.ts`.
 *
 * Limpeza: `historico_pedido` e `webhook_eventos_processados` só aceitam inserções
 * (gatilho `impedir_alteracao`) e prendem Pedido, Pagamento e Cliente por FK
 * RESTRICT. Por isso cada teste cria dados com ids e e-mails únicos e, ao final,
 * apaga apenas o que é apagável (chaves de idempotência, sessões e tentativas de login).
 *
 * Pedido por SQL só nasce em `inserirPedidoSql`, sempre com item: todas as suítes dividem o banco, e
 * um Pedido sem item quebraria as listas e a fila global do Operador para as outras.
 */
import { randomInt, randomUUID } from 'node:crypto';
import type { AddressInfo } from 'node:net';
import type { INestApplication } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Test, type TestingModuleBuilder } from '@nestjs/testing';
import * as argon2 from 'argon2';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { configurarAplicacao } from '../src/app.setup.js';
import { assinarWebhook } from '../src/common/webhook/hmac-webhook.js';

export type Forma = 'CARTAO_CREDITO' | 'PIX' | 'BOLETO';
export type TipoEventoWebhook =
  | 'PAGAMENTO_APROVADO'
  | 'PAGAMENTO_RECUSADO'
  | 'PAGAMENTO_EXPIRADO'
  | 'ESTORNO_CONCLUIDO'
  | 'ESTORNO_FALHOU';

/** Ajuste do módulo de teste antes do compile (ex.: trocar o provider do Gateway). */
export type AjusteModulo = (modulo: TestingModuleBuilder) => TestingModuleBuilder;

export interface ClienteTeste {
  id: string;
  email: string;
  auth: string;
}

export interface EstornoTeste {
  id: string;
  pagamento_id: string;
  valor_centavos: number;
  status: 'SOLICITADO' | 'CONCLUIDO' | 'FALHOU';
  motivo: string;
  solicitado_por_id: string | null;
  referencia_externa: string | null;
  concluido: boolean;
}

export interface PedidoTeste {
  id: string;
  totalCentavos: number;
}

export const SENHA = 'Senha segura para teste 1';
/** Cartão aprovado na hora pelo Gateway Simulado (guia §5.1). */
export const CARTAO_APROVADO = {
  numero: '4242424242424242',
  nomeTitular: 'Cliente Pagamentos',
  validadeMes: 12,
  validadeAno: 2030,
  cvv: '8427',
};
/** CEP da região 6, como no e2e de Carrinho. */
const CEP = '60000000';

export type StatusPedidoTeste =
  | 'AGUARDANDO_PAGAMENTO'
  | 'PAGO'
  | 'EM_SEPARACAO'
  | 'ENVIADO'
  | 'ENTREGUE'
  | 'CANCELADO';

export const STATUS_PEDIDO: readonly StatusPedidoTeste[] = [
  'AGUARDANDO_PAGAMENTO',
  'PAGO',
  'EM_SEPARACAO',
  'ENVIADO',
  'ENTREGUE',
  'CANCELADO',
];

/** Quem executa SQL: DataSource, EntityManager da transação ou QueryRunner. */
export interface ExecutorSql {
  query(sql: string, params?: unknown[]): Promise<unknown>;
}

/**
 * Colunas de carimbo que os CHECK ck_pedidos_* exigem (ou proíbem) em cada Status, na ordem
 * pago_em, enviado_em, entregue_em, cancelado_em, motivo_cancelamento, transportadora e
 * codigo_rastreio. Todas são preenchidas ou anuladas: um UPDATE com elas nunca viola um CHECK,
 * e um Pedido inserido com elas nasce válido no Status pedido.
 */
export function carimbosDoStatus(status: StatusPedidoTeste): unknown[] {
  const agora = new Date();
  const pago = status === 'AGUARDANDO_PAGAMENTO' || status === 'CANCELADO' ? null : agora;
  const enviado = status === 'ENVIADO' || status === 'ENTREGUE';
  return [
    pago,
    enviado ? agora : null,
    status === 'ENTREGUE' ? agora : null,
    status === 'CANCELADO' ? agora : null,
    status === 'CANCELADO' ? 'Cancelado na montagem do teste' : null,
    enviado ? 'CORREIOS' : null,
    enviado ? `BR${String(randomInt(100_000_000, 1_000_000_000))}BR` : null,
  ];
}

/** Peso do único item dos Pedidos criados por SQL: é também o `peso_total_gramas` do Pedido. */
const PESO_ITEM_GRAMAS = 100;
/** Estoque inicial do Produto dos itens: nunca chega a zero, por mais Pedidos que a suíte cancele. */
const ESTOQUE_PRODUTO_DOS_PEDIDOS = 100_000;

/**
 * Produto real para o item dos Pedidos criados por SQL (`inserirPedidoSql`), numa Categoria própria.
 * Fica fora do catálogo (inativo) e nunca é apagado: `itens_pedido` o prende por FK RESTRICT. O Estoque
 * nasce de uma ENTRADA do `autorId` (Administrador), para valer `estoque = SUM(movimentações)` (RN-EST-04)
 * também depois das DEVOLUCAO que o cancelamento desses Pedidos grava. Não use um Produto cujo Estoque o
 * teste confere: o cancelamento devolve o item a ele.
 */
export async function criarProdutoDosPedidos(executor: ExecutorSql, autorId: string): Promise<string> {
  const sufixo = randomUUID();
  const primeiroId = async (sql: string, params: unknown[]) =>
    ((await executor.query(sql, params)) as Array<{ id: string }>)[0]!.id;
  const raiz = await primeiroId('INSERT INTO categorias (nivel, nome, slug) VALUES (1, $1, $2) RETURNING id', [
    `Pedidos por SQL ${sufixo}`,
    `pedidos-sql-${sufixo}`,
  ]);
  const sub = await primeiroId(
    "INSERT INTO categorias (categoria_pai_id, nivel, nivel_pai, nome, slug) VALUES ($1, 2, 1, 'Sub', $2) RETURNING id",
    [raiz, `sub-pedidos-sql-${sufixo}`],
  );
  const produtoId = await primeiroId(
    `INSERT INTO produtos (categoria_id, nome, slug, marca, descricao, preco_centavos, peso_gramas, estoque, ativo)
     VALUES ($1, 'Produto dos Pedidos por SQL', $2, 'Marca Teste', 'Item dos Pedidos criados por SQL nos e2e', 20000, $3, 0, false)
     RETURNING id`,
    [sub, `produto-pedidos-sql-${sufixo}`, PESO_ITEM_GRAMAS],
  );
  // Um só comando: a atualização do Estoque e a Movimentação são atômicas.
  await executor.query(
    `WITH novo AS (UPDATE produtos SET estoque = estoque + $2::int WHERE id = $1 RETURNING estoque)
     INSERT INTO movimentacoes_estoque (produto_id, tipo, quantidade, estoque_resultante, motivo, autor_id)
     SELECT $1, 'ENTRADA', $2::int, estoque, 'Estoque do Produto dos Pedidos por SQL', $3 FROM novo`,
    [produtoId, ESTOQUE_PRODUTO_DOS_PEDIDOS, autorId],
  );
  return produtoId;
}

export interface PedidoSql {
  clienteId: string;
  /** Produto real do item (`criarProdutoDosPedidos`): o snapshot de nome e marca sai dele. */
  produtoId: string;
  /** Padrão AGUARDANDO_PAGAMENTO; os carimbos do Status vêm de `carimbosDoStatus`. */
  status?: StatusPedidoTeste;
  /** Padrão PIX. O Prazo de Pagamento é de 3 dias corridos no boleto e 30 minutos no PIX e no cartão. */
  forma?: Forma;
  parcelas?: number;
  /** Padrão 20000: é o preço unitário do único item (quantidade 1). */
  subtotalCentavos?: number;
  /** Exige `cupomCodigo` (ck_pedidos_desconto) e vai inteiro para o item. */
  descontoCupomCentavos?: number;
  cupomCodigo?: string;
  freteCentavos?: number;
  destinatario?: string;
  logradouro?: string;
}

/**
 * Helper central dos e2e para criar Pedido por SQL (a exceção é eventos-expiracao, que grava vários
 * itens com Reserva logo depois do Pedido). Em produção não existe Pedido sem item: as listas
 * (`totalItens`, minimum 1 no contrato), a fila global do Operador e a elegibilidade de Avaliação
 * dependem disso, e todas as suítes dividem o mesmo banco.
 *
 * Um só comando grava o Pedido (INSERT direto: o gatilho tg_pedidos_transicao só atua em UPDATE, e
 * as colunas de carimbo cumprem os CHECK ck_pedidos_* do Status) e um item coerente com ele:
 * quantidade 1, preço unitário (original igual, sem Promoção) = subtotal, desconto do Cupom inteiro
 * no item, total do item = subtotal - desconto e peso unitário = peso total. Se o Produto não existir,
 * o comando inteiro falha (produto_nome NOT NULL e FK): nunca sobra Pedido sem item. Sem Histórico,
 * Pagamento nem Reserva de Estoque; o cancelamento devolve o item como DEVOLUCAO, com o invariante
 * do Estoque preservado. Instantes truncados em segundos, para comparar com o que o Gateway devolve.
 */
export async function inserirPedidoSql(executor: ExecutorSql, dados: PedidoSql): Promise<PedidoTeste> {
  const status = dados.status ?? 'AGUARDANDO_PAGAMENTO';
  const subtotal = dados.subtotalCentavos ?? 20000;
  const desconto = dados.descontoCupomCentavos ?? 0;
  const frete = dados.freteCentavos ?? 0;
  const totalCentavos = subtotal - desconto + frete;
  const [linha] = (await executor.query(
    `WITH pedido AS (
       INSERT INTO pedidos (
         cliente_id, status, forma_pagamento, parcelas, subtotal_centavos, desconto_cupom_centavos, cupom_codigo,
         frete_centavos, total_centavos, peso_total_gramas, regiao_frete_digito, prazo_entrega_dias_uteis,
         entrega_destinatario, entrega_cep, entrega_logradouro, entrega_numero, entrega_bairro,
         entrega_cidade, entrega_uf, criado_em, prazo_pagamento_em,
         pago_em, enviado_em, entregue_em, cancelado_em, motivo_cancelamento, transportadora, codigo_rastreio
       ) VALUES (
         $1::uuid, $2::status_pedido, $3::forma_pagamento, $4::smallint, $5::bigint, $6::bigint, $7::citext,
         $8::bigint, $9::bigint, $10::int, '6', 2,
         $11, '${CEP}', $12, '123', 'Centro', 'Fortaleza', 'CE', date_trunc('second', now()),
         date_trunc('second', now()) + CASE WHEN $3::forma_pagamento = 'BOLETO' THEN interval '3 days' ELSE interval '30 minutes' END,
         $13, $14, $15, $16, $17, $18, $19
       ) RETURNING id
     ), item AS (
       INSERT INTO itens_pedido (
         pedido_id, produto_id, produto_nome, produto_marca, quantidade, preco_unitario_original_centavos,
         preco_unitario_centavos, desconto_cupom_centavos, total_centavos, peso_unitario_gramas
       ) VALUES (
         (SELECT id FROM pedido), $20::uuid,
         (SELECT nome FROM produtos WHERE id = $20::uuid), (SELECT marca FROM produtos WHERE id = $20::uuid),
         1, $5::bigint, $5::bigint, $6::bigint, $5::bigint - $6::bigint, $10::int
       )
     )
     SELECT id FROM pedido`,
    [
      dados.clienteId,
      status,
      dados.forma ?? 'PIX',
      dados.parcelas ?? 1,
      subtotal,
      desconto,
      dados.cupomCodigo ?? null,
      frete,
      totalCentavos,
      PESO_ITEM_GRAMAS,
      dados.destinatario ?? 'Cliente Teste',
      dados.logradouro ?? 'Rua Teste',
      ...carimbosDoStatus(status),
      dados.produtoId,
    ],
  )) as Array<{ id: string }>;
  return { id: linha!.id, totalCentavos };
}

/**
 * Pedido já no Status pedido, sem Pagamento, com um item do Produto dado (ver `inserirPedidoSql`).
 * Total de R$ 200,00 no PIX, Prazo de Pagamento de 30 minutos.
 */
export async function inserirPedidoNoStatus(
  executor: ExecutorSql,
  clienteId: string,
  status: StatusPedidoTeste,
  produtoId: string,
): Promise<string> {
  return (await inserirPedidoSql(executor, { clienteId, produtoId, status, destinatario: 'Cliente Matriz' })).id;
}

export class AmbientePagamentos {
  app!: INestApplication;
  banco!: DataSource;
  segredoWebhook!: string;
  toleranciaWebhookSegundos!: number;
  private senhaHash!: string;
  private readonly usuarios: ClienteTeste[] = [];
  private readonly instancias: INestApplication[] = [];
  private produtoPedidosSql: Promise<string> | undefined;

  /** `ajustar` vale para o app principal e para cada `novaInstancia()`. */
  constructor(private readonly ajustar: AjusteModulo = (modulo) => modulo) {}

  http() {
    return request(this.app.getHttpServer());
  }

  async iniciar(): Promise<void> {
    this.banco = new DataSource({ type: 'postgres', url: process.env.DATABASE_URL_MIGRATIONS });
    await this.banco.initialize();
    this.senhaHash = await argon2.hash(SENHA);
    const modulo = await this.compilar();
    this.app = modulo.createNestApplication();
    configurarAplicacao(this.app);
    // Servidor já escutando: o supertest reaproveita o endereço e não abre/fecha um
    // servidor por requisição (importante para os envios em paralelo do TC-SIS-02).
    await this.app.listen(0, '127.0.0.1');
    const config = this.app.get(ConfigService);
    this.segredoWebhook = config.getOrThrow<string>('WEBHOOK_HMAC_SECRET');
    this.toleranciaWebhookSegundos = Number(config.get('WEBHOOK_TOLERANCE_SECONDS') ?? 300);
  }

  private async compilar() {
    const { AppModule } = await import('../src/app.module.js');
    return this.ajustar(Test.createTestingModule({ imports: [AppModule] })).compile();
  }

  /** Porta do servidor do app principal (para clientes HTTP fora do supertest, como o SSE). */
  porta(): number {
    return (this.app.getHttpServer().address() as AddressInfo).port;
  }

  /**
   * Segunda instância da API sobre o mesmo banco (TC-SIS-07, TC-SIS-08): pool, barramento
   * e jobs próprios, sem servidor HTTP. Fecha antes do app principal no `encerrar`.
   */
  async novaInstancia(): Promise<INestApplication> {
    const modulo = await this.compilar();
    const instancia = modulo.createNestApplication();
    configurarAplicacao(instancia);
    await instancia.init();
    this.instancias.push(instancia);
    return instancia;
  }

  /** Administrador ou Operador Logístico ativo (sem login), com e-mail único. */
  async criarUsuarioInterno(papel: 'ADMINISTRADOR' | 'OPERADOR_LOGISTICO', rotulo: string): Promise<string> {
    const email = `int-${rotulo.toLowerCase()}-${randomUUID()}@example.com`;
    return this.id(
      'INSERT INTO usuarios (papel, nome, email, senha_hash) VALUES ($1::papel_usuario, $2, $3, $4) RETURNING id',
      [papel, `Teste ${papel}`, email, this.senhaHash],
    );
  }

  /**
   * Administrador ou Operador Logístico ativo e já autenticado (Marco 3). Entra na mesma
   * limpeza dos Clientes (sessões, tentativas de login e chaves de idempotência).
   */
  async criarUsuarioInternoAutenticado(
    papel: 'ADMINISTRADOR' | 'OPERADOR_LOGISTICO',
    rotulo: string,
  ): Promise<ClienteTeste> {
    const id = await this.criarUsuarioInterno(papel, rotulo);
    const [linha] = (await this.banco.query('SELECT email FROM usuarios WHERE id = $1', [id])) as Array<{
      email: string;
    }>;
    const usuario: ClienteTeste = { id, email: linha!.email, auth: '' };
    this.usuarios.push(usuario);
    const resposta = await this.http().post('/v1/auth/login').send({ email: usuario.email, senha: SENHA }).expect(200);
    usuario.auth = `Bearer ${resposta.body.accessToken}`;
    return usuario;
  }

  /** Espera a condição valer (consultas ao banco, eventos capturados), com teto de tempo. */
  async aguardar(condicao: () => Promise<boolean> | boolean, rotulo: string, limiteMs = 10_000): Promise<void> {
    const limite = Date.now() + limiteMs;
    while (!(await condicao())) {
      if (Date.now() > limite) throw new Error(`Tempo esgotado esperando: ${rotulo}`);
      await new Promise((resolver) => setTimeout(resolver, 25));
    }
  }

  /**
   * Fecha tudo mesmo com falha no meio (senão o Jest fica pendurado): cada instância, a app e o banco
   * fecham independentemente; os erros são juntados e o primeiro é relançado no fim.
   */
  async encerrar(): Promise<void> {
    const erros: unknown[] = [];
    for (const instancia of this.instancias.splice(0)) await instancia.close().catch((e: unknown) => erros.push(e));
    if (this.app) await this.app.close().catch((e: unknown) => erros.push(e));
    if (this.banco?.isInitialized) {
      try {
        const ids = this.usuarios.map((u) => u.id);
        const emails = this.usuarios.map((u) => u.email);
        await this.banco.query('DELETE FROM idempotency_keys WHERE usuario_id = ANY($1::uuid[])', [ids]);
        await this.banco.query('DELETE FROM tokens_renovacao WHERE usuario_id = ANY($1::uuid[])', [ids]);
        await this.banco.query('DELETE FROM tentativas_login WHERE email = ANY($1::text[])', [emails]);
      } catch (e) {
        erros.push(e);
      } finally {
        await this.banco.destroy().catch((e: unknown) => erros.push(e));
      }
    }
    if (erros.length > 0) throw erros[0];
  }

  async id(sql: string, params: unknown[]): Promise<string> {
    const [linha] = (await this.banco.query(sql, params)) as Array<{ id: string }>;
    return linha!.id;
  }

  async contar(sql: string, params: unknown[]): Promise<number> {
    const [linha] = (await this.banco.query(sql, params)) as Array<{ n: number | string }>;
    return Number(linha!.n);
  }

  /** Cliente novo (e-mail único) já autenticado. */
  async criarCliente(rotulo: string): Promise<ClienteTeste> {
    const email = `pag-${rotulo.toLowerCase()}-${randomUUID()}@example.com`;
    const id = await this.id(
      "INSERT INTO usuarios (papel, nome, email, senha_hash, cpf, telefone) VALUES ('CLIENTE', 'Teste Pagamentos', $1, $2, $3, '11999999999') RETURNING id",
      [email, this.senhaHash, String(randomInt(10000000000, 100000000000))],
    );
    const cliente: ClienteTeste = { id, email, auth: '' };
    this.usuarios.push(cliente);
    const resposta = await this.http().post('/v1/auth/login').send({ email, senha: SENHA }).expect(200);
    cliente.auth = `Bearer ${resposta.body.accessToken}`;
    return cliente;
  }

  /**
   * Pedido em AGUARDANDO_PAGAMENTO por SQL, com um item do Produto da suíte (`inserirPedidoSql`).
   * O Prazo de Pagamento segue a criação do Pedido (criacao-pedido.service.ts):
   * 3 dias corridos para boleto e 30 minutos para PIX/cartão.
   */
  async criarPedido(
    clienteId: string,
    forma: Forma,
    opcoes: { totalCentavos?: number; parcelas?: number } = {},
  ): Promise<PedidoTeste> {
    return inserirPedidoSql(this.banco, {
      clienteId,
      produtoId: await this.produtoDosPedidos(),
      forma,
      parcelas: opcoes.parcelas ?? 1,
      subtotalCentavos: opcoes.totalCentavos ?? 20000,
      destinatario: 'Cliente Pagamentos',
    });
  }

  /** Pedido já no Status pedido, por INSERT direto (ver `inserirPedidoNoStatus`). */
  async criarPedidoNoStatus(clienteId: string, status: StatusPedidoTeste): Promise<string> {
    return inserirPedidoNoStatus(this.banco, clienteId, status, await this.produtoDosPedidos());
  }

  /**
   * Produto do item dos Pedidos criados por SQL nesta suíte (`criarProdutoDosPedidos`), criado na
   * primeira chamada e reaproveitado depois; a promessa guardada evita dois Produtos em chamadas paralelas.
   */
  produtoDosPedidos(): Promise<string> {
    this.produtoPedidosSql ??= this.criarUsuarioInterno('ADMINISTRADOR', 'produto-pedidos-sql').then((autor) =>
      criarProdutoDosPedidos(this.banco, autor),
    );
    return this.produtoPedidosSql;
  }

  /** POST /v1/pedidos/:id/pagamentos com uma Idempotency-Key (nova por padrão). */
  criarPagamento(auth: string, pedidoId: string, corpo: object, chave: string = randomUUID()) {
    return this.http()
      .post(`/v1/pedidos/${pedidoId}/pagamentos`)
      .set('Authorization', auth)
      .set('Idempotency-Key', chave)
      .send(corpo);
  }

  /** Pagamento por cartão aprovado na hora: o Pedido passa a PAGO na mesma requisição. */
  async pagarComCartao(auth: string, pedidoId: string): Promise<string> {
    const resposta = await this.criarPagamento(auth, pedidoId, {
      forma: 'CARTAO_CREDITO',
      parcelas: 1,
      cartao: CARTAO_APROVADO,
    }).expect(201);
    if (resposta.body.status !== 'APROVADO') throw new Error(`Cartão não aprovado: ${String(resposta.body.status)}`);
    return resposta.body.id as string;
  }

  /** Estornos dos Pagamentos do Pedido, do mais antigo ao mais novo. */
  async estornosDoPedido(pedidoId: string): Promise<EstornoTeste[]> {
    const linhas = (await this.banco.query(
      `SELECT e.id, e.pagamento_id, e.valor_centavos, e.status, e.motivo, e.solicitado_por_id, e.referencia_externa,
              e.concluido_em IS NOT NULL AS concluido
         FROM estornos e JOIN pagamentos p ON p.id = e.pagamento_id
        WHERE p.pedido_id = $1 ORDER BY e.criado_em, e.id`,
      [pedidoId],
    )) as Array<Omit<EstornoTeste, 'valor_centavos'> & { valor_centavos: string }>;
    // bigint chega do node-pg como texto.
    return linhas.map((l) => ({ ...l, valor_centavos: Number(l.valor_centavos) }));
  }

  /**
   * Espera o envio do Estorno ao Gateway (disparado sem aguardar depois do commit) gravar a
   * referência; o webhook de Estorno só acha o Estorno por ela (D-57). Devolve a referência.
   */
  async referenciaDoEstorno(estornoId: string, diferenteDe: string | null = null): Promise<string> {
    let referencia: string | null = null;
    await this.aguardar(async () => {
      const [linha] = (await this.banco.query('SELECT referencia_externa FROM estornos WHERE id = $1', [
        estornoId,
      ])) as Array<{ referencia_externa: string | null }>;
      referencia = linha?.referencia_externa ?? null;
      return referencia !== null && referencia !== diferenteDe;
    }, `referência do Estorno ${estornoId}`);
    return referencia!;
  }

  async referenciaExterna(pagamentoId: string): Promise<string> {
    const [linha] = (await this.banco.query('SELECT referencia_externa FROM pagamentos WHERE id = $1', [
      pagamentoId,
    ])) as Array<{ referencia_externa: string }>;
    return linha!.referencia_externa;
  }

  async statusPagamento(pagamentoId: string): Promise<string> {
    const [linha] = (await this.banco.query('SELECT status FROM pagamentos WHERE id = $1', [
      pagamentoId,
    ])) as Array<{ status: string }>;
    return linha!.status;
  }

  async statusPedido(pedidoId: string): Promise<string> {
    const [linha] = (await this.banco.query('SELECT status FROM pedidos WHERE id = $1', [pedidoId])) as Array<{
      status: string;
    }>;
    return linha!.status;
  }

  /** Corpo de webhook do Gateway Simulado (WebhookPagamentoEntrada). */
  evento(
    tipo: TipoEventoWebhook,
    referenciaExterna: string,
    valorCentavos: number,
    extra: { eventoId?: string; motivoRecusa?: string } = {},
  ) {
    return {
      provedor: 'simulador',
      eventoId: extra.eventoId ?? `evt-e2e-${randomUUID()}`,
      tipo,
      referenciaExterna,
      valorCentavos,
      ocorridoEm: new Date().toISOString(),
      ...(extra.motivoRecusa ? { motivoRecusa: extra.motivoRecusa } : {}),
    };
  }

  /**
   * POST /v1/webhooks/pagamentos com o corpo como string JSON exata: o HMAC é
   * calculado sobre esses bytes (assinarWebhook, ADR-0008).
   */
  enviarWebhook(
    corpo: object,
    opcoes: { timestampSegundos?: number; adulterarAssinatura?: boolean } = {},
  ) {
    const bruto = JSON.stringify(corpo);
    const { timestamp, signature } = assinarWebhook(bruto, this.segredoWebhook, opcoes.timestampSegundos);
    const assinatura = opcoes.adulterarAssinatura
      ? `${signature.slice(0, -1)}${signature.endsWith('0') ? '1' : '0'}`
      : signature;
    return this.http()
      .post('/v1/webhooks/pagamentos')
      .set('Content-Type', 'application/json')
      .set('X-Webhook-Timestamp', timestamp)
      .set('X-Webhook-Signature', assinatura)
      .send(bruto);
  }
}
