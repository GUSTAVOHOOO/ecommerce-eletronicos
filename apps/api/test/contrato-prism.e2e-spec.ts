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
 *
 * Marco 4, gate X8 (plano 9.6, TC-SEG-04, RNF-MAN-01/02): as 98 operações do contrato. O último teste
 * enumera os operationIds do openapi.yaml (`lerOperacoes`) e falha se algum não teve resposta conferida
 * pelo Prism, ou não teve um 2xx, sem estar em `FORA_DO_PRISM` com o motivo.
 * - Problem Details (RNF-COM-02, RNF-SEG-24): todo 4xx/5xx que passa por `conferir` é conferido por
 *   `falhasProblemDetails`. O mesmo bloco com a API em NODE_ENV=production fica em
 *   problem-details-producao.e2e-spec.ts: o ConfigModule congela o NODE_ENV no import do AppModule, e esta
 *   suíte roda em `test`.
 * - Paginação: size=51 dá 400 direto na API (pelo Prism é 422) e size=20 traz itens e total pelo Prism.
 * - Auditoria (RF-ADM-14, decisão 2 do plano-m4.md): toda mutação do Administrador (x-papeis só
 *   administrador e método de escrita, enumerada do contrato) tem uma chamada de sucesso com um
 *   X-Correlation-Id próprio (`mutacaoAdmin`), e cada uma muda estado de fato: mutação que não muda nada
 *   responde 2xx sem auditoria por desenho. No fim, por SQL, cada uma tem linha em `auditoria` com aquele
 *   correlation_id e o Administrador do teste como autor.
 * - ViaCEP e a lista de senhas vazadas respondem por um stub local (`iniciarStubsExternos`).
 * - Estado global (Configurações da Loja e a Região de Frete 8) é fotografado e restaurado por SQL no
 *   `finally` do teste e no afterAll, como a X5 faz com a Região 4; o teste não depende das Faixas que
 *   existirem no banco.
 */
import { afterAll, beforeAll, describe, expect, it } from '@jest/globals';
import { type ChildProcess, spawn, spawnSync } from 'node:child_process';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';
import http from 'node:http';
import net, { type AddressInfo } from 'node:net';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import request, { type Response, type Test } from 'supertest';
import { assinarWebhook } from '../src/common/webhook/hmac-webhook.js';
import {
  CEP_INDISPONIVEL,
  CEP_INEXISTENTE,
  falhasProblemDetails,
  gerarCpf,
  iniciarStubsExternos,
  lerOperacoes,
  SENHA_VAZADA,
  type StubsExternos,
} from './apoio-contrato.js';
import { jpegComExifGps } from './apoio-admin-catalogo.js';
import { AmbienteLogistica } from './apoio-logistica.js';
import { type ClienteTeste, SENHA } from './apoio-pagamentos.js';
import { removerUsuariosDeTeste } from './apoio-usuarios.js';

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
/** Região de Frete alterada pelo teste do painel (a 6 é a das compras desta suíte; a 4 é da X5). */
const DIGITO_FRETE = '8';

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

interface CasoForaDoPrism {
  operacao: string;
  caso: string;
  motivo: string;
  /** O Prism responde 422 por conta própria (conferido no teste "fora do Prism"). */
  recusadoPeloPrism: boolean;
  /** O caso que fica de fora é o sucesso: a operação não precisa de 2xx pelo Prism. */
  sucesso?: true;
}

/**
 * Casos que o contrato declara, mas que não passam pelo Prism. Os de `recusadoPeloPrism`: a entrada que
 * os provoca já fere o contrato, e o Prism responde 422 sem encaminhar (esses 400 ficam para os e2e
 * diretos da API; o teste "fora do Prism" confere que é o Prism quem responde por eles). Os demais o
 * Prism encaminha com o corpo estragado, e vão direto à API.
 */
