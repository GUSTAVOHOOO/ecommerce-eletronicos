/**
 * Aceite do Marco 4 (X7): mass assignment. TC-SEG-02 (docs/requisitos/casos-de-teste.md); RNF-SEG-03,
 * RNF-SEG-04, RN-CON-01, RN-PRC-13.
 *
 * Duas partes:
 * - os 4 passos do caso, cada um com o campo protegido no corpo e a conferência por SQL de que nada mudou;
 * - varredura do contrato: toda operação de escrita (post, put, patch, delete) do openapi.yaml, lida por
 *   `lerOperacoes` (apoio-contrato.ts), ou recebe o corpo mínimo válido de `montarCorpos` mais
 *   `campoExtraNaoDeclarado` e tem de responder 400 VALIDACAO_ENTRADA com um único erro, o da chave
 *   desconhecida (prova de que o resto do corpo era válido), ou está em `foraDoMassAssignment` com o motivo.
 *   Operação nova no contrato sem entrada em nenhum dos dois falha o teste.
 *
 * Os `{parâmetros}` de caminho viram UUIDs aleatórios (o `{digitoCep}` vira 4): o corpo é validado no
 * controller, antes de qualquer consulta, então um id inexistente não muda a resposta. Onde a validação
 * passasse por defeito, o corpo é inofensivo: Configurações e Região de Frete reenviam os valores atuais do
 * banco, e o Endereço e o Produto são os do próprio teste.
 */
import { afterAll, beforeAll, describe, expect, it } from '@jest/globals';
import { randomInt, randomUUID } from 'node:crypto';
import type { Response } from 'supertest';
import { AmbienteAdminCatalogo } from './apoio-admin-catalogo.js';
import { lerOperacoes, type OperacaoContrato } from './apoio-contrato.js';
import { SENHA, type ClienteTeste } from './apoio-pagamentos.js';
import type { ClienteCompra } from './apoio-pedidos.js';
import { removerUsuariosDeTeste } from './apoio-usuarios.js';

const executar = process.env.AUTH_E2E_DATABASE === '1' ? describe : describe.skip;

const CAMPO_EXTRA = 'campoExtraNaoDeclarado';

type Quem = 'visitante' | 'cliente' | 'administrador' | 'operador_logistico';

interface Chamada {
  quem: Quem;
  corpo: Record<string, unknown>;
  /** Valores dos `{parâmetros}` do caminho; os ausentes viram UUID aleatório. */
  parametros?: Record<string, string>;
  /** Operações com Idempotency-Key obrigatória (criarPedido, criarPagamento). */
  idempotente?: boolean;
  /** Webhook: corpo assinado com o HMAC do ambiente (ADR-0008), sem token. */
  webhook?: boolean;
}

const SEM_CORPO = 'sem corpo';

/** Escritas do contrato fora da varredura do campo extra, com o motivo. */
const foraDoMassAssignment: Record<string, string> = {
  adminEnviarImagemProduto:
    'multipart/form-data: o arquivo não é JSON; o único campo de texto (principal) passa por esquema estrito no controller',
  reenviarVerificacaoEmail: SEM_CORPO,
  excluirEnderecoEntrega: SEM_CORPO,
  removerItemCarrinho: SEM_CORPO,
  unirCarrinhos: `${SEM_CORPO} (o Carrinho de Visitante vem no cabeçalho X-Carrinho-Id)`,
  removerItemListaDesejos: SEM_CORPO,
  cancelarMeuPedido: SEM_CORPO,
  marcarNotificacaoLida: SEM_CORPO,
  marcarTodasNotificacoesLidas: SEM_CORPO,
  operacaoIniciarSeparacao: SEM_CORPO,
  operacaoConfirmarEntrega: SEM_CORPO,
  adminExcluirCategoria: SEM_CORPO,
  adminAtivarProduto: SEM_CORPO,
  adminDesativarProduto: SEM_CORPO,
  adminRemoverImagemProduto: SEM_CORPO,
  adminEncerrarPromocao: SEM_CORPO,
  adminExcluirPromocaoFutura: SEM_CORPO,
  adminRedefinirSenhaContaInterna: SEM_CORPO,
  adminExibirAvaliacao: SEM_CORPO,
};

