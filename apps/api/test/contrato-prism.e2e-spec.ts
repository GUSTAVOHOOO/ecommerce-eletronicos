/**
 * Gate de contrato do Marco 2 (plano 7.6, RNF-MAN-01, RNF-MAN-02, ADR-0001): a API REAL atrás de
 * `prism proxy --errors`, sem violação de contrato em nenhuma resposta.
 *
 * Como o Prism 5.16 se comporta em proxy com `--errors` (lido em node_modules/@stoplight/prism-*):
 * - Rota sem `/v1`: o caminho da requisição casa com `paths` do contrato e é encaminhado para
 *   `<upstream>/v1` + caminho.
 * - Requisição fora do contrato NÃO é encaminhada: o próprio Prism responde 401 (segurança) ou 422,
 *   com `type` `https://stoplight.io/prism/errors#...`. Por isso os 401 usam um Bearer inválido (passa
 *   na checagem de presença do Prism e é recusado pela API) e os erros usam entradas válidas no
 *   contrato mas recusadas pelas regras (Luhn, cupom inexistente, timestamp antigo...).
 * - Resposta fora do contrato vira 500 (`type` ...#VIOLATIONS) com o cabeçalho `sl-violations`;
 *   avisos mantêm a resposta, mas também preenchem `sl-violations`.
 * - O corpo do upstream é lido inteiro antes de responder (`response.text()`): um stream SSE aberto
 *   nunca chegaria ao cliente. O teste do SSE encerra o stream pelo lado do servidor HTTP (só no
 *   teste) depois que a API enviou os cabeçalhos; o Prism então valida status, content-type e corpo.
 *
 * Limpeza como em apoio-pagamentos.ts: Pedido, Pagamento, Produto e Cliente ficam presos por FK
 * RESTRICT e pelo histórico só de inserção; o resto (carrinhos, endereço, faixa de frete criada)
 * é apagado. O Produto nasce com ENTRADA de Estoque (invariante RNF-CON-03).
 *
 * Marco 3 (plano 8.4 e 8.6, TC-SEG-04): as 18 operações novas, com sucesso e os erros de domínio
 * principais. O Pedido do fluxo do Marco 2 (Pago pelo webhook) segue pela separação, expedição e
 * entrega. A Avaliação não depende dele: um Pedido próprio com o Produto chega a Entregue pelas rotas
 * reais, direto na API (`AmbienteLogistica.pedidoEntregue`). Os demais Pedidos nascem por INSERT direto
 * no Status de origem, sempre com item (`inserirPedidoSql`). A fila do Operador é global (Pedidos de
 * todas as suítes): só o status e as violações do Prism são conferidos, e o contrato tem de valer para
 * qualquer Pedido real nela. Os testes do Marco 3 ficam ANTES do SSE, que deixa a conexão do Prism com
 * a API inutilizável.
 * O que o Prism recusa antes de encaminhar está em `FORA_DO_PRISM`, com o motivo, e é conferido.
 */
