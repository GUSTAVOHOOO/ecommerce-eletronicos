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
import { Test } from '@nestjs/testing';
import * as argon2 from 'argon2';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { configurarAplicacao } from '../src/app.setup.js';
import { assinarWebhook } from '../src/common/webhook/hmac-webhook.js';

export type Forma = 'CARTAO_CREDITO' | 'PIX' | 'BOLETO';
export type TipoEventoWebhook =
  | 'PAGAMENTO_APROVADO'
  | 'PAGAMENTO_RECUSADO'
  | 'PAGAMENTO_EXPIRADO';

export interface ClienteTeste {
  id: string;
  email: string;
  auth: string;
}

export interface PedidoTeste {
  id: string;
  totalCentavos: number;
}

export const SENHA = 'Senha segura para teste 1';
/** CEP da região 6, como no e2e de Carrinho. */
const CEP = '60000000';

export class AmbientePagamentos {
  app!: INestApplication;
  banco!: DataSource;
  segredoWebhook!: string;
  toleranciaWebhookSegundos!: number;
  private senhaHash!: string;
  private readonly usuarios: ClienteTeste[] = [];
  private readonly instancias: INestApplication[] = [];

  http() {
    return request(this.app.getHttpServer());
  }

  async iniciar(): Promise<void> {
    this.banco = new DataSource({ type: 'postgres', url: process.env.DATABASE_URL_MIGRATIONS });
    await this.banco.initialize();
    this.senhaHash = await argon2.hash(SENHA);
    const { AppModule } = await import('../src/app.module.js');
    const modulo = await Test.createTestingModule({ imports: [AppModule] }).compile();
    this.app = modulo.createNestApplication();
    configurarAplicacao(this.app);
    // Servidor já escutando: o supertest reaproveita o endereço e não abre/fecha um
    // servidor por requisição (importante para os envios em paralelo do TC-SIS-02).
    await this.app.listen(0, '127.0.0.1');
    const config = this.app.get(ConfigService);
    this.segredoWebhook = config.getOrThrow<string>('WEBHOOK_HMAC_SECRET');
    this.toleranciaWebhookSegundos = Number(config.get('WEBHOOK_TOLERANCE_SECONDS') ?? 300);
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
    const { AppModule } = await import('../src/app.module.js');
    const modulo = await Test.createTestingModule({ imports: [AppModule] }).compile();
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

  /** POST /v1/pedidos/:id/pagamentos com uma Idempotency-Key (nova por padrão). */
  criarPagamento(auth: string, pedidoId: string, corpo: object, chave: string = randomUUID()) {
    return this.http()
      .post(`/v1/pedidos/${pedidoId}/pagamentos`)
      .set('Authorization', auth)
      .set('Idempotency-Key', chave)
      .send(corpo);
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