/** CPF com dígitos verificadores válidos (RN-CON-02), diferente a cada chamada. */
function gerarCpf(): string {
  const base = Array.from({ length: 9 }, () => randomInt(0, 10));
  if (base.every((d) => d === base[0])) base[8] = (base[0]! + 1) % 10;
  const digito = (numeros: number[]) => {
    const soma = numeros.reduce((total, d, i) => total + d * (numeros.length + 1 - i), 0);
    const resto = (soma * 10) % 11;
    return resto === 10 ? 0 : resto;
  };
  const primeiro = digito(base);
  return [...base, primeiro, digito([...base, primeiro])].join('');
}

/** Resumo de um 400 de mass assignment: Problem Details, código e um único erro que cita as chaves dadas. */
function erroDeCampoExtra(resposta: Response, campos: string[]) {
  const erros = (resposta.body?.erros ?? []) as Array<{ campo: string; mensagem: string }>;
  return {
    status: resposta.status,
    tipo: String(resposta.headers['content-type'] ?? '').split(';')[0],
    codigo: resposta.body?.codigo as unknown,
    erros: erros.length,
    citaOsCampos: erros.length === 1 && campos.every((campo) => erros[0]!.mensagem.includes(campo)),
  };
}

const ESPERADO_CAMPO_EXTRA = {
  status: 400,
  tipo: 'application/problem+json',
  codigo: 'VALIDACAO_ENTRADA',
  erros: 1,
  citaOsCampos: true,
};

