/**
 * Apoio dos e2e de Pagamentos e do webhook (M2-BE-05). Não é um spec: o jest-e2e
 * só executa arquivos `*.e2e-spec.ts`.
 *
 * Limpeza: `historico_pedido` e `webhook_eventos_processados` só aceitam inserções
 * (gatilho `impedir_alteracao`) e prendem Pedido, Pagamento e Cliente por FK
 * RESTRICT. Por isso cada teste cria dados com ids e e-mails únicos e, ao final,
 * apaga apenas o que é apagável (chaves de idempotência, sessões e tentativas de login).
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

/**
 * Pedido já no Status pedido por INSERT direto (o gatilho tg_pedidos_transicao só atua em UPDATE),
 * sem itens e sem Pagamento, com as colunas que os CHECK ck_pedidos_* exigem nesse Status.
 * Prazo de Pagamento de 30 minutos (PIX).
 */
export async function inserirPedidoNoStatus(
  executor: ExecutorSql,
  clienteId: string,
  status: StatusPedidoTeste,
  totalCentavos = 20000,
): Promise<string> {
  const [linha] = (await executor.query(
    `INSERT INTO pedidos (
      cliente_id, status, forma_pagamento, parcelas, subtotal_centavos, desconto_cupom_centavos, frete_centavos,
      total_centavos, peso_total_gramas, regiao_frete_digito, prazo_entrega_dias_uteis,
      entrega_destinatario, entrega_cep, entrega_logradouro, entrega_numero, entrega_bairro,
      entrega_cidade, entrega_uf, criado_em, prazo_pagamento_em,
      pago_em, enviado_em, entregue_em, cancelado_em, motivo_cancelamento, transportadora, codigo_rastreio
    ) VALUES (
      $1, $2::status_pedido, 'PIX', 1, $3, 0, 0, $3, 100, '6', 2,
      'Cliente Matriz', '${CEP}', 'Rua Teste', '123', 'Centro', 'Fortaleza', 'CE',
      date_trunc('second', now()), date_trunc('second', now()) + interval '30 minutes',
      $4, $5, $6, $7, $8, $9, $10
    ) RETURNING id`,
    [clienteId, status, totalCentavos, ...carimbosDoStatus(status)],
  )) as Array<{ id: string }>;
  return linha!.id;
}

export class AmbientePagamentos {
  app!: INestApplication;
  banco!: DataSource;
  segredoWebhook!: string;
  toleranciaWebhookSegundos!: number;
  private senhaHash!: string;
  private readonly usuarios: ClienteTeste[] = [];
  private readonly instancias: INestApplication[] = [];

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

  async encerrar(): Promise<void> {
    for (const instancia of this.instancias.splice(0)) await instancia.close();
    if (this.app) await this.app.close();
    if (!this.banco?.isInitialized) return;
    const ids = this.usuarios.map((u) => u.id);
    const emails = this.usuarios.map((u) => u.email);
    await this.banco.query('DELETE FROM idempotency_keys WHERE usuario_id = ANY($1::uuid[])', [ids]);
    await this.banco.query('DELETE FROM tokens_renovacao WHERE usuario_id = ANY($1::uuid[])', [ids]);
    await this.banco.query('DELETE FROM tentativas_login WHERE email = ANY($1::text[])', [emails]);
    await this.banco.destroy();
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
   * Pedido em AGUARDANDO_PAGAMENTO por SQL, como o e2e de consulta de Pedido faz.
   * O Prazo de Pagamento segue a criação do Pedido (criacao-pedido.service.ts):
   * 3 dias corridos para boleto e 30 minutos para PIX/cartão. Os instantes são
   * truncados em segundos para comparar com o que o gateway devolve (precisão de ms).
   */
  async criarPedido(
    clienteId: string,
    forma: Forma,
    opcoes: { totalCentavos?: number; parcelas?: number } = {},
  ): Promise<PedidoTeste> {
    const totalCentavos = opcoes.totalCentavos ?? 20000;
    const parcelas = opcoes.parcelas ?? 1;
    const id = await this.id(
      `INSERT INTO pedidos (
        cliente_id, forma_pagamento, parcelas, subtotal_centavos, desconto_cupom_centavos, frete_centavos,
        total_centavos, peso_total_gramas, regiao_frete_digito, prazo_entrega_dias_uteis,
        entrega_destinatario, entrega_cep, entrega_logradouro, entrega_numero, entrega_bairro,
        entrega_cidade, entrega_uf, criado_em, prazo_pagamento_em
      ) VALUES (
        $1, $2::forma_pagamento, $3, $4, 0, 0, $4, 100, '6', 2,
        'Cliente Pagamentos', $5, 'Rua Teste', '123', 'Centro', 'Fortaleza', 'CE',
        date_trunc('second', now()),
        date_trunc('second', now()) + CASE WHEN $2::forma_pagamento = 'BOLETO' THEN interval '3 days' ELSE interval '30 minutes' END
      ) RETURNING id`,
      [clienteId, forma, parcelas, totalCentavos, CEP],
    );
    return { id, totalCentavos };
  }

  /** Pedido já no Status pedido, por INSERT direto (ver `inserirPedidoNoStatus`). */
  criarPedidoNoStatus(clienteId: string, status: StatusPedidoTeste): Promise<string> {
    return inserirPedidoNoStatus(this.banco, clienteId, status);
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