const FORA_DO_PRISM: readonly CasoForaDoPrism[] = [
  {
    operacao: 'adminEnviarImagemProduto',
    caso: '201 com a imagem (JPEG)',
    motivo:
      'O Prism 5.16 lê o corpo multipart/form-data como texto UTF-8 (micri `text`) e reencaminha a string: os bytes binários da imagem viram U+FFFD e o Content-Length original deixa de bater. O envio de sucesso vai direto à API (com X-Correlation-Id e trilha conferida); 400, 401, 403 e 404 passam pelo Prism com um arquivo só de ASCII.',
    recusadoPeloPrism: false,
    sucesso: true,
  },
  {
    operacao: 'adminEnviarImagemProduto',
    caso: '413 acima de 5 MB',
    motivo: 'Mesmo motivo (corpo binário); o 413 é conferido direto na API pela admin-imagens-estoque.e2e-spec.ts e pela problem-details-producao.e2e-spec.ts.',
    recusadoPeloPrism: false,
  },
  {
    operacao: 'adminEnviarImagemProduto',
    caso: '404 com Produto inexistente',
    motivo: 'A API valida o conteúdo do arquivo antes de procurar o Produto: com o arquivo só de ASCII que passa pelo Prism a resposta é 400. O 404 precisa de uma imagem de verdade e vai direto à API, como o sucesso.',
    recusadoPeloPrism: false,
  },
  {
    operacao: 'consultarCep',
    caso: '400 com CEP fora de 8 dígitos',
    motivo: 'O parâmetro de caminho tem pattern ^[0-9]{8}$: o Prism responde 422.',
    recusadoPeloPrism: true,
  },
  {
    operacao: 'adminListarCupons',
    caso: '400 com size=51',
    motivo: 'SizeQuery tem maximum 50: o Prism responde 422. O 400 da API é conferido direto nela (teste de paginação).',
    recusadoPeloPrism: true,
  },
  {
    operacao: 'adminAtualizarConfiguracoes',
    caso: '400',
    motivo:
      'AtualizarConfiguracoesLojaEntrada traz os mesmos obrigatórios, mínimos e máximos do schema zod da API (frete-admin.controller.ts): a entrada que a API recusaria com 400 o Prism recusa antes com 422.',
    recusadoPeloPrism: true,
  },
  {
    operacao: 'listarListaDesejos',
    caso: '400 com size=51',
    motivo: 'SizeQuery tem maximum 50: o Prism valida a query e responde 422. O mesmo vale para os outros size/page das listas do M3.',
    recusadoPeloPrism: true,
  },
  {
    operacao: 'adicionarItemListaDesejos',
    caso: '400 com produtoId fora do formato UUID',
    motivo: 'AdicionarItemListaDesejosEntrada.produtoId é format: uuid: o Prism responde 422.',
    recusadoPeloPrism: true,
  },
  {
    operacao: 'criarAvaliacaoProduto',
    caso: '400 com nota fora de 1..5, não inteira ou comentário acima de 2.000',
    motivo: 'SalvarAvaliacaoEntrada já limita nota (integer 1..5) e comentário (maxLength 2000): o Prism responde 422, e nenhuma entrada válida no contrato vira 400 na API.',
    recusadoPeloPrism: true,
  },
  {
    operacao: 'editarAvaliacaoProduto',
    caso: '400 com nota não inteira',
    motivo: 'Mesmo esquema SalvarAvaliacaoEntrada: o Prism responde 422.',
    recusadoPeloPrism: true,
  },
];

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
  /** Status conferidos pelo Prism, por operação. */
  const cobertas = new Map<string, Set<number>>();
  const carrinhos = new Set<string>();
  /** Chamadas de sucesso das mutações do Administrador: a trilha é conferida por SQL no fim. */
  const trilhas: Array<{ operacao: string; correlationId: string; autorId: string }> = [];
  /** Usuários criados pelas rotas (cadastro, conta interna): limpos no afterAll com removerUsuariosDeTeste. */
  const usuariosPelasRotas: string[] = [];
  /** Produtos ativos criados por SQL além do principal: desativados no afterAll. */
  const produtosExtras: string[] = [];
  const sufixo = randomUUID();
  const slug = `contrato-prism-${sufixo}`;
  const ambienteOriginal = {
    VIACEP_BASE_URL: process.env.VIACEP_BASE_URL,
    VIACEP_TIMEOUT_MS: process.env.VIACEP_TIMEOUT_MS,
    SENHAS_VAZADAS_BASE_URL: process.env.SENHAS_VAZADAS_BASE_URL,
  };
  let stubs: StubsExternos | undefined;
  let cliente: ClienteTeste;
  let auth: string;
  let produtoId: string;
  let subcategoriaId: string;
  /** Segundo Produto ativo da mesma Subcategoria e um sob outra Categoria raiz (comparação: 200 e 422). */
  let produtoGemeo: string;
  let produtoOutraCategoria: string;
  let enderecoId: string;
  let faixaCriada: string | undefined;
  let tokenVisitante: string;
  let pedido: { id: string; totalCentavos: number };
  let pagamentoId: string;
  let operador: ClienteTeste;
  let administrador: ClienteTeste;
  let avaliacaoId: string;
  /** Pedido Pago com a Ocorrência aberta pelo Operador (o Administrador a resolve no Marco 4). */
  let pedidoComOcorrencia: string;
  /** Imagem que sobra no Produto do painel (GET /imagens/{arquivo}). */
  let arquivoImagem: string;

  const via = () => request(prism.url());

  /**
   * A asserção do gate: status esperado, sem `sl-violations` e resposta vinda da API (não gerada pelo
   * Prism). Em falha, o diff do Jest mostra a operação, o status, o conteúdo de sl-violations e, se o
   * Prism respondeu no lugar da API, o corpo dele (com a lista `validation`). Todo 4xx/5xx também tem de
   * ser um Problem Details completo (RNF-COM-02, RNF-SEG-24).
   */
  function conferir(operacao: string, resposta: RespostaHttp, esperado: number): void {
    const corpo = resposta.body as { type?: unknown } | null | undefined;
    const geradoPeloPrism = typeof corpo?.type === 'string' && corpo.type.startsWith(ERRO_DO_PRISM);
    expect({
      operacao,
      status: resposta.status,
      slViolations: resposta.headers['sl-violations'] ?? null,
      respostaDoPrism: geradoPeloPrism ? corpo : null,
      problemDetails: resposta.status >= 400 ? falhasProblemDetails(resposta) : [],
    }).toEqual({ operacao, status: esperado, slViolations: null, respostaDoPrism: null, problemDetails: [] });
    const status = cobertas.get(operacao) ?? new Set<number>();
    status.add(esperado);
    cobertas.set(operacao, status);
  }

  /**
   * Mutação do Administrador com X-Correlation-Id próprio (item 4 da X8). O eco do cabeçalho prova que ele
   * chegou à API (o Prism repassa os cabeçalhos da requisição). No sucesso, a chamada entra em `trilhas`.
   * `direto` vai à API sem o Prism (só o envio de imagem, ver FORA_DO_PRISM): sem `conferir`.
   */
  async function mutacaoAdmin(
    operacao: string,
    requisicao: Test,
    esperado: number,
    opcoes: { autor?: ClienteTeste; direto?: boolean } = {},
  ): Promise<Response> {
    const correlationId = randomUUID();
    const resposta = await requisicao.set('X-Correlation-Id', correlationId);
    if (opcoes.direto) expect({ operacao, status: resposta.status }).toEqual({ operacao, status: esperado });
    else conferir(operacao, resposta, esperado);
    expect(resposta.headers['x-correlation-id']).toBe(correlationId);
    if (esperado < 300) trilhas.push({ operacao, correlationId, autorId: (opcoes.autor ?? administrador).id });
    return resposta;
  }

  /** Requisição do painel pelo Prism (`/admin` + caminho), com o token do Administrador do teste por padrão. */
  const painel = (metodo: 'get' | 'post' | 'put' | 'patch' | 'delete', caminho: string, autorizacao?: string) =>
    via()[metodo](`/admin${caminho}`).set('Authorization', autorizacao ?? administrador.auth);

  /**
   * Estado global do teste de Frete (como a X5 faz com a Região 4): a Região DIGITO_FRETE com as Faixas e
   * `configuracoes_loja` são fotografadas por SQL (ids e carimbos inclusive) e voltam por SQL no `finally`
   * do teste e de novo no afterAll. Restaurar `atualizado_por_id` também solta o Administrador do teste.
   */
  type LinhaJson = Record<string, unknown>;
  let fotoFrete: { regiao: LinhaJson; faixas: LinhaJson[]; config: LinhaJson } | undefined;

  async function fotografarFrete(): Promise<void> {
    const [regiao] = (await amb.banco.query('SELECT to_jsonb(r) AS l FROM regioes_frete r WHERE digito_cep = $1', [
      DIGITO_FRETE,
    ])) as Array<{ l: LinhaJson }>;
    if (!regiao) throw new Error(`Região de Frete ${DIGITO_FRETE} ausente no banco`);
    const faixas = (await amb.banco.query(
      'SELECT to_jsonb(f) AS l FROM faixas_frete f WHERE regiao_frete_id = $1 ORDER BY peso_min_gramas',
      [regiao.l.id],
    )) as Array<{ l: LinhaJson }>;
    const [config] = (await amb.banco.query('SELECT to_jsonb(c) AS l FROM configuracoes_loja c LIMIT 1')) as Array<{
      l: LinhaJson;
    }>;
    fotoFrete = { regiao: regiao.l, faixas: faixas.map((f) => f.l), config: config!.l };
  }

  async function restaurarFrete(): Promise<void> {
    const foto = fotoFrete;
    if (!foto) return;
    await amb.banco.transaction(async (m) => {
      await m.query('DELETE FROM faixas_frete WHERE regiao_frete_id = $1', [foto.regiao.id]);
      await m.query('INSERT INTO faixas_frete SELECT * FROM jsonb_populate_recordset(NULL::faixas_frete, $1::jsonb)', [
        JSON.stringify(foto.faixas),
      ]);
      await m.query(
        `UPDATE regioes_frete r SET prazo_entrega_dias_uteis = o.prazo_entrega_dias_uteis, atualizado_em = o.atualizado_em
           FROM jsonb_populate_record(NULL::regioes_frete, $1::jsonb) o WHERE r.id = o.id`,
        [JSON.stringify(foto.regiao)],
      );
      await m.query(
        `UPDATE configuracoes_loja c SET frete_gratis_acima_de_centavos = o.frete_gratis_acima_de_centavos,
                max_unidades_por_produto = o.max_unidades_por_produto, max_pedidos_aguardando = o.max_pedidos_aguardando,
                parcela_minima_centavos = o.parcela_minima_centavos, atualizado_por_id = o.atualizado_por_id,
                atualizado_em = o.atualizado_em
           FROM jsonb_populate_record(NULL::configuracoes_loja, $1::jsonb) o WHERE c.id = o.id`,
        [JSON.stringify(foto.config)],
      );
    });
    fotoFrete = undefined;
  }

  /** Produto ativo por SQL, com a ENTRADA de Estoque (invariante RNF-CON-03). */
  async function produtoSql(categoriaId: string, rotulo: string, autorId: string): Promise<string> {
    const id = await amb.id(
      "INSERT INTO produtos (categoria_id, nome, slug, marca, descricao, preco_centavos, peso_gramas, estoque, estoque_minimo, ativo) VALUES ($1, $2, $3, 'Marca', 'Descricao', 29900, 100, 5, 0, true) RETURNING id",
      [categoriaId, `Produto Contrato ${rotulo}`, `${slug}-${rotulo}`],
    );
    await amb.banco.query(
      "INSERT INTO movimentacoes_estoque (produto_id, tipo, quantidade, estoque_resultante, motivo, autor_id) VALUES ($1, 'ENTRADA', 5, 5, 'Estoque inicial do teste de contrato', $2)",
      [id, autorId],
    );
    return id;
  }

  beforeAll(async () => {
    // Antes do iniciar: o ConfigModule lê estas URLs no import do AppModule.
    stubs = await iniciarStubsExternos();
    process.env.VIACEP_BASE_URL = stubs.viaCepUrl;
    process.env.VIACEP_TIMEOUT_MS = '1000';
    process.env.SENHAS_VAZADAS_BASE_URL = stubs.senhasUrl;
    await amb.iniciar();
    await prism.iniciar(`http://127.0.0.1:${amb.porta()}/v1`);

    const admin = await amb.criarUsuarioInterno('ADMINISTRADOR', 'contrato');
    const pai = await amb.id('INSERT INTO categorias (nivel, nome, slug) VALUES (1, $1, $2) RETURNING id', [
      `Teste Contrato ${sufixo}`,
      `contrato-${sufixo}`,
    ]);
    subcategoriaId = await amb.id(
      "INSERT INTO categorias (categoria_pai_id, nivel, nivel_pai, nome, slug) VALUES ($1, 2, 1, 'Sub', $2) RETURNING id",
      [pai, `contrato-sub-${sufixo}`],
    );
    // A comparação (CATEGORIAS_DIFERENTES) olha a Categoria raiz, não a Subcategoria: o Produto "de outra
    // Categoria" fica sob outra raiz.
    const outraRaiz = await amb.id('INSERT INTO categorias (nivel, nome, slug) VALUES (1, $1, $2) RETURNING id', [
      `Teste Contrato Outra ${sufixo}`,
      `contrato-outra-${sufixo}`,
    ]);
    const outraSub = await amb.id(
      "INSERT INTO categorias (categoria_pai_id, nivel, nivel_pai, nome, slug) VALUES ($1, 2, 1, 'Outra Sub', $2) RETURNING id",
      [outraRaiz, `contrato-outra-sub-${sufixo}`],
    );
    produtoId = await amb.id(
      "INSERT INTO produtos (categoria_id, nome, slug, marca, descricao, preco_centavos, peso_gramas, estoque, estoque_minimo, ativo) VALUES ($1, 'Produto Contrato', $2, 'Marca', 'Descricao', 29900, 100, 5, 0, true) RETURNING id",
      [subcategoriaId, slug],
    );
    await amb.banco.query(
      "INSERT INTO movimentacoes_estoque (produto_id, tipo, quantidade, estoque_resultante, motivo, autor_id) VALUES ($1, 'ENTRADA', 5, 5, 'Estoque inicial do teste de contrato', $2)",
      [produtoId, admin],
    );
    produtoGemeo = await produtoSql(subcategoriaId, 'gemeo', admin);
    produtoOutraCategoria = await produtoSql(outraSub, 'outra-categoria', admin);
    produtosExtras.push(produtoGemeo, produtoOutraCategoria);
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
    try {
      await prism.parar();
      if (amb.banco?.isInitialized) {
        await amb.banco.query('DELETE FROM carrinhos WHERE id = ANY($1::uuid[]) OR cliente_id = $2', [
          [...carrinhos],
          cliente?.id ?? null,
        ]);
        if (enderecoId) await amb.banco.query('DELETE FROM enderecos_entrega WHERE id = $1', [enderecoId]);
        if (faixaCriada) await amb.banco.query('DELETE FROM faixas_frete WHERE id = $1', [faixaCriada]);
        await restaurarFrete();
        if (produtosExtras.length > 0)
          await amb.banco.query('UPDATE produtos SET ativo = false WHERE id = ANY($1::uuid[])', [produtosExtras]);
        // O que referencia os Usuários sai antes: o helper apaga quem não é autor de auditoria e desativa
        // quem é (o Administrador do teste fica inativo, não sobra Administrador ativo).
        const limpar = [...usuariosPelasRotas, administrador?.id].filter((id): id is string => !!id);
        await amb.banco.query(
          'DELETE FROM tentativas_login WHERE email IN (SELECT email FROM usuarios WHERE id = ANY($1::uuid[]))',
          [limpar],
        );
        for (const tabela of ['tokens_renovacao', 'tokens_verificacao_email', 'tokens_recuperacao_senha', 'idempotency_keys']) {
          await amb.banco.query(`DELETE FROM ${tabela} WHERE usuario_id = ANY($1::uuid[])`, [limpar]);
        }
        await amb.banco.query('DELETE FROM notificacoes WHERE usuario_id = ANY($1::uuid[])', [usuariosPelasRotas]);
        await removerUsuariosDeTeste(amb.banco, limpar);
      }
    } finally {
      // Falha na limpeza não pode deixar a app nem os stubs abertos (o Jest ficaria pendurado).
      try {
        await amb.encerrar();
      } finally {
        await stubs?.encerrar();
        for (const [chave, valor] of Object.entries(ambienteOriginal)) {
          if (valor === undefined) delete process.env[chave];
          else process.env[chave] = valor;
        }
      }
    }
  }, 60_000);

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
    pedidoComOcorrencia = comOcorrencia;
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
    // Só a primeira muda estado (e audita); a repetição devolve o estado atual sem trilha (AU1).
    const peloAdmin = await mutacaoAdmin('adminCancelarPedido', cancelarAdmin(pago, MOTIVO), 200);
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
    expect(criada.body.produtoSlug).toBe(slug);
    conferir('criarAvaliacaoProduto', await avaliar(produtoId, { nota: 1, comentario: null }), 409);
    conferir('criarAvaliacaoProduto', await avaliar(produtoId, { nota: 5 }, BEARER_INVALIDO), 401);

    const minhas = (autorizacao: string) => via().get('/avaliacoes/minhas').set('Authorization', autorizacao);
    const lista = await minhas(auth);
    conferir('listarMinhasAvaliacoes', lista, 200);
    expect(lista.body.itens).toMatchObject([{ id: avaliacaoId, produtoSlug: slug }]);
    conferir('listarMinhasAvaliacoes', await minhas(BEARER_INVALIDO), 401);
    conferir('listarMinhasAvaliacoes', await minhas(operador.auth), 403);

    const editar = (id: string, autorizacao = auth) =>
      via().patch(`/avaliacoes/${id}`).set('Authorization', autorizacao).send({ nota: 4, comentario: 'Bom, mas esquenta' });
    const editada = await editar(avaliacaoId);
    conferir('editarAvaliacaoProduto', editada, 200);
    expect(editada.body.produtoSlug).toBe(slug);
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

  // ---------------------------------------------------------------- Marco 4 / gate X8 (98 operações)

  it('Marco 1 Autenticação: cadastro, renovação, logout, verificação de e-mail e recuperação de senha', async () => {
    const email = `contrato-cadastro-${sufixo}@example.com`;
    const cadastro = (corpo: Record<string, unknown>) =>
      via()
        .post('/auth/cadastro')
        .send({ nome: 'Cliente Cadastro Contrato', cpf: gerarCpf(), email, telefone: '85999990000', senha: SENHA, ...corpo });
    const cpfValido = gerarCpf();
    const cpfInvalido = `${cpfValido.slice(0, 10)}${(Number(cpfValido[10]) + 1) % 10}`;
    conferir('cadastrarCliente', await cadastro({ cpf: cpfInvalido }), 400);
    conferir('cadastrarCliente', await cadastro({ senha: SENHA_VAZADA }), 422);
    const cadastrado = await cadastro({ consentimentoMarketing: false });
    conferir('cadastrarCliente', cadastrado, 201);
    const usuarioId = await amb.id('SELECT id FROM usuarios WHERE email = $1', [email]);
    usuariosPelasRotas.push(usuarioId);
    conferir('cadastrarCliente', await cadastro({}), 422); // e-mail já cadastrado (CADASTRO_NAO_CONCLUIDO)

    // O cadastro acabou de emitir o token de verificação: o reenvio antes de 60 s é 429.
    const reenviar = (autorizacao: string) => via().post('/auth/verificacao-email/reenvio').set('Authorization', autorizacao);
    const authCadastrado = `Bearer ${cadastrado.body.accessToken}`;
    conferir('reenviarVerificacaoEmail', await reenviar(authCadastrado), 429);
    const semToken = await amb.criarCliente('contrato-reenvio');
    conferir('reenviarVerificacaoEmail', await reenviar(semToken.auth), 202);
    conferir('reenviarVerificacaoEmail', await reenviar(auth), 409); // verificado no teste do Pedido
    conferir('reenviarVerificacaoEmail', await reenviar(operador.auth), 403);
    conferir('reenviarVerificacaoEmail', await reenviar(BEARER_INVALIDO), 401);

    // Um token aberto por Usuário (uq_tokens_verificacao_aberto): o do cadastro é invalidado antes.
    const tokenVerificacao = randomBytes(32).toString('base64url');
    await amb.banco.query(
      'UPDATE tokens_verificacao_email SET invalidado_em = clock_timestamp() WHERE usuario_id = $1 AND usado_em IS NULL AND invalidado_em IS NULL',
      [usuarioId],
    );
    await amb.banco.query(
      "INSERT INTO tokens_verificacao_email (usuario_id, token_hash, criado_em, expira_em) VALUES ($1, $2, clock_timestamp(), clock_timestamp() + interval '1 day')",
      [usuarioId, createHash('sha256').update(tokenVerificacao).digest()],
    );
    const verificar = (token: string) => via().post('/auth/verificacao-email').send({ token });
    conferir('verificarEmail', await verificar(randomBytes(32).toString('base64url')), 410);
    conferir('verificarEmail', await verificar(tokenVerificacao), 200);

    const renovar = (refreshToken: string) => via().post('/auth/renovacao').send({ refreshToken });
    conferir('renovarSessao', await renovar(randomBytes(32).toString('base64url')), 401);
    const renovada = await renovar(cadastrado.body.refreshToken);
    conferir('renovarSessao', renovada, 200);
    const sair = (autorizacao: string) =>
      via().post('/auth/logout').set('Authorization', autorizacao).send({ refreshToken: renovada.body.refreshToken });
    conferir('encerrarSessao', await sair(BEARER_INVALIDO), 401);
    conferir('encerrarSessao', await sair(`Bearer ${renovada.body.accessToken}`), 204);

    conferir('solicitarRecuperacaoSenha', await via().post('/auth/recuperacao-senha').send({ email }), 202);
    const tokenRecuperacao = async () => {
      const token = randomBytes(32).toString('base64url');
      await amb.banco.query(
        "INSERT INTO tokens_recuperacao_senha (usuario_id, token_hash, criado_em, expira_em) VALUES ($1, $2, clock_timestamp(), clock_timestamp() + interval '30 minutes')",
        [usuarioId, createHash('sha256').update(token).digest()],
      );
      return token;
    };
    const redefinir = (token: string, novaSenha: string) =>
      via().post('/auth/recuperacao-senha/confirmacao').send({ token, novaSenha });
    conferir('redefinirSenhaPorToken', await redefinir(await tokenRecuperacao(), SENHA_VAZADA), 422);
    conferir('redefinirSenhaPorToken', await redefinir(randomBytes(32).toString('base64url'), 'Nova senha do contrato 9'), 410);
    conferir('redefinirSenhaPorToken', await redefinir(await tokenRecuperacao(), 'Nova senha do contrato 9'), 204);
  }, PRAZO_TESTE);

  it('Marco 1 Conta e LGPD: dados, senha, Endereços, exportação e exclusão de conta', async () => {
    conferir('obterMinhaConta', await via().get('/conta').set('Authorization', auth), 200);
    conferir('obterMinhaConta', await via().get('/conta').set('Authorization', BEARER_INVALIDO), 401);
    const atualizarConta = (autorizacao: string) =>
      via().patch('/conta').set('Authorization', autorizacao).send({ nome: `Cliente Contrato ${sufixo.slice(0, 8)}` });
    conferir('atualizarMinhaConta', await atualizarConta(auth), 200);
    conferir('atualizarMinhaConta', await atualizarConta(BEARER_INVALIDO), 401);

    // Senha num Cliente descartável: a troca revoga as outras sessões dele.
    const trocaSenha = await amb.criarCliente('contrato-senha');
    const trocar = (corpo: object) => via().put('/conta/senha').set('Authorization', trocaSenha.auth).send(corpo);
    const nova = 'Nova senha do contrato 9';
    conferir('alterarMinhaSenha', await trocar({ novaSenha: nova }), 400); // sem a senha atual
    conferir('alterarMinhaSenha', await trocar({ senhaAtual: 'Senha errada do contrato', novaSenha: nova }), 401);
    conferir('alterarMinhaSenha', await trocar({ senhaAtual: SENHA, novaSenha: SENHA_VAZADA }), 422);
    conferir('alterarMinhaSenha', await trocar({ senhaAtual: SENHA, novaSenha: nova }), 204);

    const enderecos = (autorizacao: string) => via().get('/conta/enderecos').set('Authorization', autorizacao);
    conferir('listarEnderecosEntrega', await enderecos(auth), 200);
    conferir('listarEnderecosEntrega', await enderecos(BEARER_INVALIDO), 401);
    conferir('listarEnderecosEntrega', await enderecos(operador.auth), 403);
    const atualizarEndereco = (id: string, autorizacao = auth) =>
      via().patch(`/conta/enderecos/${id}`).set('Authorization', autorizacao).send({ apelido: 'Casa nova' });
    conferir('atualizarEnderecoEntrega', await atualizarEndereco(enderecoId), 200);
    conferir('atualizarEnderecoEntrega', await atualizarEndereco(randomUUID()), 404);
    conferir('atualizarEnderecoEntrega', await atualizarEndereco(enderecoId, operador.auth), 403);
    const segundo = await via().post('/conta/enderecos').set('Authorization', auth).send({
      apelido: 'Trabalho',
      destinatario: 'Cliente Contrato',
      cep: CEP,
      logradouro: 'Rua Dois',
      numero: '45',
      bairro: 'Centro',
      cidade: 'Fortaleza',
      uf: 'CE',
    });
    conferir('criarEnderecoEntrega', segundo, 201);
    const excluirEndereco = (id: string, autorizacao = auth) =>
      via().delete(`/conta/enderecos/${id}`).set('Authorization', autorizacao);
    conferir('excluirEnderecoEntrega', await excluirEndereco(segundo.body.id, operador.auth), 403);
    conferir('excluirEnderecoEntrega', await excluirEndereco(segundo.body.id), 204);
    conferir('excluirEnderecoEntrega', await excluirEndereco(segundo.body.id), 404);

    const exportar = (senhaAtual: string, autorizacao = auth) =>
      via().post('/conta/exportacao').set('Authorization', autorizacao).send({ senhaAtual });
    conferir('exportarDadosPessoais', await exportar('Senha errada do contrato'), 401);
    conferir('exportarDadosPessoais', await exportar(SENHA, operador.auth), 403);
    conferir('exportarDadosPessoais', await exportar(SENHA), 200);

    // Exclusão: um Cliente com Pedido não finalizado (409) e outro sem Pedido (204).
    const comPedido = await amb.criarCliente('contrato-exclusao-409');
    await amb.criarPedidoNoStatus(comPedido.id, 'AGUARDANDO_PAGAMENTO');
    const semPedido = await amb.criarCliente('contrato-exclusao');
    const excluir = (autorizacao: string, senhaAtual = SENHA) =>
      via().post('/conta/exclusao').set('Authorization', autorizacao).send({ senhaAtual, confirmacao: true });
    conferir('excluirMinhaConta', await excluir(comPedido.auth), 409);
    conferir('excluirMinhaConta', await excluir(operador.auth), 403);
    conferir('excluirMinhaConta', await excluir(semPedido.auth, 'Senha errada do contrato'), 401);
    conferir('excluirMinhaConta', await excluir(semPedido.auth), 204);
  }, PRAZO_TESTE);

  it('Marco 1 Catálogo público: Categorias, busca, comparação, Avaliações, Frete e CEP', async () => {
    conferir('listarCategoriasPublicas', await via().get('/categorias'), 200);
    conferir('buscarProdutos', await via().get('/produtos').query({ busca: 'Produto Contrato', size: 5 }), 200);
    // A API recusa parâmetro de busca desconhecido (schema estrito); o Prism não valida query a mais.
    conferir('buscarProdutos', await via().get('/produtos').query({ parametroDesconhecido: 'x' }), 400);

    const comparar = (ids: string[]) => via().get('/produtos/comparacao').query({ ids: ids.join(',') });
    conferir('compararProdutos', await comparar([produtoId, produtoGemeo]), 200);
    conferir('compararProdutos', await comparar([randomUUID(), randomUUID()]), 400);
    conferir('compararProdutos', await comparar([produtoId, produtoOutraCategoria]), 422);

    const avaliacoes = (id: string) => via().get(`/produtos/${id}/avaliacoes`);
    conferir('listarAvaliacoesProduto', await avaliacoes(produtoId), 200);
    conferir('listarAvaliacoesProduto', await avaliacoes(randomUUID()), 404);

    const frete = (corpo: object) =>
      via()
        .post('/frete/calcular')
        .send({ cep: CEP, itens: [{ produtoId, quantidade: 1 }], ...corpo });
    conferir('calcularFrete', await frete({}), 200);
    conferir('calcularFrete', await frete({ itens: [{ produtoId: randomUUID(), quantidade: 1 }] }), 404);
    conferir('calcularFrete', await frete({ cupomCodigo: `INEXISTENTE-${sufixo.slice(0, 8)}` }), 422);

    conferir('consultarCep', await via().get(`/cep/${CEP}`), 200);
    conferir('consultarCep', await via().get(`/cep/${CEP_INEXISTENTE}`), 404);
    conferir('consultarCep', await via().get(`/cep/${CEP_INDISPONIVEL}`), 503);
  }, PRAZO_TESTE);

  it('Marco 4 painel: 401 e 403 em toda operação do Administrador sem corpo', async () => {
    const semCorpo = lerOperacoes().filter((o) => o.papeis.length === 1 && o.papeis[0] === 'administrador' && o.corpo.length === 0);
    const casos = [
      [BEARER_INVALIDO, 401],
      [operador.auth, 403],
    ] as const;
    for (const o of semCorpo) {
      const caminho = o.caminho.replace(/\{[^}]+\}/g, () => randomUUID());
      for (const [autorizacao, esperado] of casos) {
        conferir(o.operationId, await via()[o.metodo](caminho).set('Authorization', autorizacao), esperado);
      }
    }
  }, 300_000);

  it('Marco 4 painel: Categorias, Produtos, Imagens, Estoque e Promoções', async () => {
    conferir('adminListarCategorias', await painel('get', '/categorias'), 200);
    const criarCategoria = (nome: string, categoriaPaiId?: string) =>
      painel('post', '/categorias').send({ nome, ...(categoriaPaiId ? { categoriaPaiId } : {}), ordem: 9000 });
    const nomeRaiz = `Contrato M4 ${sufixo}`;
    const raiz = await mutacaoAdmin('adminCriarCategoria', criarCategoria(nomeRaiz), 201);
    const raizId = raiz.body.id as string;
    const sub = await mutacaoAdmin('adminCriarCategoria', criarCategoria('Sub M4', raizId), 201);
    const subId = sub.body.id as string;
    conferir('adminCriarCategoria', await criarCategoria('Sub M4', raizId), 409);
    conferir('adminCriarCategoria', await criarCategoria('Neta M4', subId), 422);
    conferir('adminCriarCategoria', await criarCategoria('Órfã M4', randomUUID()), 404);
    conferir('adminCriarCategoria', await criarCategoria('  '), 400);
    conferir('adminCriarCategoria', await criarCategoria(`Contrato 403 ${sufixo}`).set('Authorization', operador.auth), 403);

    const temporaria = await mutacaoAdmin('adminCriarCategoria', criarCategoria(`Contrato M4 temp ${sufixo}`), 201);
    const temporariaId = temporaria.body.id as string;
    const renomear = (id: string, nome: string) => painel('patch', `/categorias/${id}`).send({ nome });
    await mutacaoAdmin('adminAtualizarCategoria', renomear(raizId, `${nomeRaiz} renomeada`), 200);
    conferir('adminAtualizarCategoria', await renomear(temporariaId, `${nomeRaiz} renomeada`), 409);
    conferir('adminAtualizarCategoria', await renomear(randomUUID(), 'Qualquer'), 404);
    conferir('adminAtualizarCategoria', await renomear(temporariaId, '  '), 400);
    const excluirCategoria = (id: string) => painel('delete', `/categorias/${id}`);
    conferir('adminExcluirCategoria', await excluirCategoria(raizId), 409); // tem Subcategoria
    await mutacaoAdmin('adminExcluirCategoria', excluirCategoria(temporariaId), 204);
    conferir('adminExcluirCategoria', await excluirCategoria(temporariaId), 404);

    // Produto pelo painel: nasce desativado e com Estoque 0.
    const corpoProduto = (categoriaId: string, nome = `Produto Contrato M4 ${sufixo}`) => ({
      nome,
      marca: 'Marca M4',
      descricao: 'Produto do contrato do painel',
      precoCentavos: 10000,
      categoriaId,
      pesoGramas: 300,
    });
    const criarProduto = (corpo: object) => painel('post', '/produtos').send(corpo);
    conferir('adminCriarProduto', await criarProduto(corpoProduto(raizId)), 422); // Categoria raiz
    conferir('adminCriarProduto', await criarProduto(corpoProduto(randomUUID())), 404);
    conferir('adminCriarProduto', await criarProduto(corpoProduto(subId, '     ')), 400);
    const produto = await mutacaoAdmin('adminCriarProduto', criarProduto(corpoProduto(subId)), 201);
    const id = produto.body.id as string;
    conferir('adminListarProdutos', await painel('get', '/produtos').query({ busca: sufixo }), 200);
    conferir('adminDetalharProduto', await painel('get', `/produtos/${id}`), 200);
    conferir('adminDetalharProduto', await painel('get', `/produtos/${randomUUID()}`), 404);
    const atualizar = (alvo: string, corpo: object) => painel('patch', `/produtos/${alvo}`).send(corpo);
    await mutacaoAdmin('adminAtualizarProduto', atualizar(id, { precoCentavos: 12990 }), 200);
    conferir('adminAtualizarProduto', await atualizar(id, { categoriaId: raizId }), 422);
    conferir('adminAtualizarProduto', await atualizar(id, { nome: '     ' }), 400);
    conferir('adminAtualizarProduto', await atualizar(randomUUID(), { precoCentavos: 12990 }), 404);

    const ativar = (alvo: string) => painel('post', `/produtos/${alvo}/ativacao`);
    conferir('adminAtivarProduto', await ativar(id), 409); // sem imagem (PRODUTO_SEM_IMAGEM)

    // Envio de imagem: erros pelo Prism com um arquivo só de ASCII; sucesso e 404 direto na API (FORA_DO_PRISM).
    const textoComoImagem = (alvo: string, autorizacao?: string) =>
      painel('post', `/produtos/${alvo}/imagens`, autorizacao).attach('arquivo', Buffer.from('isto nao e uma imagem'), {
        filename: 'foto.png',
        contentType: 'image/png',
      });
    conferir('adminEnviarImagemProduto', await textoComoImagem(id), 400);
    conferir('adminEnviarImagemProduto', await textoComoImagem(id, operador.auth), 403);
    conferir('adminEnviarImagemProduto', await textoComoImagem(id, BEARER_INVALIDO), 401);
    const enviarDireto = async (cor: number) =>
      mutacaoAdmin(
        'adminEnviarImagemProduto',
        amb
          .http()
          .post(`/v1/admin/produtos/${id}/imagens`)
          .set('Authorization', administrador.auth)
          .attach('arquivo', await jpegComExifGps(cor), { filename: 'foto.jpg', contentType: 'image/jpeg' }),
        201,
        { direto: true },
      );
    const inexistente = await amb
      .http()
      .post(`/v1/admin/produtos/${randomUUID()}/imagens`)
      .set('Authorization', administrador.auth)
      .attach('arquivo', await jpegComExifGps(90), { filename: 'foto.jpg', contentType: 'image/jpeg' });
    expect({ status: inexistente.status, problemDetails: falhasProblemDetails(inexistente) }).toEqual({ status: 404, problemDetails: [] });
    const primeira = (await enviarDireto(60)).body as { id: string };
    const segunda = (await enviarDireto(180)).body as { id: string; arquivo: string };
    arquivoImagem = segunda.arquivo;

    const reordenar = (alvo: string, imagens: object[]) => painel('patch', `/produtos/${alvo}/imagens`).send({ imagens });
    const trocada = [
      { imagemId: segunda.id, ordem: 1, principal: true },
      { imagemId: primeira.id, ordem: 2, principal: false },
    ];
    await mutacaoAdmin('adminReordenarImagensProduto', reordenar(id, trocada), 200);
    const ordensRepetidas = trocada.map((imagem) => ({ ...imagem, ordem: 1 }));
    conferir('adminReordenarImagensProduto', await reordenar(id, ordensRepetidas), 400);
    conferir('adminReordenarImagensProduto', await reordenar(randomUUID(), trocada), 404);

    await mutacaoAdmin('adminAtivarProduto', ativar(id), 200);
    conferir('adminAtivarProduto', await ativar(randomUUID()), 404);
    const removerImagem = (imagemId: string) => painel('delete', `/produtos/${id}/imagens/${imagemId}`);
    await mutacaoAdmin('adminRemoverImagemProduto', removerImagem(primeira.id), 204);
    conferir('adminRemoverImagemProduto', await removerImagem(segunda.id), 409); // última de Produto ativo
    conferir('adminRemoverImagemProduto', await removerImagem(primeira.id), 404);
    const desativar = (alvo: string) => painel('post', `/produtos/${alvo}/desativacao`);
    await mutacaoAdmin('adminDesativarProduto', desativar(id), 200);
    conferir('adminDesativarProduto', await desativar(randomUUID()), 404);

    const movimentar = (alvo: string, corpo: object) => painel('post', `/produtos/${alvo}/movimentacoes-estoque`).send(corpo);
    const entrada = { tipo: 'ENTRADA', quantidade: 5, motivo: 'Compra do contrato' };
    await mutacaoAdmin('adminRegistrarMovimentacaoEstoque', movimentar(id, entrada), 201);
    conferir('adminRegistrarMovimentacaoEstoque', await movimentar(id, { tipo: 'AJUSTE', quantidade: -100, motivo: 'Perda' }), 409);
    conferir('adminRegistrarMovimentacaoEstoque', await movimentar(id, { ...entrada, motivo: '   ' }), 400);
    conferir('adminRegistrarMovimentacaoEstoque', await movimentar(randomUUID(), entrada), 404);
    conferir('adminListarMovimentacoesEstoque', await painel('get', `/produtos/${id}/movimentacoes-estoque`), 200);
    conferir('adminListarMovimentacoesEstoque', await painel('get', `/produtos/${randomUUID()}/movimentacoes-estoque`), 404);

    conferir('obterImagemProduto', await via().get(`/imagens/${arquivoImagem}`), 200);
    conferir('obterImagemProduto', await via().get(`/imagens/${randomUUID()}.webp`), 404);

    // Promoções do Produto do painel (preço 12990): uma vigente e uma futura, sem sobreposição.
    const agora = Date.now();
    const quando = (horas: number) => new Date(agora + horas * 3_600_000).toISOString();
    const promover = (alvo: string, preco: number, inicio: number, fim: number) =>
      painel('post', `/produtos/${alvo}/promocoes`).send({ precoPromocionalCentavos: preco, inicioEm: quando(inicio), fimEm: quando(fim) });
    const vigente = await mutacaoAdmin('adminCriarPromocao', promover(id, 9990, -1, 24), 201);
    const futura = await mutacaoAdmin('adminCriarPromocao', promover(id, 9990, 48, 72), 201);
    conferir('adminCriarPromocao', await promover(id, 9990, 60, 96), 409); // sobreposta à futura
    conferir('adminCriarPromocao', await promover(id, 20000, 100, 120), 422); // acima do preço
    conferir('adminCriarPromocao', await promover(randomUUID(), 9990, 100, 120), 404);
    conferir('adminListarPromocoesProduto', await painel('get', `/produtos/${id}/promocoes`), 200);
    conferir('adminListarPromocoesProduto', await painel('get', `/produtos/${randomUUID()}/promocoes`), 404);
    const encerrar = (promocaoId: string) => painel('post', `/promocoes/${promocaoId}/encerramento`);
    conferir('adminEncerrarPromocao', await encerrar(futura.body.id), 409); // ainda não vigente
    await mutacaoAdmin('adminEncerrarPromocao', encerrar(vigente.body.id), 200);
    conferir('adminEncerrarPromocao', await encerrar(randomUUID()), 404);
    const excluirPromocao = (promocaoId: string) => painel('delete', `/promocoes/${promocaoId}`);
    conferir('adminExcluirPromocaoFutura', await excluirPromocao(vigente.body.id), 409); // já iniciada
    await mutacaoAdmin('adminExcluirPromocaoFutura', excluirPromocao(futura.body.id), 204);
    conferir('adminExcluirPromocaoFutura', await excluirPromocao(futura.body.id), 404);
  }, 300_000);

  it('Marco 4 painel: Cupons e paginação (size=51 dá 400 na API; size=20 traz itens e total)', async () => {
    const agora = Date.now();
    const cupom = (codigo: string, extra: object = {}) => ({
      codigo,
      tipo: 'VALOR_FIXO',
      valorCentavos: 500,
      validoDe: new Date(agora - 3_600_000).toISOString(),
      validoAte: new Date(agora + 86_400_000).toISOString(),
      umUsoPorCliente: false,
      acumulaComPromocao: true,
      ...extra,
    });
    const codigo = `X8-${sufixo}`;
    const criar = (corpo: object) => painel('post', '/cupons').send(corpo);
    const criado = await mutacaoAdmin('adminCriarCupom', criar(cupom(codigo)), 201);
    const cupomId = criado.body.id as string;
    const outro = await mutacaoAdmin('adminCriarCupom', criar(cupom(`${codigo}-B`)), 201);
    const outroId = outro.body.id as string;
    conferir('adminCriarCupom', await criar(cupom(codigo)), 409);
    conferir('adminCriarCupom', await criar(cupom(`${codigo}-C`, { valorCentavos: null })), 400); // VALOR_FIXO sem valor

    // Paginação (item 3): só os dois Cupons deste teste casam com a busca.
    const pagina = await painel('get', '/cupons').query({ busca: codigo, size: 20 });
    conferir('adminListarCupons', pagina, 200);
    expect(pagina.body).toMatchObject({ size: 20, total: 2 });
    expect((pagina.body.itens as Array<{ id: string }>).map((c) => c.id).sort()).toEqual([cupomId, outroId].sort());
    const grande = await amb.http().get('/v1/admin/cupons').query({ size: 51 }).set('Authorization', administrador.auth);
    expect({ status: grande.status, problemDetails: falhasProblemDetails(grande) }).toEqual({ status: 400, problemDetails: [] });

    conferir('adminDetalharCupom', await painel('get', `/cupons/${cupomId}`), 200);
    conferir('adminDetalharCupom', await painel('get', `/cupons/${randomUUID()}`), 404);
    const atualizar = (alvo: string, corpo: object) => painel('patch', `/cupons/${alvo}`).send(corpo);
    conferir('adminAtualizarCupom', await atualizar(outroId, { codigo }), 409);
    conferir('adminAtualizarCupom', await atualizar(randomUUID(), { ativo: false }), 404);
    await mutacaoAdmin('adminAtualizarCupom', atualizar(cupomId, { ativo: false }), 200);
    await mutacaoAdmin('adminAtualizarCupom', atualizar(outroId, { ativo: false }), 200);
    conferir('adminListarUsosCupom', await painel('get', `/cupons/${cupomId}/usos`), 200);
    conferir('adminListarUsosCupom', await painel('get', `/cupons/${randomUUID()}/usos`), 404);
  }, PRAZO_TESTE);

  it('Marco 4 painel: Regiões de Frete e Configurações da Loja (alteradas e restauradas)', async () => {
    conferir('adminListarRegioesFrete', await painel('get', '/frete/regioes'), 200);
    const configuracoes = await painel('get', '/configuracoes');
    conferir('adminObterConfiguracoes', configuracoes, 200);
    const atual = configuracoes.body as {
      freteGratisAcimaDeCentavos: number;
      maxUnidadesPorProduto: number;
      maxPedidosAguardando: number;
      parcelaMinimaCentavos: number;
    };
    const config = {
      freteGratisAcimaDeCentavos: atual.freteGratisAcimaDeCentavos,
      maxUnidadesPorProduto: atual.maxUnidadesPorProduto,
      maxPedidosAguardando: atual.maxPedidosAguardando,
      parcelaMinimaCentavos: atual.parcelaMinimaCentavos,
    };

    await fotografarFrete();
    try {
      // Estado próprio, sem depender das Faixas do banco: duas Faixas contíguas do teste (a seguinte começa
      // no pesoMaxGramas da anterior, frete-admin.service.ts) e um prazo diferente do fotografado, para a
      // gravação mudar estado de fato (e auditar).
      const prazoOriginal = Number(fotoFrete!.regiao.prazo_entrega_dias_uteis);
      const regiaoDoTeste = {
        prazoEntregaDiasUteis: prazoOriginal === 11 ? 12 : 11,
        faixas: [
          { pesoMinGramas: 0, pesoMaxGramas: 1000, valorCentavos: 1890 },
          { pesoMinGramas: 1000, pesoMaxGramas: null, valorCentavos: 2990 },
        ],
      };
      const caminhoRegiao = `/frete/regioes/${DIGITO_FRETE}`;
      const regiao = (corpo: object, autorizacao?: string) => painel('put', caminhoRegiao, autorizacao).send(corpo);
      await mutacaoAdmin('adminAtualizarRegiaoFrete', regiao(regiaoDoTeste), 200);
      // A primeira Faixa tem de começar em 0 (FAIXAS_FRETE_INVALIDAS).
      const semZero = { ...regiaoDoTeste, faixas: [{ pesoMinGramas: 100, pesoMaxGramas: null, valorCentavos: 1000 }] };
      conferir('adminAtualizarRegiaoFrete', await regiao(semZero), 422);
      conferir('adminAtualizarRegiaoFrete', await regiao(regiaoDoTeste, operador.auth), 403);
      conferir('adminAtualizarRegiaoFrete', await regiao(regiaoDoTeste, BEARER_INVALIDO), 401);

      const maxPedidos = config.maxPedidosAguardando >= 50 ? 49 : config.maxPedidosAguardando + 1;
      const configurar = (corpo: object, autorizacao?: string) => painel('put', '/configuracoes', autorizacao).send(corpo);
      await mutacaoAdmin('adminAtualizarConfiguracoes', configurar({ ...config, maxPedidosAguardando: maxPedidos }), 200);
      conferir('adminAtualizarConfiguracoes', await configurar(config, operador.auth), 403);
      conferir('adminAtualizarConfiguracoes', await configurar(config, BEARER_INVALIDO), 401);
    } finally {
      await restaurarFrete();
    }
  }, PRAZO_TESTE);

  it('Marco 4 painel: contas internas, Pedidos, Ocorrências, Avaliações e Painel', async () => {
    conferir('adminListarContasInternas', await painel('get', '/contas-internas'), 200);
    const email = `contrato-interna-${sufixo}@example.com`;
    const conta = (corpo: object, autorizacao?: string) => painel('post', '/contas-internas', autorizacao).send(corpo);
    const novo = { nome: 'Operador Contrato', email, papel: 'OPERADOR_LOGISTICO' };
    const criada = await mutacaoAdmin('adminCriarContaInterna', conta(novo), 201);
    const contaId = criada.body.conta.id as string;
    usuariosPelasRotas.push(contaId);
    conferir('adminCriarContaInterna', await conta(novo), 409);
    conferir('adminCriarContaInterna', await conta({ ...novo, nome: '   ', email: `x-${email}` }), 400);
    conferir('adminCriarContaInterna', await conta({ ...novo, email: `y-${email}` }, operador.auth), 403);
    const redefinir = (alvo: string) => painel('post', `/contas-internas/${alvo}/redefinicao-senha`);
    await mutacaoAdmin('adminRedefinirSenhaContaInterna', redefinir(contaId), 200);
    const atualizarConta = (alvo: string, corpo: object) => painel('patch', `/contas-internas/${alvo}`).send(corpo);
    conferir('adminAtualizarContaInterna', await atualizarConta(administrador.id, { ativo: false }), 409); // a si mesmo
    conferir('adminAtualizarContaInterna', await atualizarConta(randomUUID(), { ativo: false }), 404);
    await mutacaoAdmin('adminAtualizarContaInterna', atualizarConta(contaId, { ativo: false }), 200);

    conferir('adminListarPedidos', await painel('get', '/pedidos'), 200);
    conferir('adminDetalharPedido', await painel('get', `/pedidos/${pedido.id}`), 200);
    conferir('adminDetalharPedido', await painel('get', `/pedidos/${randomUUID()}`), 404);

    const [ocorrencia] = (await amb.banco.query('SELECT id FROM ocorrencias WHERE pedido_id = $1', [pedidoComOcorrencia])) as Array<{
      id: string;
    }>;
    const ocorrenciaId = ocorrencia!.id;
    conferir('adminListarOcorrencias', await painel('get', '/ocorrencias'), 200);
    conferir('adminDetalharOcorrencia', await painel('get', `/ocorrencias/${ocorrenciaId}`), 200);
    conferir('adminDetalharOcorrencia', await painel('get', `/ocorrencias/${randomUUID()}`), 404);
    const resolver = (alvo: string, observacao: string) =>
      painel('post', `/ocorrencias/${alvo}/resolucao`).send({ resolucao: 'SEPARACAO_LIBERADA', observacao });
    conferir('adminResolverOcorrencia', await resolver(ocorrenciaId, '     '), 400);
    conferir('adminResolverOcorrencia', await resolver(randomUUID(), 'Conferido e liberado'), 404);
    await mutacaoAdmin('adminResolverOcorrencia', resolver(ocorrenciaId, 'Conferido e liberado'), 200);
    conferir('adminResolverOcorrencia', await resolver(ocorrenciaId, 'Conferido de novo'), 409);

    conferir('adminListarAvaliacoes', await painel('get', '/avaliacoes'), 200);
    const ocultar = (alvo: string, motivo: string) => painel('post', `/avaliacoes/${alvo}/ocultacao`).send({ motivo });
    conferir('adminOcultarAvaliacao', await ocultar(avaliacaoId, '     '), 400);
    conferir('adminOcultarAvaliacao', await ocultar(randomUUID(), 'Conteúdo ofensivo'), 404);
    await mutacaoAdmin('adminOcultarAvaliacao', ocultar(avaliacaoId, 'Conteúdo ofensivo'), 200);
    const exibir = (alvo: string) => painel('post', `/avaliacoes/${alvo}/exibicao`);
    conferir('adminExibirAvaliacao', await exibir(randomUUID()), 404);
    await mutacaoAdmin('adminExibirAvaliacao', exibir(avaliacaoId), 200);

    conferir('adminObterPainel', await painel('get', '/painel'), 200);
  }, PRAZO_TESTE);

  it('Fora do Prism: o Prism responde 422 por conta própria aos casos recusados de FORA_DO_PRISM', async () => {
    const configuracaoInvalida = {
      freteGratisAcimaDeCentavos: 1,
      maxUnidadesPorProduto: 101,
      maxPedidosAguardando: 1,
      parcelaMinimaCentavos: 1,
    };
    const enviar: Record<string, () => Promise<RespostaHttp>> = {
      'consultarCep|400 com CEP fora de 8 dígitos': () => via().get('/cep/6000000'),
      'adminListarCupons|400 com size=51': () => painel('get', '/cupons').query({ size: 51 }),
      'adminAtualizarConfiguracoes|400': () => painel('put', '/configuracoes').send(configuracaoInvalida),
      'listarListaDesejos|400 com size=51': () => via().get('/lista-desejos').query({ size: 51 }).set('Authorization', auth),
      'adicionarItemListaDesejos|400 com produtoId fora do formato UUID': () =>
        via().post('/lista-desejos/itens').set('Authorization', auth).send({ produtoId: 'nao-e-uuid' }),
      'criarAvaliacaoProduto|400 com nota fora de 1..5, não inteira ou comentário acima de 2.000': () =>
        via().post(`/produtos/${produtoId}/avaliacoes`).set('Authorization', auth).send({ nota: 6 }),
      'editarAvaliacaoProduto|400 com nota não inteira': () =>
        via().patch(`/avaliacoes/${avaliacaoId}`).set('Authorization', auth).send({ nota: 4.5 }),
    };
    const recusados = FORA_DO_PRISM.filter((f) => f.recusadoPeloPrism);
    const observado: unknown[] = [];
    for (const { operacao, caso } of recusados) {
      const envio = enviar[`${operacao}|${caso}`];
      if (!envio) {
        observado.push({ operacao, caso, status: 'sem envio no teste', doPrism: false });
        continue;
      }
      const resposta = await envio();
      const corpo = resposta.body as { type?: unknown } | undefined;
      observado.push({
        operacao,
        caso,
        status: resposta.status,
        doPrism: typeof corpo?.type === 'string' && corpo.type.startsWith(ERRO_DO_PRISM),
      });
    }
    expect(observado).toEqual(recusados.map(({ operacao, caso }) => ({ operacao, caso, status: 422, doPrism: true })));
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

  it('cobre as 98 operações do contrato: cada uma conferida pelo Prism com um 2xx, ou em FORA_DO_PRISM', () => {
    const operacoes = lerOperacoes();
    expect(operacoes).toHaveLength(98);
    const ids = new Set(operacoes.map((o) => o.operationId));
    // Nenhum caso fora do Prism aponta para operação que não existe, e todo um tem motivo.
    expect(FORA_DO_PRISM.filter((f) => !ids.has(f.operacao) || f.motivo.trim() === '')).toEqual([]);
    const sucessoForaDoPrism = new Set(FORA_DO_PRISM.filter((f) => f.sucesso).map((f) => f.operacao));
    const semCobertura = operacoes.filter((o) => !cobertas.has(o.operationId)).map((o) => o.operationId);
    const semSucesso = operacoes
      .filter((o) => !sucessoForaDoPrism.has(o.operationId))
      .filter((o) => ![...(cobertas.get(o.operationId) ?? [])].some((status) => status >= 200 && status < 300))
      .map((o) => o.operationId);
    expect({ semCobertura, semSucesso }).toEqual({ semCobertura: [], semSucesso: [] });
  });

  it('auditoria: toda mutação do Administrador teve uma chamada de sucesso com trilha (correlation_id e autor)', async () => {
    const operacoes = lerOperacoes();
    const mutacoes = operacoes.filter((o) => o.metodo !== 'get' && o.papeis.length === 1 && o.papeis[0] === 'administrador');
    // O escopo é o mesmo do AuditoriaObrigatoriaInterceptor: toda escrita sob /admin/.
    const sobAdmin = operacoes.filter((o) => o.metodo !== 'get' && o.caminho.startsWith('/admin/'));
    expect(mutacoes.map((o) => o.operationId).sort()).toEqual(sobAdmin.map((o) => o.operationId).sort());
    expect(mutacoes).toHaveLength(25);

    const linhas = (await amb.banco.query(
      'SELECT DISTINCT correlation_id, autor_id FROM auditoria WHERE correlation_id = ANY($1::text[])',
      [trilhas.map((t) => t.correlationId)],
    )) as Array<{ correlation_id: string; autor_id: string | null }>;
    const comTrilha = new Set(
      trilhas
        .filter((t) => linhas.some((l) => l.correlation_id === t.correlationId && l.autor_id === t.autorId))
        .map((t) => t.operacao),
    );
    const semChamada = mutacoes.filter((o) => !trilhas.some((t) => t.operacao === o.operationId)).map((o) => o.operationId);
    const semTrilha = mutacoes
      .filter((o) => trilhas.some((t) => t.operacao === o.operationId) && !comTrilha.has(o.operationId))
      .map((o) => o.operationId);
    expect({ semChamada, semTrilha }).toEqual({ semChamada: [], semTrilha: [] });
  });
});
