/**
 * Gate do Marco 3 (plano 8.6), fechado no aceite do Marco 4 (X7): negação por padrão em 100% das rotas
 * internas. TC-SEG-03 passo 1 (docs/requisitos/casos-de-teste.md); RNF-SEG-02, RN-CON-01.
 *
 * As operações vêm do próprio packages/contrato/openapi.yaml (apoio-contrato.ts): toda operação cujo
 * `x-papeis` tem administrador ou operador_logistico e NÃO tem cliente. Para cada uma, sem token dá 401,
 * com token de Cliente dá 403 e com o token do outro papel interno dá 403 (ACESSO_NEGADO).
 *
 * Fora do passo 1: as 8 operações de todos os papéis (logout, Minha Conta e Notificações) têm `cliente`
 * no `x-papeis`, então o Cliente é autorizado nelas; ficam em `compartilhadas`, só com o 401 sem token.
 *
 * Desde o Marco 4 todas as operações internas do contrato têm rota: a lista de pendentes saiu e o passo 1
 * vale para todas. Uma operação sem rota responderia 404 do Nest ("Cannot GET /v1/..."), porque o guard
 * só roda em rota existente; ela aparece como `404 ROTA_INEXISTENTE` no diff e falha o teste.
 *
 * Os `{parâmetros}` viram UUIDs aleatórios (o `{digitoCep}` vira 6): o guard roda antes da validação
 * de parâmetro e de corpo, então a resposta é a do guard.
 */
import { afterAll, beforeAll, describe, expect, it } from '@jest/globals';
import { randomUUID } from 'node:crypto';
import { lerOperacoes, type OperacaoContrato } from './apoio-contrato.js';
import { AmbientePagamentos, type ClienteTeste } from './apoio-pagamentos.js';

const executar = process.env.AUTH_E2E_DATABASE === '1' ? describe : describe.skip;

const INTERNOS = ['administrador', 'operador_logistico'] as const;

/** Rotas internas entregues até o Marco 3 (plano 8.4): nunca podem estar pendentes. */
const ENTREGUES_ATE_MARCO_3 = [
  'adminCancelarPedido',
  'operacaoListarPedidos',
  'operacaoDetalharPedido',
  'operacaoIniciarSeparacao',
  'operacaoRegistrarOcorrencia',
  'operacaoExpedirPedido',
  'operacaoConfirmarEntrega',
];

const ROTA_INEXISTENTE = /^Cannot (GET|POST|PUT|PATCH|DELETE) \/v1\//;

const operacoes = lerOperacoes();
const temInterno = (o: OperacaoContrato) => o.papeis.some((p) => (INTERNOS as readonly string[]).includes(p));
const internas = operacoes.filter((o) => temInterno(o) && !o.papeis.includes('cliente'));
const compartilhadas = operacoes.filter((o) => temInterno(o) && o.papeis.includes('cliente'));

executar('RBAC das rotas internas: 401 sem token e 403 com papel errado (PostgreSQL)', () => {
  const amb = new AmbientePagamentos();
  let tokens: Record<'cliente' | 'administrador' | 'operador_logistico', string>;

  beforeAll(async () => {
    await amb.iniciar();
    const cliente: ClienteTeste = await amb.criarCliente('rbac');
    const admin = await amb.criarUsuarioInternoAutenticado('ADMINISTRADOR', 'rbac');
    const operador = await amb.criarUsuarioInternoAutenticado('OPERADOR_LOGISTICO', 'rbac');
    tokens = { cliente: cliente.auth, administrador: admin.auth, operador_logistico: operador.auth };
  }, 60_000);

  afterAll(() => amb.encerrar(), 60_000);

  function chamar(operacao: OperacaoContrato, auth?: string) {
    const url = `/v1${operacao.caminho.replace(/\{([^}]+)\}/g, (_, nome: string) => (nome === 'digitoCep' ? '6' : randomUUID()))}`;
    const requisicao = amb.http()[operacao.metodo](url);
    if (auth) requisicao.set('Authorization', auth);
    return operacao.metodo === 'get' || operacao.metodo === 'delete' ? requisicao : requisicao.send({});
  }

  function descrever(resposta: { status: number; body?: { codigo?: unknown; detail?: unknown } }): string {
    if (resposta.status === 404 && typeof resposta.body?.detail === 'string' && ROTA_INEXISTENTE.test(resposta.body.detail))
      return '404 ROTA_INEXISTENTE';
    return `${resposta.status} ${String(resposta.body?.codigo ?? '')}`;
  }

  /** O papel interno que a operação NÃO aceita (o "papel trocado"). */
  function trocado(operacao: OperacaoContrato): 'administrador' | 'operador_logistico' {
    return operacao.papeis.includes('administrador') ? 'operador_logistico' : 'administrador';
  }

  it('o contrato tem operações internas de um só papel interno, e as do Marco 3 estão entre elas', () => {
    // Com os dois papéis internos e sem cliente, o "papel trocado" não existiria.
    expect(internas.filter((o) => INTERNOS.every((p) => o.papeis.includes(p))).map((o) => o.operationId)).toEqual([]);
    expect(internas.length).toBeGreaterThan(0);
    const ids = internas.map((o) => o.operationId);
    expect(ENTREGUES_ATE_MARCO_3.filter((id) => !ids.includes(id))).toEqual([]);
  });

  it('passo 1: 100% das operações internas respondem 401 sem token, 403 com Cliente e 403 com o papel trocado', async () => {
    const observado: unknown[] = [];
    const esperado: unknown[] = [];
    const conferidas: string[] = [];
    for (const operacao of internas) {
      const papelTrocado = trocado(operacao);
      observado.push({
        operacao: operacao.operationId,
        semToken: descrever(await chamar(operacao)),
        cliente: descrever(await chamar(operacao, tokens.cliente)),
        [papelTrocado]: descrever(await chamar(operacao, tokens[papelTrocado])),
      });
      esperado.push({
        operacao: operacao.operationId,
        semToken: '401 NAO_AUTENTICADO',
        cliente: '403 ACESSO_NEGADO',
        [papelTrocado]: '403 ACESSO_NEGADO',
      });
      conferidas.push(operacao.operationId);
    }
    expect(observado).toEqual(esperado);
    expect(new Set(conferidas).size).toBe(internas.length);
  }, 120_000);

  it('compartilhadas com o Cliente (fora do passo 1) respondem 401 sem token', async () => {
    const observado: unknown[] = [];
    for (const operacao of compartilhadas) {
      // O SSE abriria um stream: sem token o guard recusa antes de abrir, como nas outras.
      observado.push({ operacao: operacao.operationId, semToken: descrever(await chamar(operacao)) });
    }
    expect(observado).toEqual(compartilhadas.map((o) => ({ operacao: o.operationId, semToken: '401 NAO_AUTENTICADO' })));
  }, 60_000);
});