executar('Mass assignment: campos fora do esquema são recusados (PostgreSQL)', () => {
  const amb = new AmbienteAdminCatalogo();
  const escritas = lerOperacoes().filter((o) => o.metodo !== 'get');
  const comCorpoJson = escritas.filter((o) => o.corpo.includes('application/json')).map((o) => o.operationId);
  let cliente: ClienteCompra;
  let outroCliente: ClienteCompra;
  let operador: ClienteTeste;
  let produtoId: string;
  let produtoAdminId: string;
  let corpos: Record<string, Chamada>;

  beforeAll(async () => {
    await amb.iniciar();
    cliente = await amb.clienteCompra(`x7-ma-${amb.sufixo}`);
    outroCliente = await amb.clienteCompra(`x7-ma-outro-${amb.sufixo}`);
    operador = await amb.criarUsuarioInternoAutenticado('OPERADOR_LOGISTICO', `x7-ma-${amb.sufixo}`);
    produtoId = await amb.criarProduto(`x7-ma-${amb.sufixo}`, { estoque: 20 });
    const subcategoria = await amb.subcategoriaDoTeste('X7 mass assignment');
    produtoAdminId = (await amb.criarProdutoAdmin(subcategoria, 'x7-ma')).id;
    corpos = await montarCorpos();
  }, 90_000);

  afterAll(async () => {
    try {
      if (amb.banco?.isInitialized && operador) {
        // O Operador não escreve nada (toda chamada dele é recusada): sem sessões e tentativas, é apagado.
        await amb.banco.query('DELETE FROM tokens_renovacao WHERE usuario_id = $1', [operador.id]);
        await amb.banco.query('DELETE FROM tentativas_login WHERE email = $1', [operador.email]);
        await removerUsuariosDeTeste(amb.banco, [operador.id]);
      }
    } finally {
      await amb.encerrar();
    }
  }, 60_000);

  /** Corpo mínimo válido de cada escrita JSON do contrato (os esquemas estritos dos controllers). */
  async function montarCorpos(): Promise<Record<string, Chamada>> {
    const daqui = (horas: number) => new Date(Date.now() + horas * 3_600_000).toISOString();
    const [config] = (await amb.banco.query(
      `SELECT frete_gratis_acima_de_centavos AS "freteGratisAcimaDeCentavos", max_unidades_por_produto AS "maxUnidadesPorProduto",
              max_pedidos_aguardando AS "maxPedidosAguardando", parcela_minima_centavos AS "parcelaMinimaCentavos"
         FROM configuracoes_loja LIMIT 1`,
    )) as Array<Record<string, string | number>>;
    const [regiao] = (await amb.banco.query(
      "SELECT id, prazo_entrega_dias_uteis AS prazo FROM regioes_frete WHERE digito_cep = '4'",
    )) as Array<{ id: string; prazo: number }>;
    const faixas = (
      (await amb.banco.query(
        'SELECT peso_min_gramas, peso_max_gramas, valor_centavos FROM faixas_frete WHERE regiao_frete_id = $1 ORDER BY peso_min_gramas',
        [regiao!.id],
      )) as Array<{ peso_min_gramas: number; peso_max_gramas: number | null; valor_centavos: string | number }>
    ).map((f) => ({ pesoMinGramas: f.peso_min_gramas, pesoMaxGramas: f.peso_max_gramas, valorCentavos: Number(f.valor_centavos) }));
    const token = 'a'.repeat(32);
    return {
      cadastrarCliente: {
        quem: 'visitante',
        corpo: {
          nome: 'Cliente Mass Assignment',
          cpf: gerarCpf(),
          email: `x7-ma-cad-${randomUUID()}@example.com`,
          telefone: '11999999999',
          senha: SENHA,
        },
      },
      autenticarUsuario: { quem: 'visitante', corpo: { email: cliente.email, senha: SENHA } },
      renovarSessao: { quem: 'visitante', corpo: { refreshToken: token } },
      encerrarSessao: { quem: 'cliente', corpo: { refreshToken: token } },
      verificarEmail: { quem: 'visitante', corpo: { token } },
      solicitarRecuperacaoSenha: { quem: 'visitante', corpo: { email: cliente.email } },
      redefinirSenhaPorToken: { quem: 'visitante', corpo: { token, novaSenha: 'Outra senha segura 1' } },
      atualizarMinhaConta: { quem: 'cliente', corpo: { nome: 'Nome Alterado' } },
      alterarMinhaSenha: { quem: 'cliente', corpo: { senhaAtual: SENHA, novaSenha: 'Outra senha segura 1' } },
      criarEnderecoEntrega: {
        quem: 'cliente',
        corpo: {
          apelido: 'Trabalho',
          destinatario: 'Cliente Teste',
          cep: '60000000',
          logradouro: 'Rua Teste',
          numero: '1',
          bairro: 'Centro',
          cidade: 'Fortaleza',
          uf: 'CE',
        },
      },
      atualizarEnderecoEntrega: { quem: 'cliente', corpo: { apelido: 'Alterado' }, parametros: { enderecoId: cliente.enderecoId } },
      exportarDadosPessoais: { quem: 'cliente', corpo: { senhaAtual: SENHA } },
      excluirMinhaConta: { quem: 'cliente', corpo: { senhaAtual: SENHA, confirmacao: true } },
      criarAvaliacaoProduto: { quem: 'cliente', corpo: { nota: 5 }, parametros: { produtoId } },
      calcularFrete: { quem: 'visitante', corpo: { cep: '60000000', itens: [{ produtoId, quantidade: 1 }] } },
      adicionarItemCarrinho: { quem: 'cliente', corpo: { produtoId, quantidade: 1 } },
      atualizarItemCarrinho: { quem: 'cliente', corpo: { quantidade: 1 }, parametros: { produtoId } },
      adicionarItemListaDesejos: { quem: 'cliente', corpo: { produtoId } },
      revisarPedido: { quem: 'cliente', corpo: { enderecoEntregaId: cliente.enderecoId, formaPagamento: 'PIX' } },
      criarPedido: {
        quem: 'cliente',
        corpo: { enderecoEntregaId: cliente.enderecoId, formaPagamento: 'PIX', revisaoHash: 'a'.repeat(64) },
        idempotente: true,
      },
      criarPagamento: { quem: 'cliente', corpo: { forma: 'PIX' }, idempotente: true },
      editarAvaliacaoProduto: { quem: 'cliente', corpo: { nota: 4 } },
      operacaoRegistrarOcorrencia: { quem: 'operador_logistico', corpo: { tipo: 'AVARIA', descricao: 'Caixa amassada' } },
      operacaoExpedirPedido: {
        quem: 'operador_logistico',
        corpo: { transportadora: 'CORREIOS', codigoRastreio: 'BR123456789BR' },
      },
      receberWebhookPagamento: {
        quem: 'visitante',
        corpo: amb.evento('PAGAMENTO_APROVADO', `ref-x7-ma-${randomUUID()}`, 1000),
        webhook: true,
      },
      adminCriarCategoria: { quem: 'administrador', corpo: { nome: `X7 MA ${amb.sufixo}` } },
      adminAtualizarCategoria: { quem: 'administrador', corpo: { nome: `X7 MA ${amb.sufixo}` } },
      adminCriarProduto: {
        quem: 'administrador',
        corpo: {
          nome: 'Produto MA',
          marca: 'Marca',
          descricao: 'Descrição',
          precoCentavos: 1000,
          categoriaId: randomUUID(),
          pesoGramas: 100,
        },
      },
      adminAtualizarProduto: { quem: 'administrador', corpo: { nome: 'Produto MA' }, parametros: { produtoId: produtoAdminId } },
      adminReordenarImagensProduto: {
        quem: 'administrador',
        corpo: { imagens: [{ imagemId: randomUUID(), ordem: 1, principal: true }] },
      },
      adminRegistrarMovimentacaoEstoque: {
        quem: 'administrador',
        corpo: { tipo: 'ENTRADA', quantidade: 1, motivo: 'Entrada de teste' },
        parametros: { produtoId: produtoAdminId },
      },
      adminCriarPromocao: {
        quem: 'administrador',
        corpo: { precoPromocionalCentavos: 100, inicioEm: daqui(24), fimEm: daqui(48) },
        parametros: { produtoId: produtoAdminId },
      },
      adminCriarCupom: {
        quem: 'administrador',
        corpo: {
          codigo: `X7MA-${amb.sufixo}`,
          tipo: 'VALOR_FIXO',
          valorCentavos: 100,
          validoDe: daqui(1),
          validoAte: daqui(48),
          umUsoPorCliente: false,
          acumulaComPromocao: true,
        },
      },
      adminAtualizarCupom: { quem: 'administrador', corpo: { ativo: false } },
      adminAtualizarRegiaoFrete: {
        quem: 'administrador',
        corpo: {
          prazoEntregaDiasUteis: regiao!.prazo,
          faixas: faixas.length > 0 ? faixas : [{ pesoMinGramas: 0, pesoMaxGramas: null, valorCentavos: 1590 }],
        },
        parametros: { digitoCep: '4' },
      },
      adminAtualizarConfiguracoes: {
        quem: 'administrador',
        corpo: Object.fromEntries(Object.entries(config!).map(([campo, valor]) => [campo, Number(valor)])),
      },
      adminCriarContaInterna: {
        quem: 'administrador',
        corpo: { nome: 'Operador MA', email: `x7-ma-int-${randomUUID()}@example.com`, papel: 'OPERADOR_LOGISTICO' },
      },
      adminAtualizarContaInterna: { quem: 'administrador', corpo: { papel: 'OPERADOR_LOGISTICO' } },
      adminCancelarPedido: { quem: 'administrador', corpo: { motivo: 'Motivo do teste' } },
      adminResolverOcorrencia: {
        quem: 'administrador',
        corpo: { resolucao: 'SEPARACAO_LIBERADA', observacao: 'Observação do teste' },
      },
      adminOcultarAvaliacao: { quem: 'administrador', corpo: { motivo: 'Motivo do teste' } },
    };
  }

  function auth(quem: Quem): string | undefined {
    if (quem === 'cliente') return cliente.auth;
    if (quem === 'administrador') return amb.administrador.auth;
    if (quem === 'operador_logistico') return operador.auth;
    return undefined;
  }

  function enviar(operacao: OperacaoContrato, chamada: Chamada, corpo: Record<string, unknown>) {
    if (chamada.webhook) return amb.enviarWebhook(corpo);
    const url = `/v1${operacao.caminho.replace(/\{([^}]+)\}/g, (_, nome: string) => chamada.parametros?.[nome] ?? randomUUID())}`;
    const requisicao = amb.http()[operacao.metodo](url);
    const token = auth(chamada.quem);
    if (token) requisicao.set('Authorization', token);
    if (chamada.idempotente) requisicao.set('Idempotency-Key', randomUUID());
    return requisicao.send(corpo);
  }

  it('toda escrita do contrato está na varredura ou em foraDoMassAssignment; fora ficam só as sem corpo JSON', () => {
    const ids = escritas.map((o) => o.operationId);
    const cobertas = ids.filter((id) => id in corpos);
    const fora = ids.filter((id) => id in foraDoMassAssignment);
    expect(ids.filter((id) => !cobertas.includes(id) && !fora.includes(id))).toEqual([]);
    expect(cobertas.filter((id) => fora.includes(id))).toEqual([]);
    // Nada sobrando: cada entrada das duas tabelas é uma escrita do contrato.
    expect([...Object.keys(corpos), ...Object.keys(foraDoMassAssignment)].filter((id) => !ids.includes(id))).toEqual([]);
    // Cobertas são exatamente as escritas com corpo JSON; as de fora não têm corpo ou são multipart.
    expect([...cobertas].sort()).toEqual([...comCorpoJson].sort());
    expect(
      escritas
        .filter((o) => fora.includes(o.operationId))
        .map((o) => ({ operacao: o.operationId, corpo: o.corpo, semCorpo: foraDoMassAssignment[o.operationId]!.startsWith(SEM_CORPO) })),
    ).toEqual(
      escritas
        .filter((o) => fora.includes(o.operationId))
        .map((o) => {
          const semCorpo = foraDoMassAssignment[o.operationId]!.startsWith(SEM_CORPO);
          return { operacao: o.operationId, corpo: semCorpo ? [] : ['multipart/form-data'], semCorpo };
        }),
    );
  });

  it('cada escrita JSON do contrato recusa o corpo mínimo válido mais um campo não declarado com 400 VALIDACAO_ENTRADA', async () => {
    const observado: unknown[] = [];
    const esperado: unknown[] = [];
    for (const operacao of escritas.filter((o) => o.operationId in corpos)) {
      const chamada = corpos[operacao.operationId]!;
      const resposta = await enviar(operacao, chamada, { ...chamada.corpo, [CAMPO_EXTRA]: 'valor' });
      observado.push({ operacao: operacao.operationId, ...erroDeCampoExtra(resposta, [CAMPO_EXTRA]) });
      esperado.push({ operacao: operacao.operationId, ...ESPERADO_CAMPO_EXTRA });
    }
    expect(observado).toEqual(esperado);
    expect(observado.length).toBe(comCorpoJson.length);
  }, 120_000);

  it('passo 1: papel ADMINISTRADOR no cadastro é recusado e ninguém é cadastrado', async () => {
    const corpo = { ...corpos.cadastrarCliente!.corpo, email: `x7-ma-papel-${randomUUID()}@example.com`, papel: 'ADMINISTRADOR' };
    const resposta = await amb.http().post('/v1/auth/cadastro').send(corpo);
    expect(erroDeCampoExtra(resposta, ['papel'])).toEqual(ESPERADO_CAMPO_EXTRA);
    expect(await amb.contar('SELECT count(*) AS n FROM usuarios WHERE email = $1', [corpo.email])).toBe(0);
  });

  it('passo 2: precoCentavos e descontoCentavos são recusados na adição ao Carrinho e na criação do Pedido', async () => {
    const extras = { precoCentavos: 1, descontoCentavos: 99999 };
    const pedidosAntes = await amb.pedidosDoCliente(cliente.id);

    const carrinho = await amb
      .http()
      .post('/v1/carrinho/itens')
      .set('Authorization', cliente.auth)
      .send({ produtoId, quantidade: 1, ...extras });
    expect(erroDeCampoExtra(carrinho, Object.keys(extras))).toEqual(ESPERADO_CAMPO_EXTRA);
    expect(await amb.itensNoCarrinho(cliente.id)).toEqual([]);

    // Criação com Carrinho e revisão válidos: só os campos extras impedem o Pedido.
    await amb.encherCarrinho(cliente.id, [{ produtoId, quantidade: 1 }]);
    try {
      const entrada = { enderecoEntregaId: cliente.enderecoId, formaPagamento: 'PIX' as const };
      const revisaoHash = await amb.revisaoHash(cliente.id, entrada);
      const pedido = await amb.criarPedidoHttp(cliente.auth, { ...entrada, revisaoHash, ...extras });
      expect(erroDeCampoExtra(pedido, Object.keys(extras))).toEqual(ESPERADO_CAMPO_EXTRA);
      expect(await amb.pedidosDoCliente(cliente.id)).toEqual(pedidosAntes);
      // O item segue no Carrinho com o preço de referência do Produto, não o enviado.
      expect(
        await amb.banco.query(
          `SELECT i.quantidade, i.preco_referencia_centavos::int AS preco
             FROM itens_carrinho i JOIN carrinhos c ON c.id = i.carrinho_id WHERE c.cliente_id = $1`,
          [cliente.id],
        ),
      ).toEqual([{ quantidade: 1, preco: 10000 }]);
    } finally {
      await amb.banco.query(
        'DELETE FROM itens_carrinho WHERE carrinho_id IN (SELECT id FROM carrinhos WHERE cliente_id = $1)',
        [cliente.id],
      );
    }
  }, 60_000);

  it('passo 3: status PAGO e clienteId de outro Cliente são recusados na atualização do Endereço de Entrega', async () => {
    // O contrato não tem atualização de Pedido pelo Cliente; o caso aceita "Pedido ou Endereço de Entrega".
    const linha = 'SELECT to_jsonb(e) AS endereco FROM enderecos_entrega e WHERE id = $1';
    const [antes] = (await amb.banco.query(linha, [cliente.enderecoId])) as unknown[];
    const resposta = await amb
      .http()
      .patch(`/v1/conta/enderecos/${cliente.enderecoId}`)
      .set('Authorization', cliente.auth)
      .send({ apelido: 'Invasão', status: 'PAGO', clienteId: outroCliente.id });
    expect(erroDeCampoExtra(resposta, ['status', 'clienteId'])).toEqual(ESPERADO_CAMPO_EXTRA);
    const [depois] = (await amb.banco.query(linha, [cliente.enderecoId])) as unknown[];
    expect(depois).toEqual(antes);
    expect(await amb.contar('SELECT count(*) AS n FROM enderecos_entrega WHERE cliente_id = $1', [outroCliente.id])).toBe(1);
  });

  it('passo 4: estoque 999 é recusado na edição dos dados cadastrais do Produto', async () => {
    const linha = 'SELECT to_jsonb(p) AS produto FROM produtos p WHERE id = $1';
    const movimentacoes = 'SELECT count(*) AS n FROM movimentacoes_estoque WHERE produto_id = $1';
    const [antes] = (await amb.banco.query(linha, [produtoAdminId])) as unknown[];
    const movimentacoesAntes = await amb.contar(movimentacoes, [produtoAdminId]);
    const resposta = await amb.painel('patch', `/produtos/${produtoAdminId}`).send({ nome: 'Produto Alterado MA', estoque: 999 });
    expect(erroDeCampoExtra(resposta, ['estoque'])).toEqual(ESPERADO_CAMPO_EXTRA);
    const [depois] = (await amb.banco.query(linha, [produtoAdminId])) as unknown[];
    expect(depois).toEqual(antes);
    expect(await amb.contar(movimentacoes, [produtoAdminId])).toBe(movimentacoesAntes);
  });
});