import { afterAll, beforeAll, describe, expect, it } from '@jest/globals';
import { type ChildProcess, spawn, spawnSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';
import http from 'node:http';
import net, { type AddressInfo } from 'node:net';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import request from 'supertest';
import { assinarWebhook } from '../src/common/webhook/hmac-webhook.js';
import { AmbienteLogistica } from './apoio-logistica.js';
import { type ClienteTeste, SENHA } from './apoio-pagamentos.js';

const executar = process.env.AUTH_E2E_DATABASE === '1' ? describe : describe.skip;

const RAIZ = resolve(dirname(fileURLToPath(import.meta.url)), '../../..');
const CONTRATO = join(RAIZ, 'packages/contrato/openapi.yaml');
const PRISM_CLI = join(RAIZ, 'packages/contrato/node_modules/@stoplight/prism-cli/dist/index.js');
const ERRO_DO_PRISM = 'https://stoplight.io/prism/errors#';
/** Cada requisição é validada contra o contrato inteiro pelo Prism: prazo folgado por teste. */
const PRAZO_TESTE = 120_000;
const BEARER_INVALIDO = 'Bearer token-invalido-para-o-teste-de-contrato';

/** Cartões do Gateway Simulado (docs/guia-desenvolvimento.md 5.1). */
const TIMEOUT_NA_PRIMEIRA = '4000000000000069';
/** 16 dígitos (válido no contrato) que falham no Luhn: o 400 vem da API, não do Prism. */
const FALHA_LUHN = '4242424242424241';
const CEP = '60000000';

/** As 14 operações do Marco 2 (plano 7.4). */
const OPERACOES_MARCO_2 = [
  'obterCarrinho',
  'adicionarItemCarrinho',
  'atualizarItemCarrinho',
  'removerItemCarrinho',
  'unirCarrinhos',
  'revisarPedido',
  'criarPedido',
  'detalharMeuPedido',
  'obterComprovantePedido',
  'criarPagamento',
  'listarPagamentosPedido',
  'detalharPagamento',
  'receberWebhookPagamento',
  'assinarFluxoNotificacoes',
];

/** As 18 operações do Marco 3 (plano 8.4). */
const OPERACOES_MARCO_3 = [
  'listarMeusPedidos',
  'cancelarMeuPedido',
  'adminCancelarPedido',
  'listarListaDesejos',
  'adicionarItemListaDesejos',
  'removerItemListaDesejos',
  'criarAvaliacaoProduto',
  'listarMinhasAvaliacoes',
  'editarAvaliacaoProduto',
  'listarNotificacoes',
  'marcarNotificacaoLida',
  'marcarTodasNotificacoesLidas',
  'operacaoListarPedidos',
  'operacaoDetalharPedido',
  'operacaoIniciarSeparacao',
  'operacaoRegistrarOcorrencia',
  'operacaoExpedirPedido',
  'operacaoConfirmarEntrega',
];

/**
 * Erros do Marco 3 que o contrato declara, mas que não chegam à API pelo Prism: a entrada que os
 * provoca já fere o contrato, e o Prism responde 422 sem encaminhar. Esses 400 ficam para os e2e diretos
 * da API. O teste "fora do Prism" confere que é o Prism quem responde por eles.
 */
const FORA_DO_PRISM = [
  {
    operacao: 'listarListaDesejos',
    caso: '400 com size=51',
    motivo: 'SizeQuery tem maximum 50: o Prism valida a query e responde 422. O mesmo vale para os outros size/page das listas do M3.',
  },
  {
    operacao: 'adicionarItemListaDesejos',
    caso: '400 com produtoId fora do formato UUID',
    motivo: 'AdicionarItemListaDesejosEntrada.produtoId é format: uuid: o Prism responde 422.',
  },
  {
    operacao: 'criarAvaliacaoProduto',
    caso: '400 com nota fora de 1..5, não inteira ou comentário acima de 2.000',
    motivo: 'SalvarAvaliacaoEntrada já limita nota (integer 1..5) e comentário (maxLength 2000): o Prism responde 422, e nenhuma entrada válida no contrato vira 400 na API.',
  },
  {
    operacao: 'editarAvaliacaoProduto',
    caso: '400 com nota não inteira',
    motivo: 'Mesmo esquema SalvarAvaliacaoEntrada: o Prism responde 422.',
  },
] as const;

interface RespostaHttp {
  status: number;
  headers: Record<string, unknown>;
  body: unknown;
}

function cartao(numero: string) {
  return { numero, nomeTitular: 'Cliente Contrato', validadeMes: 12, validadeAno: 2030, cvv: '8427' };
}

function portaLivre(): Promise<number> {
  return new Promise((ok, falha) => {
    const servidor = net.createServer();
    servidor.unref();
    servidor.on('error', falha);
    servidor.listen(0, '127.0.0.1', () => {
      const { port } = servidor.address() as AddressInfo;
      servidor.close(() => ok(port));
    });
  });
}

function conecta(porta: number): Promise<boolean> {
  return new Promise((ok) => {
    const socket = net.connect({ host: '127.0.0.1', port: porta });
    socket.once('connect', () => {
      socket.destroy();
      ok(true);
    });
    socket.once('error', () => {
      socket.destroy();
      ok(false);
    });
  });
}

/** Prism em processo único (node + dist/index.js: sem .cmd nem shell no Windows), com stdout drenado. */
class PrismProxy {
  porta = 0;
  private processo?: ChildProcess;
  private saida: string[] = [];
  private encerrado = false;

  async iniciar(upstream: string): Promise<void> {
    if (!existsSync(PRISM_CLI)) throw new Error(`Prism não encontrado em ${PRISM_CLI}: rode o pnpm install na raiz`);
    this.porta = await portaLivre();
    const args = [PRISM_CLI, 'proxy', CONTRATO, upstream, '-p', String(this.porta), '-h', '127.0.0.1', '--errors', '--multiprocess=false'];
    const processo = spawn(process.execPath, args, { cwd: dirname(CONTRATO), windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
    this.processo = processo;
    const guardar = (trecho: Buffer) => {
      this.saida.push(...trecho.toString('utf8').split(/\r?\n/).filter(Boolean));
      if (this.saida.length > 80) this.saida.splice(0, this.saida.length - 80);
    };
    processo.stdout?.on('data', guardar);
    processo.stderr?.on('data', guardar);
    processo.once('exit', () => {
      this.encerrado = true;
    });
    // Com o openapi.yaml de ~8,7 mil linhas o Prism leva ~30 s para abrir a porta numa máquina local.
    const limite = Date.now() + 120_000;
    while (!(await conecta(this.porta))) {
      if (this.encerrado) throw new Error(`Prism encerrou antes de abrir a porta:\n${this.ultimasLinhas()}`);
      if (Date.now() > limite) throw new Error(`Prism não abriu a porta ${this.porta} em 120 s:\n${this.ultimasLinhas()}`);
      await new Promise((ok) => setTimeout(ok, 250));
    }
  }

  ultimasLinhas(): string {
    return this.saida.slice(-30).join('\n');
  }

  url(): string {
    return `http://127.0.0.1:${this.porta}`;
  }

  /** Derruba a árvore do processo (no Windows o `kill` não alcança filhos). */
  async parar(): Promise<void> {
    const processo = this.processo;
    if (!processo?.pid || this.encerrado) return;
    const saiu = new Promise<void>((ok) => processo.once('exit', () => ok()));
    if (process.platform === 'win32') {
      spawnSync('taskkill', ['/pid', String(processo.pid), '/T', '/F'], { stdio: 'ignore', windowsHide: true });
    } else {
      processo.kill('SIGTERM');
    }
    await Promise.race([saiu, new Promise((ok) => setTimeout(ok, 5_000))]);
  }
}

executar('Contrato OpenAPI sob prism proxy --errors (PostgreSQL)', () => {
  const amb = new AmbienteLogistica();
  const prism = new PrismProxy();
  const cobertas = new Set<string>();
  const carrinhos = new Set<string>();
  const sufixo = randomUUID();
  const slug = `contrato-prism-${sufixo}`;
  let cliente: ClienteTeste;
  let auth: string;
  let produtoId: string;
  let enderecoId: string;
  let faixaCriada: string | undefined;
  let tokenVisitante: string;
  let pedido: { id: string; totalCentavos: number };
  let pagamentoId: string;
  let operador: ClienteTeste;
  let administrador: ClienteTeste;
  let avaliacaoId: string;

  const via = () => request(prism.url());

  /**
   * A asserção do gate: status esperado, sem `sl-violations` e resposta vinda da API (não gerada pelo
   * Prism). Em falha, o diff do Jest mostra a operação, o status, o conteúdo de sl-violations e, se o
   * Prism respondeu no lugar da API, o corpo dele (com a lista `validation`).
   */
  function conferir(operacao: string, resposta: RespostaHttp, esperado: number): void {
    const corpo = resposta.body as { type?: unknown } | null | undefined;
    const geradoPeloPrism = typeof corpo?.type === 'string' && corpo.type.startsWith(ERRO_DO_PRISM);
    expect({
      operacao,
      status: resposta.status,
      slViolations: resposta.headers['sl-violations'] ?? null,
      respostaDoPrism: geradoPeloPrism ? corpo : null,
    }).toEqual({ operacao, status: esperado, slViolations: null, respostaDoPrism: null });
    cobertas.add(operacao);
  }

  beforeAll(async () => {
    await amb.iniciar();
    await prism.iniciar(`http://127.0.0.1:${amb.porta()}/v1`);

    const admin = await amb.criarUsuarioInterno('ADMINISTRADOR', 'contrato');
    const pai = await amb.id('INSERT INTO categorias (nivel, nome, slug) VALUES (1, $1, $2) RETURNING id', [
      `Teste Contrato ${sufixo}`,
      `contrato-${sufixo}`,
    ]);
    const sub = await amb.id(
      "INSERT INTO categorias (categoria_pai_id, nivel, nivel_pai, nome, slug) VALUES ($1, 2, 1, 'Sub', $2) RETURNING id",
      [pai, `contrato-sub-${sufixo}`],
    );
    produtoId = await amb.id(
      "INSERT INTO produtos (categoria_id, nome, slug, marca, descricao, preco_centavos, peso_gramas, estoque, estoque_minimo, ativo) VALUES ($1, 'Produto Contrato', $2, 'Marca', 'Descricao', 29900, 100, 5, 0, true) RETURNING id",
      [sub, slug],
    );
    await amb.banco.query(
      "INSERT INTO movimentacoes_estoque (produto_id, tipo, quantidade, estoque_resultante, motivo, autor_id) VALUES ($1, 'ENTRADA', 5, 5, 'Estoque inicial do teste de contrato', $2)",
      [produtoId, admin],
    );
    const regiao = await amb.id("SELECT id FROM regioes_frete WHERE digito_cep = '6'", []);
    if ((await amb.contar('SELECT count(*) AS n FROM faixas_frete WHERE regiao_frete_id = $1', [regiao])) === 0) {
      faixaCriada = await amb.id(
        'INSERT INTO faixas_frete (regiao_frete_id, peso_min_gramas, valor_centavos) VALUES ($1, 0, 1590) RETURNING id',
        [regiao],
      );
    }
    cliente = await amb.criarCliente('contrato');
    // Marco 3: papéis internos com login (direto na API, só para obter os tokens).
    operador = await amb.criarUsuarioInternoAutenticado('OPERADOR_LOGISTICO', 'contrato');
    administrador = await amb.criarUsuarioInternoAutenticado('ADMINISTRADOR', 'contrato');
  }, 180_000);

  afterAll(async () => {
    await prism.parar();
    if (amb.banco?.isInitialized) {
      await amb.banco.query('DELETE FROM carrinhos WHERE id = ANY($1::uuid[]) OR cliente_id = $2', [
        [...carrinhos],
        cliente?.id ?? null,
      ]);
      if (enderecoId) await amb.banco.query('DELETE FROM enderecos_entrega WHERE id = $1', [enderecoId]);
      if (faixaCriada) await amb.banco.query('DELETE FROM faixas_frete WHERE id = $1', [faixaCriada]);
    }
    await amb.encerrar();
  }, 30_000);

  it('Marco 1 usado no fluxo: login, detalhe de Produto e Endereço de Entrega', async () => {
    conferir(
      'autenticarUsuario',
      await via().post('/auth/login').send({ email: cliente.email, senha: 'Senha errada para o contrato' }),
      401,
    );
    const login = await via().post('/auth/login').send({ email: cliente.email, senha: SENHA });
    conferir('autenticarUsuario', login, 200);
    auth = `Bearer ${login.body.accessToken}`;

    const produto = await via().get(`/produtos/${slug}`);
    conferir('detalharProduto', produto, 200);
    expect(produto.body.id).toBe(produtoId);
    conferir('detalharProduto', await via().get(`/produtos/inexistente-${sufixo}`), 404);

    const endereco = await via().post('/conta/enderecos').set('Authorization', auth).send({
      apelido: 'Casa',
      destinatario: 'Cliente Contrato',
      cep: CEP,
      logradouro: 'Rua Teste',
      numero: '123',
      bairro: 'Centro',
      cidade: 'Fortaleza',
      uf: 'CE',
    });
    conferir('criarEnderecoEntrega', endereco, 201);
    enderecoId = endereco.body.id;
  }, PRAZO_TESTE);

  it('Carrinho: adicionar, consultar, alterar, remover e unir (5 operações)', async () => {
    const criado = await via().post('/carrinho/itens').send({ produtoId, quantidade: 1 });
    conferir('adicionarItemCarrinho', criado, 200);
    tokenVisitante = criado.body.tokenVisitante;
    carrinhos.add(criado.body.id);
    const visitante = () => ({ 'X-Carrinho-Id': tokenVisitante });

    conferir(
      'adicionarItemCarrinho',
      await via().post('/carrinho/itens').set(visitante()).send({ produtoId, quantidade: 6 }),
      409,
    );
    conferir(
      'adicionarItemCarrinho',
      await via().post('/carrinho/itens').set(visitante()).send({ produtoId: randomUUID(), quantidade: 1 }),
      404,
    );

    conferir('obterCarrinho', await via().get('/carrinho').set(visitante()).query({ cep: CEP }), 200);
    conferir('obterCarrinho', await via().get('/carrinho').set(visitante()).query({ cupomCodigo: 'INEXISTENTE' }), 422);
    conferir('obterCarrinho', await via().get('/carrinho').set(visitante()).set('Authorization', BEARER_INVALIDO), 401);

    conferir(
      'atualizarItemCarrinho',
      await via().patch(`/carrinho/itens/${produtoId}`).set(visitante()).send({ quantidade: 2 }),
      200,
    );
    conferir(
      'atualizarItemCarrinho',
      await via().patch(`/carrinho/itens/${produtoId}`).set(visitante()).send({ quantidade: 6 }),
      409,
    );

    conferir('removerItemCarrinho', await via().delete(`/carrinho/itens/${produtoId}`).set(visitante()), 200);
    conferir('removerItemCarrinho', await via().delete(`/carrinho/itens/${produtoId}`).set(visitante()), 404);

    conferir(
      'adicionarItemCarrinho',
      await via().post('/carrinho/itens').set(visitante()).send({ produtoId, quantidade: 1 }),
      200,
    );
    conferir('unirCarrinhos', await via().post('/carrinho/uniao').set(visitante()).set('Authorization', BEARER_INVALIDO), 401);
    const uniao = await via().post('/carrinho/uniao').set(visitante()).set('Authorization', auth);
    conferir('unirCarrinhos', uniao, 200);
    carrinhos.add(uniao.body.carrinho.id);
    expect(uniao.body.carrinho.itens).toMatchObject([{ produtoId, quantidade: 1 }]);
  }, PRAZO_TESTE);

  it('Pedido: revisão, criação idempotente, detalhe e comprovante', async () => {
    const entrada = { enderecoEntregaId: enderecoId, formaPagamento: 'PIX' };
    const revisar = (corpo: object) => via().post('/pedidos/revisao').set('Authorization', auth).send(corpo);

    conferir('revisarPedido', await revisar(entrada), 403);
    await amb.banco.query('UPDATE usuarios SET email_verificado_em = now() WHERE id = $1', [cliente.id]);
    conferir('revisarPedido', await revisar({ ...entrada, enderecoEntregaId: randomUUID() }), 404);
    conferir('revisarPedido', await revisar({ ...entrada, parcelas: 2 }), 422);
    const revisao = await revisar(entrada);
    conferir('revisarPedido', revisao, 200);

    const corpoPedido = { ...entrada, revisaoHash: revisao.body.revisaoHash };
    const chave = randomUUID();
    const criar = (corpo: object, chaveUsada: string) =>
      via().post('/pedidos').set('Authorization', auth).set('Idempotency-Key', chaveUsada).send(corpo);
    const criado = await criar(corpoPedido, chave);
    conferir('criarPedido', criado, 201);
    expect(criado.headers['idempotency-key']).toBe(chave);
    pedido = { id: criado.body.id, totalCentavos: criado.body.totalCentavos };

    const repetido = await criar(corpoPedido, chave);
    conferir('criarPedido', repetido, 201);
    expect(repetido.body.id).toBe(pedido.id);
    conferir('criarPedido', await criar({ ...corpoPedido, formaPagamento: 'BOLETO' }, chave), 422);
    // Carrinho esvaziado pela criação: nova chave, mesmo corpo -> 409 (CARRINHO_VAZIO).
    conferir('criarPedido', await criar(corpoPedido, randomUUID()), 409);

    const rota = `/pedidos/${pedido.id}`;
    conferir('detalharMeuPedido', await via().get(rota).set('Authorization', auth), 200);
    conferir('detalharMeuPedido', await via().get(`/pedidos/${randomUUID()}`).set('Authorization', auth), 404);
    conferir('detalharMeuPedido', await via().get(rota).set('Authorization', BEARER_INVALIDO), 401);
    conferir('obterComprovantePedido', await via().get(`${rota}/comprovante`).set('Authorization', auth), 200);
    conferir(
      'obterComprovantePedido',
      await via().get(`/pedidos/${randomUUID()}/comprovante`).set('Authorization', auth),
      404,
    );
  }, PRAZO_TESTE);

  it('Pagamento: criação (201, 400, 401, 404, 409, 503), lista e detalhe', async () => {
    const pagar = (pedidoId: string, corpo: object, chave: string = randomUUID(), autorizacao = auth) =>
      via()
        .post(`/pedidos/${pedidoId}/pagamentos`)
        .set('Authorization', autorizacao)
        .set('Idempotency-Key', chave)
        .send(corpo);

    const pix = await pagar(pedido.id, { forma: 'PIX' });
    conferir('criarPagamento', pix, 201);
    pagamentoId = pix.body.id;
    conferir('criarPagamento', await pagar(pedido.id, { forma: 'PIX' }, randomUUID(), BEARER_INVALIDO), 401);
    conferir('criarPagamento', await pagar(randomUUID(), { forma: 'PIX' }), 404);

    const rotaLista = `/pedidos/${pedido.id}/pagamentos`;
    conferir('listarPagamentosPedido', await via().get(rotaLista).set('Authorization', auth), 200);
    conferir(
      'listarPagamentosPedido',
      await via().get(`/pedidos/${randomUUID()}/pagamentos`).set('Authorization', auth),
      404,
    );
    conferir('detalharPagamento', await via().get(`${rotaLista}/${pagamentoId}`).set('Authorization', auth), 200);
    conferir('detalharPagamento', await via().get(`${rotaLista}/${randomUUID()}`).set('Authorization', auth), 404);

    // 409: Pedido com boleto não troca para PIX (RN-PAG-04, TC-PAG-05).
    const pedidoBoleto = await amb.criarPedido(cliente.id, 'BOLETO');
    conferir('criarPagamento', await pagar(pedidoBoleto.id, { forma: 'BOLETO' }), 201);
    conferir('criarPagamento', await pagar(pedidoBoleto.id, { forma: 'PIX' }), 409);

    // 400 (Luhn) e 503 de timeout do gateway seguido da repetição aprovada (TC-PAG-04).
    const pedidoCartao = await amb.criarPedido(cliente.id, 'CARTAO_CREDITO');
    conferir(
      'criarPagamento',
      await pagar(pedidoCartao.id, { forma: 'CARTAO_CREDITO', parcelas: 1, cartao: cartao(FALHA_LUHN) }),
      400,
    );
    const chave = randomUUID();
    const corpoTimeout = { forma: 'CARTAO_CREDITO', parcelas: 1, cartao: cartao(TIMEOUT_NA_PRIMEIRA) };
    conferir('criarPagamento', await pagar(pedidoCartao.id, corpoTimeout, chave), 503);
    const aprovado = await pagar(pedidoCartao.id, corpoTimeout, chave);
    conferir('criarPagamento', aprovado, 201);
    expect(aprovado.body).toMatchObject({ status: 'APROVADO', cartaoUltimos4: '0069' });
    expect(JSON.stringify(aprovado.body)).not.toContain(TIMEOUT_NA_PRIMEIRA);
  }, PRAZO_TESTE);

  it('Webhook: aprovação assinada (200), assinatura inválida (401) e timestamp antigo (400)', async () => {
    const referencia = await amb.referenciaExterna(pagamentoId);
    const enviar = (corpo: object, opcoes: { timestampSegundos?: number; adulterar?: boolean } = {}) => {
      // String JSON compacta: o Prism reserializa o corpo com JSON.stringify e os bytes do HMAC se mantêm.
      const bruto = JSON.stringify(corpo);
      const { timestamp, signature } = assinarWebhook(bruto, amb.segredoWebhook, opcoes.timestampSegundos);
      const assinatura = opcoes.adulterar ? `${signature.slice(0, -1)}${signature.endsWith('0') ? '1' : '0'}` : signature;
      return via()
        .post('/webhooks/pagamentos')
        .set('Content-Type', 'application/json')
        .set('X-Webhook-Timestamp', timestamp)
        .set('X-Webhook-Signature', assinatura)
        .send(bruto);
    };

    conferir(
      'receberWebhookPagamento',
      await enviar(amb.evento('PAGAMENTO_APROVADO', referencia, pedido.totalCentavos), { adulterar: true }),
      401,
    );
    const atraso = Math.max(600, amb.toleranciaWebhookSegundos + 1);
    conferir(
      'receberWebhookPagamento',
      await enviar(amb.evento('PAGAMENTO_APROVADO', referencia, pedido.totalCentavos), {
        timestampSegundos: Math.floor(Date.now() / 1000) - atraso,
      }),
      400,
    );
    const aprovado = await enviar(amb.evento('PAGAMENTO_APROVADO', referencia, pedido.totalCentavos));
    conferir('receberWebhookPagamento', aprovado, 200);
    expect(aprovado.body).toEqual({ recebido: true, duplicado: false });
    expect(await amb.statusPedido(pedido.id)).toBe('PAGO');
  }, PRAZO_TESTE);

  // ---------------------------------------------------------------- Marco 3 (18 operações)

  it('Marco 3 Lista de Desejos: listar, adicionar (201, 404, 409) e remover (204, 404), com 401 e 403', async () => {
    const listar = (autorizacao: string) => via().get('/lista-desejos').set('Authorization', autorizacao);
    const adicionar = (autorizacao: string, id: string) =>
      via().post('/lista-desejos/itens').set('Authorization', autorizacao).send({ produtoId: id });
    const remover = (autorizacao: string, id: string) =>
      via().delete(`/lista-desejos/itens/${id}`).set('Authorization', autorizacao);

    conferir('listarListaDesejos', await listar(auth), 200);
    conferir('listarListaDesejos', await listar(BEARER_INVALIDO), 401);
    conferir('listarListaDesejos', await listar(operador.auth), 403);

    conferir('adicionarItemListaDesejos', await adicionar(auth, produtoId), 201);
    conferir('adicionarItemListaDesejos', await adicionar(auth, produtoId), 409);
    conferir('adicionarItemListaDesejos', await adicionar(auth, randomUUID()), 404);
    conferir('adicionarItemListaDesejos', await adicionar(operador.auth, produtoId), 403);
    const lista = await listar(auth);
    conferir('listarListaDesejos', lista, 200);
    expect(lista.body.itens).toMatchObject([{ produtoId }]);

    conferir('removerItemListaDesejos', await remover(auth, produtoId), 204);
    conferir('removerItemListaDesejos', await remover(auth, produtoId), 404);
    conferir('removerItemListaDesejos', await remover(operador.auth, produtoId), 403);
  }, PRAZO_TESTE);

  it('Marco 3 Operador Logístico: fila, detalhe, Ocorrência, separação, expedição e entrega (6 operações)', async () => {
    const op = (caminho: string, autorizacao = operador.auth) =>
      via().post(`/operacao/pedidos/${caminho}`).set('Authorization', autorizacao);
    const inexistente = randomUUID();

    // Fila global: tem Pedidos de outras suítes e nenhuma contagem é suposta. Só valem o status e a
    // ausência de violações, para qualquer Pedido real que esteja na página.
    conferir('operacaoListarPedidos', await via().get('/operacao/pedidos').set('Authorization', operador.auth), 200);
    conferir('operacaoListarPedidos', await via().get('/operacao/pedidos').set('Authorization', BEARER_INVALIDO), 401);
    conferir('operacaoListarPedidos', await via().get('/operacao/pedidos').set('Authorization', auth), 403);

    const detalhe = (id: string, autorizacao = operador.auth) =>
      via().get(`/operacao/pedidos/${id}`).set('Authorization', autorizacao);
    conferir('operacaoDetalharPedido', await detalhe(pedido.id), 200);
    conferir('operacaoDetalharPedido', await detalhe(inexistente), 404);
    conferir('operacaoDetalharPedido', await detalhe(pedido.id, auth), 403);

    // Ocorrência num Pedido Pago à parte: a aberta trava separação e expedição até o Administrador
    // resolvê-la, e a resolução é do Marco 4.
    const comOcorrencia = await amb.criarPedidoNoStatus(cliente.id, 'PAGO');
    const ocorrencia = (id: string, descricao: string, autorizacao = operador.auth) =>
      op(`${id}/ocorrencias`, autorizacao).send({ tipo: 'AVARIA', descricao });
    conferir('operacaoRegistrarOcorrencia', await ocorrencia(comOcorrencia, '     '), 400);
    conferir('operacaoRegistrarOcorrencia', await ocorrencia(comOcorrencia, 'Caixa violada na conferência'), 201);
    conferir('operacaoRegistrarOcorrencia', await ocorrencia(comOcorrencia, 'Segunda Ocorrência'), 409);
    conferir('operacaoRegistrarOcorrencia', await ocorrencia(inexistente, 'Caixa violada'), 404);
    conferir('operacaoRegistrarOcorrencia', await ocorrencia(comOcorrencia, 'Caixa violada', auth), 403);
    const travada = await op(`${comOcorrencia}/separacao`);
    conferir('operacaoIniciarSeparacao', travada, 409);
    expect(travada.body.codigo).toBe('PEDIDO_COM_OCORRENCIA_ABERTA');

    conferir('operacaoIniciarSeparacao', await op(`${pedido.id}/separacao`, auth), 403);
    conferir('operacaoIniciarSeparacao', await op(`${inexistente}/separacao`), 404);
    conferir('operacaoIniciarSeparacao', await op(`${pedido.id}/separacao`), 200);
    conferir('operacaoIniciarSeparacao', await op(`${pedido.id}/separacao`), 409);

    const expedir = (id: string, codigoRastreio: string, autorizacao = operador.auth) =>
      op(`${id}/expedicao`, autorizacao).send({ transportadora: 'CORREIOS', codigoRastreio });
    const rastreio = `BR${sufixo.replace(/-/g, '').slice(0, 9)}BR`;
    conferir('operacaoExpedirPedido', await expedir(pedido.id, '   '), 400);
    conferir('operacaoExpedirPedido', await expedir(pedido.id, rastreio, auth), 403);
    conferir('operacaoExpedirPedido', await expedir(inexistente, rastreio), 404);
    const expedido = await expedir(pedido.id, rastreio);
    conferir('operacaoExpedirPedido', expedido, 200);
    expect(expedido.body).toMatchObject({ status: 'ENVIADO', transportadora: 'CORREIOS', codigoRastreio: rastreio });
    conferir('operacaoExpedirPedido', await expedir(pedido.id, `${rastreio}X`), 409);

    conferir('operacaoConfirmarEntrega', await op(`${comOcorrencia}/entrega`), 409);
    conferir('operacaoConfirmarEntrega', await op(`${pedido.id}/entrega`, auth), 403);
    conferir('operacaoConfirmarEntrega', await op(`${inexistente}/entrega`), 404);
    conferir('operacaoConfirmarEntrega', await op(`${pedido.id}/entrega`), 200);
    // Já Entregue devolve o estado atual (UC-LOG-04 6a).
    const repetida = await op(`${pedido.id}/entrega`);
    conferir('operacaoConfirmarEntrega', repetida, 200);
    expect(repetida.body.status).toBe('ENTREGUE');
  }, PRAZO_TESTE);

  it('Marco 3 Pedidos do Cliente: listagem e cancelamento pelo Cliente e pelo Administrador (200, 400, 403, 404, 409)', async () => {
    conferir('listarMeusPedidos', await via().get('/pedidos').set('Authorization', auth), 200);
    const entregues = await via().get('/pedidos').query({ status: 'ENTREGUE' }).set('Authorization', auth);
    conferir('listarMeusPedidos', entregues, 200);
    expect(entregues.body.itens).toMatchObject([{ id: pedido.id, status: 'ENTREGUE' }]);
    conferir('listarMeusPedidos', await via().get('/pedidos').set('Authorization', BEARER_INVALIDO), 401);
    conferir('listarMeusPedidos', await via().get('/pedidos').set('Authorization', operador.auth), 403);

    const cancelarCliente = (id: string, autorizacao = auth) =>
      via().post(`/pedidos/${id}/cancelamento`).set('Authorization', autorizacao);
    const aguardando = await amb.criarPedidoNoStatus(cliente.id, 'AGUARDANDO_PAGAMENTO');
    conferir('cancelarMeuPedido', await cancelarCliente(aguardando, operador.auth), 403);
    const cancelado = await cancelarCliente(aguardando);
    conferir('cancelarMeuPedido', cancelado, 200);
    expect(cancelado.body.status).toBe('CANCELADO');
    conferir('cancelarMeuPedido', await cancelarCliente(aguardando), 200); // UC-COM-06 4b
    conferir('cancelarMeuPedido', await cancelarCliente(pedido.id), 409); // Entregue (RN-CAN-05)
    conferir('cancelarMeuPedido', await cancelarCliente(randomUUID()), 404);

    const cancelarAdmin = (id: string, motivo: string, autorizacao = administrador.auth) =>
      via().post(`/admin/pedidos/${id}/cancelamento`).set('Authorization', autorizacao).send({ motivo });
    const pago = await amb.criarPedidoNoStatus(cliente.id, 'PAGO');
    const MOTIVO = 'Avaria confirmada na conferência';
    // 5 espaços: válido no contrato (minLength 5), vazio depois do trim da API.
    conferir('adminCancelarPedido', await cancelarAdmin(pago, '     '), 400);
    conferir('adminCancelarPedido', await cancelarAdmin(pago, MOTIVO, operador.auth), 403);
    conferir('adminCancelarPedido', await cancelarAdmin(pago, MOTIVO, auth), 403);
    const peloAdmin = await cancelarAdmin(pago, MOTIVO);
    conferir('adminCancelarPedido', peloAdmin, 200);
    expect(peloAdmin.body).toMatchObject({ status: 'CANCELADO', cliente: { id: cliente.id } });
    conferir('adminCancelarPedido', await cancelarAdmin(pago, MOTIVO), 200);
    conferir('adminCancelarPedido', await cancelarAdmin(pedido.id, MOTIVO), 409);
    conferir('adminCancelarPedido', await cancelarAdmin(randomUUID(), MOTIVO), 404);
  }, PRAZO_TESTE);

  it('Marco 3 Avaliações: criar (201, 403, 404, 409), listar as minhas e editar (200, 404)', async () => {
    const avaliar = (id: string, corpo: object, autorizacao = auth) =>
      via().post(`/produtos/${id}/avaliacoes`).set('Authorization', autorizacao).send(corpo);
    // RN-AVA-01: Pedido Entregue do Cliente com o Produto, próprio deste teste e pelas rotas reais (carrinho,
    // revisão, criação, cartão aprovado, separação, expedição e entrega), direto na API e sem depender do
    // fluxo do Operador acima.
    await amb.banco.query('UPDATE usuarios SET email_verificado_em = now() WHERE id = $1 AND email_verificado_em IS NULL', [
      cliente.id,
    ]);
    await amb.pedidoEntregue({ ...cliente, enderecoId }, [{ produtoId, quantidade: 1 }]);
    // Cliente sem Pedido Entregue com o Produto: 403 AVALIACAO_NAO_PERMITIDA (RN-AVA-01).
    const semCompra = await amb.criarCliente('contrato-avaliacao');
    const naoPermitida = await avaliar(produtoId, { nota: 5 }, semCompra.auth);
    conferir('criarAvaliacaoProduto', naoPermitida, 403);
    expect(naoPermitida.body.codigo).toBe('AVALIACAO_NAO_PERMITIDA');
    conferir('criarAvaliacaoProduto', await avaliar(randomUUID(), { nota: 5 }), 404);
    const criada = await avaliar(produtoId, { nota: 5, comentario: 'Chegou rápido e funciona bem' });
    conferir('criarAvaliacaoProduto', criada, 201);
    avaliacaoId = criada.body.id;
    conferir('criarAvaliacaoProduto', await avaliar(produtoId, { nota: 1, comentario: null }), 409);
    conferir('criarAvaliacaoProduto', await avaliar(produtoId, { nota: 5 }, BEARER_INVALIDO), 401);

    const minhas = (autorizacao: string) => via().get('/avaliacoes/minhas').set('Authorization', autorizacao);
    const lista = await minhas(auth);
    conferir('listarMinhasAvaliacoes', lista, 200);
    expect(lista.body.itens).toMatchObject([{ id: avaliacaoId }]);
    conferir('listarMinhasAvaliacoes', await minhas(BEARER_INVALIDO), 401);
    conferir('listarMinhasAvaliacoes', await minhas(operador.auth), 403);

    const editar = (id: string, autorizacao = auth) =>
      via().patch(`/avaliacoes/${id}`).set('Authorization', autorizacao).send({ nota: 4, comentario: 'Bom, mas esquenta' });
    conferir('editarAvaliacaoProduto', await editar(avaliacaoId), 200);
    conferir('editarAvaliacaoProduto', await editar(avaliacaoId, semCompra.auth), 404); // alheia é 404
    conferir('editarAvaliacaoProduto', await editar(randomUUID()), 404);
    conferir('editarAvaliacaoProduto', await editar(avaliacaoId, operador.auth), 403);
  }, PRAZO_TESTE);

  it('Marco 3 Notificações: listar, marcar uma (200, 404) e marcar todas (204), com 401', async () => {
    const notificar = (titulo: string) =>
      amb.id(
        "INSERT INTO notificacoes (usuario_id, tipo, titulo, texto, pedido_id) VALUES ($1, 'STATUS_PEDIDO', $2, $3, $4) RETURNING id",
        [cliente.id, titulo, `${titulo}: texto da Notificação.`, pedido.id],
      );
    const primeira = await notificar('Pedido entregue');
    await notificar('Pedido enviado');

    const listar = (autorizacao: string, apenasNaoLidas?: boolean) =>
      via()
        .get('/notificacoes')
        .query(apenasNaoLidas === undefined ? {} : { apenasNaoLidas })
        .set('Authorization', autorizacao);
    conferir('listarNotificacoes', await listar(auth), 200);
    conferir('listarNotificacoes', await listar(auth, true), 200);
    conferir('listarNotificacoes', await listar(BEARER_INVALIDO), 401);
    // Todos os papéis têm Notificações (x-papeis com os três): o Operador lista as dele.
    conferir('listarNotificacoes', await listar(operador.auth), 200);

    const marcar = (id: string, autorizacao = auth) =>
      via().patch(`/notificacoes/${id}/leitura`).set('Authorization', autorizacao);
    const lida = await marcar(primeira);
    conferir('marcarNotificacaoLida', lida, 200);
    expect(lida.body).toMatchObject({ id: primeira, pedidoId: pedido.id });
    conferir('marcarNotificacaoLida', await marcar(primeira, operador.auth), 404); // de outro Usuário
    conferir('marcarNotificacaoLida', await marcar(randomUUID()), 404);
    conferir('marcarNotificacaoLida', await marcar(primeira, BEARER_INVALIDO), 401);

    const todas = (autorizacao: string) => via().post('/notificacoes/leitura-todas').set('Authorization', autorizacao);
    conferir('marcarTodasNotificacoesLidas', await todas(auth), 204);
    conferir('marcarTodasNotificacoesLidas', await todas(BEARER_INVALIDO), 401);
    const naoLidas = await listar(auth, true);
    conferir('listarNotificacoes', naoLidas, 200);
    expect(naoLidas.body).toMatchObject({ itens: [], totalNaoLidas: 0 });
  }, PRAZO_TESTE);

  it('Marco 3 fora do Prism: o Prism responde 422 por conta própria aos casos de FORA_DO_PRISM', async () => {
    const enviar: Record<(typeof FORA_DO_PRISM)[number]['operacao'], () => Promise<RespostaHttp>> = {
      listarListaDesejos: () => via().get('/lista-desejos').query({ size: 51 }).set('Authorization', auth),
      adicionarItemListaDesejos: () =>
        via().post('/lista-desejos/itens').set('Authorization', auth).send({ produtoId: 'nao-e-uuid' }),
      criarAvaliacaoProduto: () =>
        via().post(`/produtos/${produtoId}/avaliacoes`).set('Authorization', auth).send({ nota: 6 }),
      editarAvaliacaoProduto: () =>
        via().patch(`/avaliacoes/${avaliacaoId}`).set('Authorization', auth).send({ nota: 4.5 }),
    };
    const observado: unknown[] = [];
    for (const { operacao, caso } of FORA_DO_PRISM) {
      const resposta = await enviar[operacao]();
      const corpo = resposta.body as { type?: unknown } | undefined;
      observado.push({
        operacao,
        caso,
        status: resposta.status,
        doPrism: typeof corpo?.type === 'string' && corpo.type.startsWith(ERRO_DO_PRISM),
      });
    }
    expect(observado).toEqual(FORA_DO_PRISM.map(({ operacao, caso }) => ({ operacao, caso, status: 422, doPrism: true })));
  }, PRAZO_TESTE);

  it('SSE: abertura com 200 e text/event-stream, e 401 com token inválido', async () => {
    const abertas = new Set<http.ClientRequest>();
    const abrir = (autorizacao: string) =>
      new Promise<RespostaHttp>((ok, falha) => {
        const req = http.get({
          host: '127.0.0.1',
          port: prism.porta,
          path: '/notificacoes/stream',
          headers: { Authorization: autorizacao, Accept: 'text/event-stream' },
          agent: false,
        });
        abertas.add(req);
        req.setTimeout(15_000, () => req.destroy(new Error('SSE pelo Prism sem resposta em 15 s')));
        req.on('error', falha);
        req.on('response', (res) => {
          let texto = '';
          res.setEncoding('utf8');
          res.on('data', (trecho: string) => {
            texto += trecho;
          });
          res.on('error', falha);
          res.on('end', () => {
            const json = /json/.test(String(res.headers['content-type'] ?? '')) && texto ? JSON.parse(texto) : texto;
            ok({ status: res.statusCode ?? 0, headers: res.headers, body: json });
          });
        });
      });

    // Encerra no servidor o stream que a API abriu (só depois dos cabeçalhos): o Prism lê o corpo inteiro.
    const servidor = amb.app.getHttpServer() as http.Server;
    const relogios = new Set<NodeJS.Timeout>();
    const encerrarStream = (req: http.IncomingMessage, res: http.ServerResponse) => {
      if (!req.url?.startsWith('/v1/notificacoes/stream')) return;
      const relogio = setInterval(() => {
        if (res.writableEnded || res.destroyed) clearInterval(relogio);
        else if (res.headersSent) {
          clearInterval(relogio);
          res.end();
        }
      }, 20);
      relogios.add(relogio);
    };
    servidor.on('request', encerrarStream);
    try {
      // 401 antes do 200: o stream encerrado à força deixa a conexão keep-alive do Prism com o upstream
      // inutilizável, e a requisição seguinte nela recebe 400 do parser HTTP do Node (não da API).
      conferir('assinarFluxoNotificacoes', await abrir(BEARER_INVALIDO), 401);
      const aberto = await abrir(auth);
      conferir('assinarFluxoNotificacoes', aberto, 200);
      expect(String(aberto.headers['content-type'])).toMatch(/^text\/event-stream/);
    } finally {
      servidor.off('request', encerrarStream);
      for (const relogio of relogios) clearInterval(relogio);
      for (const req of abertas) req.destroy();
    }
  }, PRAZO_TESTE);

  it('cobre as 14 operações do Marco 2', () => {
    expect(OPERACOES_MARCO_2.filter((operacao) => !cobertas.has(operacao))).toEqual([]);
  });

  it('cobre as 18 operações do Marco 3', () => {
    expect(OPERACOES_MARCO_3).toHaveLength(18);
    expect(OPERACOES_MARCO_3.filter((operacao) => !cobertas.has(operacao))).toEqual([]);
  });
});
