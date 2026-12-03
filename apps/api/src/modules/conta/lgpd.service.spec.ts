import { beforeAll, describe, expect, it, jest } from '@jest/globals';
import * as argon2 from 'argon2';
import type { DataSource } from 'typeorm';
import { correlationIdStorage } from '../../common/context/correlation-id.context.js';
import { ProblemaException } from '../../common/errors/problema.exception.js';
import type { SessaoAutenticada } from '../../common/auth/acesso.js';
import { LgpdService } from './lgpd.service.js';

const CLIENTE = '0194a1b2-c3d4-7e8f-9012-3456789abcde';
const SESSAO = { usuarioId: CLIENTE, sessaoId: 's1', papel: 'CLIENTE' } as unknown as SessaoAutenticada;
const criado = new Date('2026-01-02T03:04:05.000Z');
let hash = '';
// Hash real e barato; o prazo de 30 s cobre a suíte inteira rodando em paralelo (os 5 s padrão estouraram uma vez).
beforeAll(async () => {
  hash = await argon2.hash('senha-correta', { type: argon2.argon2id, memoryCost: 1024, timeCost: 1 });
}, 30_000);

type Rota = [RegExp, unknown];
/** Espaços colapsados e o `WITH x AS (` inicial retirado: o comando real fica no começo. */
const normal = (sql: string) => sql.replace(/\s+/g, ' ').trim().replace(/^WITH \w+ AS \(/, '');
/** Fake de DataSource: cada SQL devolve a resposta da primeira regra que casa (padrão: `[]`). */
function criar(...rotas: Rota[]) {
  const usuario = {
    id: CLIENTE,
    papel: 'CLIENTE',
    nome: 'Ana',
    email: 'ana@exemplo.com',
    cpf: '12345678909',
    telefone: '11999998888',
    email_verificado_em: criado,
    consentimento_marketing: true,
    consentimento_marketing_em: criado,
    troca_senha_obrigatoria: false,
    criado_em: criado,
    senha_hash: hash,
    ativo: true,
  };
  const padrao: Rota[] = [
    [/^SELECT email FROM usuarios/, [{ email: usuario.email }]],
    [/FROM tentativas_login/, [{ falhas: 0, janela_inicio_em: criado, bloqueado_ate: null, agora: new Date() }]],
    [/FROM usuarios WHERE id = \$1 FOR UPDATE/, [usuario]],
    [/FROM tokens_renovacao/, [{ '?column?': 1 }]],
  ];
  const query = jest.fn(async (sql: string, _p?: unknown[]) => {
    const rota = [...rotas, ...padrao].find(([re]) => re.test(normal(sql)));
    return rota ? rota[1] : [];
  });
  let transacoesComitadas = 0;
  const banco = {
    query,
    transaction: jest.fn(async (fn: (m: unknown) => Promise<unknown>) => {
      const res = await fn({ query });
      transacoesComitadas += 1;
      return res;
    }),
  };
  const servico = new LgpdService(banco as unknown as DataSource);
  const sqls = () => query.mock.calls.map(([sql]) => normal(sql));
  const indice = (re: RegExp) => sqls().findIndex((s) => re.test(s));
  return { servico, query, sqls, indice, commitou: () => transacoesComitadas };
}
const erroDe = async (p: Promise<unknown>) => (await p.catch((e: unknown) => e)) as ProblemaException;
const noContexto = <T>(fn: () => Promise<T>) =>
  correlationIdStorage.run({ correlationId: 'corr-lgpd', usuarioId: CLIENTE }, fn);

function chavesDe(valor: unknown): string[] {
  if (Array.isArray(valor)) return valor.flatMap(chavesDe);
  if (valor === null || typeof valor !== 'object') return [];
  return Object.entries(valor).flatMap(([k, v]) => [k, ...chavesDe(v)]);
}

describe('LgpdService.exportar (UC-CON-08)', () => {
  it('senha errada: 401 CREDENCIAIS_INVALIDAS, registra a falha e não lê nem grava exportação', async () => {
    const { servico, sqls } = criar();
    const e = await erroDe(servico.exportar(SESSAO, 'senha-errada'));
    expect(e).toBeInstanceOf(ProblemaException);
    expect(e.getStatus()).toBe(401);
    expect(e.codigo).toBe('CREDENCIAIS_INVALIDAS');
    expect(sqls().some((s) => /UPDATE tentativas_login SET falhas = \$2/.test(s))).toBe(true);
    expect(sqls().some((s) => /exportacoes_dados/.test(s))).toBe(false);
  });

  it('login bloqueado: 429 sem conferir a senha', async () => {
    const futuro = new Date(Date.now() + 60_000);
    const { servico } = criar([/FROM tentativas_login/, [{ falhas: 5, janela_inicio_em: criado, bloqueado_ate: futuro, agora: new Date() }]]);
    const e = await erroDe(servico.exportar(SESSAO, 'senha-correta'));
    expect([e.getStatus(), e.codigo]).toEqual([429, 'LOGIN_BLOQUEADO']);
  });

  it('dentro da janela de 24 h (conferida em SQL): devolve a mesma com reutilizada e não grava', async () => {
    const dados = { conta: { nome: 'Ana' }, enderecos: [], pedidos: [], avaliacoes: [], listaDesejos: [] };
    const { servico, sqls, indice } = criar([
      /FROM exportacoes_dados WHERE cliente_id = \$1 AND criado_em > now\(\) - interval '24 hours'/,
      [{ id: 'exp-1', conteudo: dados, criado_em: criado }],
    ]);
    const saida = await servico.exportar(SESSAO, 'senha-correta');
    expect(saida).toEqual({ id: 'exp-1', criadoEm: criado.toISOString(), reutilizada: true, dados });
    expect(sqls().some((s) => /INSERT INTO exportacoes_dados/.test(s))).toBe(false);
    expect(indice(/FROM usuarios WHERE id = \$1 FOR UPDATE/)).toBeLessThan(indice(/FROM exportacoes_dados/));
  });

  it('fora da janela: monta conta, Endereços, Pedidos, Avaliações e Lista de Desejos e grava com ON CONFLICT', async () => {
    const { servico, query } = criar(
      [/FROM enderecos_entrega/, [{ id: 'e1', apelido: 'Casa', cep: '01001000', padrao: true }]],
      [
        /FROM pedidos p WHERE p\.cliente_id = \$1/,
        [{ id: 'p1', numero: '42', status: 'ENTREGUE', formaPagamento: 'PIX', totalCentavos: '9900', totalItens: 1, prazoPagamentoEm: criado, criadoEm: criado }],
      ],
      [
        /FROM avaliacoes AS a/,
        [{ id: 'a1', produto_id: 'pr1', produto_nome: 'Fone', nota: 5, comentario: 'Ótimo', oculta: false, motivo_ocultacao: null, criado_em: criado, atualizado_em: criado }],
      ],
      [
        /FROM itens_lista_desejos i/,
        [{ id: 'i1', produto_id: 'pr2', nome: 'Cabo', slug: 'cabo', arquivo: null, preco: '1990', ativo: true, estoque: 2, criado_em: criado }],
      ],
      [/INSERT INTO exportacoes_dados/, [{ id: 'exp-2', criado_em: criado }]],
    );
    const saida = await servico.exportar(SESSAO, 'senha-correta');
    expect(saida).toMatchObject({ id: 'exp-2', criadoEm: criado.toISOString(), reutilizada: false });
    expect(saida.dados.conta).toMatchObject({ id: CLIENTE, email: 'ana@exemplo.com', consentimentoMarketing: true });
    expect(saida.dados.enderecos).toEqual([{ id: 'e1', apelido: 'Casa', cep: '01001000', padrao: true }]);
    expect(saida.dados.pedidos[0]).toMatchObject({ numero: 42, totalCentavos: 9900, criadoEm: criado.toISOString() });
    expect(saida.dados.avaliacoes[0]).toMatchObject({ produtoNome: 'Fone', nota: 5 });
    expect(saida.dados.listaDesejos[0]).toMatchObject({ produtoNome: 'Cabo', precoAtualCentavos: 1990 });
    for (const re of [/enderecos_entrega/, /FROM pedidos p/, /FROM avaliacoes AS a/, /itens_lista_desejos/]) {
      const chamada = query.mock.calls.find(([sql]) => re.test(sql))!;
      expect(chamada[1]).toEqual([CLIENTE]);
    }
    const [sql, params] = query.mock.calls.find(([s]) => /INSERT INTO exportacoes_dados/.test(s))!;
    expect(sql).toMatch(/ON CONFLICT \(cliente_id\) DO UPDATE/);
    const json = params![1] as string;
    expect(JSON.parse(json)).toEqual(saida.dados);
    expect(params).toEqual([CLIENTE, json, Buffer.byteLength(json, 'utf8')]);
    expect(Buffer.byteLength(json, 'utf8')).toBeGreaterThan(json.length);
  });

  it('o JSON não leva senha, hash nem token em nível nenhum (varredura recursiva)', async () => {
    const { servico } = criar([/INSERT INTO exportacoes_dados/, [{ id: 'exp-3', criado_em: criado }]]);
    const saida = await servico.exportar(SESSAO, 'senha-correta');
    const chaves = chavesDe(saida);
    expect(chaves.length).toBeGreaterThan(5);
    // Mesma regra da higiene da auditoria (RNF-SEG-22); `trocaSenhaObrigatoria` é só a flag do contrato.
    expect(chaves.filter((k) => /^senha|hash|token|cvv|cartao/i.test(k))).toEqual([]);
    expect(chaves).not.toContain('senha_hash');
    expect(JSON.stringify(saida)).not.toContain(hash);
    expect(JSON.stringify(saida)).not.toContain('$argon2');
  });
});

describe('LgpdService.excluir (UC-CON-09)', () => {
  const pendentes = [
    { id: 'p1', numero: '7', status: 'PAGO' },
    { id: 'p2', numero: '9', status: 'ENVIADO' },
  ];

  it('senha errada: 401 mesmo com Pedido pendente, sem apagar nada', async () => {
    const { servico, sqls } = criar([/FROM pedidos/, pendentes]);
    const e = await erroDe(servico.excluir(SESSAO, 'senha-errada'));
    expect([e.getStatus(), e.codigo]).toEqual([401, 'CREDENCIAIS_INVALIDAS']);
    expect(sqls().some((s) => /^DELETE/.test(s) || /^UPDATE usuarios/.test(s))).toBe(false);
  });

  it.each(['senha-correta', 'senha-errada'])(
    'login bloqueado (%s): 429 LOGIN_BLOQUEADO (M14), sem conferir a senha nem contar falha',
    async (senha) => {
      const futuro = new Date(Date.now() + 60_000);
      const { servico, sqls, commitou } = criar(
        [/FROM tentativas_login/, [{ falhas: 5, janela_inicio_em: criado, bloqueado_ate: futuro, agora: new Date() }]],
        [/FROM pedidos/, pendentes],
      );
      const e = await erroDe(servico.excluir(SESSAO, senha));
      expect([e.getStatus(), e.codigo]).toEqual([429, 'LOGIN_BLOQUEADO']);
      expect(commitou()).toBe(1);
      // Conferir a senha sempre escreve em tentativas_login (falha ou limpeza): nenhum UPDATE prova que não conferiu.
      expect(sqls().some((s) => /^UPDATE tentativas_login/.test(s))).toBe(false);
      expect(sqls().some((s) => /FROM pedidos/.test(s) || /^DELETE/.test(s) || /^UPDATE usuarios/.test(s))).toBe(false);
    },
  );

  it.each([
    ['usuário anonimizado/inativo após travarTentativasCredencial', [/FROM usuarios WHERE id = \$1 FOR UPDATE/, [{ id: CLIENTE, papel: 'CLIENTE', ativo: false, email: null }]] as Rota],
    ['sessão revogada após travarTentativasCredencial', [/FROM tokens_renovacao/, []] as Rota],
    ['e-mail alterado após travarTentativasCredencial', [/FROM usuarios WHERE id = \$1 FOR UPDATE/, [{ id: CLIENTE, papel: 'CLIENTE', ativo: true, email: 'outro@exemplo.com' }]] as Rota],
  ])('lança SESSAO_REVOGADA dentro da transação (ROLLBACK) em exportar e excluir quando %s (M3)', async (_nome, rota) => {
    const c1 = criar(rota);
    const e1 = await erroDe(c1.servico.exportar(SESSAO, 'senha-correta'));
    expect([e1.getStatus(), e1.codigo]).toEqual([401, 'SESSAO_REVOGADA']);
    expect(c1.commitou()).toBe(0);

    const c2 = criar(rota);
    const e2 = await erroDe(c2.servico.excluir(SESSAO, 'senha-correta'));
    expect([e2.getStatus(), e2.codigo]).toEqual([401, 'SESSAO_REVOGADA']);
    expect(c2.commitou()).toBe(0);
  });

  it('Pedido não finalizado: 409 PEDIDOS_NAO_FINALIZADOS com a lista e sem escrita', async () => {
    const { servico, sqls, query } = criar([/FROM pedidos/, pendentes]);
    const e = await erroDe(servico.excluir(SESSAO, 'senha-correta'));
    expect([e.getStatus(), e.codigo]).toEqual([409, 'PEDIDOS_NAO_FINALIZADOS']);
    expect(e.extensoes).toEqual({
      pedidosPendentes: [
        { id: 'p1', numero: 7, status: 'PAGO' },
        { id: 'p2', numero: 9, status: 'ENVIADO' },
      ],
    });
    const [sql, params] = query.mock.calls.find(([s]) => /FROM pedidos/.test(s))!;
    expect(sql).toMatch(/status IN \('AGUARDANDO_PAGAMENTO', 'PAGO', 'EM_SEPARACAO', 'ENVIADO'\)/);
    expect(params).toEqual([CLIENTE]);
    expect(sqls().some((s) => /^DELETE/.test(s) || /^UPDATE usuarios/.test(s) || /auditoria/.test(s))).toBe(false);
  });

  it('ordem: trava o Cliente antes dos Pedidos e das escritas; tentativas antes de anular o e-mail; auditoria no fim', async () => {
    const { servico, sqls, indice } = criar([/^UPDATE usuarios/, [{ anonimizado_em: criado }]]);
    await noContexto(() => servico.excluir(SESSAO, 'senha-correta'));
    const trava = indice(/FROM usuarios WHERE id = \$1 FOR UPDATE/);
    const pedidos = indice(/FROM pedidos/);
    const escritas = sqls()
      .map((s, i) => ({ s, i }))
      .filter(({ s }) => /^(DELETE|UPDATE usuarios|UPDATE tokens_renovacao|INSERT INTO auditoria)/.test(s));
    expect(trava).toBeGreaterThanOrEqual(0);
    expect(trava).toBeLessThan(pedidos);
    expect(escritas.every(({ i }) => i > pedidos)).toBe(true);
    expect(escritas.map(({ s }) => s.match(/^(DELETE FROM \w+|UPDATE \w+|INSERT INTO \w+)/)![1])).toEqual([
      'DELETE FROM tentativas_login',
      'DELETE FROM enderecos_entrega',
      'DELETE FROM carrinhos',
      'DELETE FROM itens_lista_desejos',
      'DELETE FROM notificacoes',
      'DELETE FROM exportacoes_dados',
      'DELETE FROM idempotency_keys',
      'DELETE FROM tokens_verificacao_email',
      'DELETE FROM tokens_recuperacao_senha',
      'DELETE FROM revisoes_pedido',
      'UPDATE tokens_renovacao',
      'UPDATE usuarios',
      'INSERT INTO auditoria',
    ]);
    expect(sqls()[escritas[0]!.i]).toMatch(/WHERE email = \(SELECT email FROM usuarios WHERE id = \$1\)/);
  });

  it('revoga todas as sessões com EXCLUSAO_CONTA e anonimiza conforme o §4.4', async () => {
    const { servico, query } = criar([/^UPDATE usuarios/, [{ anonimizado_em: criado }]]);
    await noContexto(() => servico.excluir(SESSAO, 'senha-correta'));
    const [revoga, pr] = query.mock.calls.find(([s]) => /^UPDATE tokens_renovacao/.test(normal(s)))!;
    expect(revoga).toMatch(/motivo_revogacao = 'EXCLUSAO_CONTA'/);
    expect(revoga).toMatch(/WHERE usuario_id = \$1 AND revogado_em IS NULL/);
    expect(revoga).not.toMatch(/sessao_id/);
    expect(pr).toEqual([CLIENTE]);
    const anon = normal(query.mock.calls.find(([s]) => /^UPDATE usuarios/.test(normal(s)))![0]);
    for (const trecho of [
      "nome = 'Cliente'",
      'email = NULL',
      'cpf = NULL',
      'telefone = NULL',
      'senha_hash = NULL',
      'consentimento_marketing = false',
      'ativo = false',
      'desativado_em = now()',
      'anonimizado_em = now()',
      "WHERE id = $1 AND papel = 'CLIENTE'",
    ])
      expect(anon).toContain(trecho);
  });

  it('grava DESATIVACAO em usuarios, autor o Cliente, sem dado pessoal', async () => {
    const { servico, query } = criar([/^UPDATE usuarios/, [{ anonimizado_em: criado }]]);
    await noContexto(() => servico.excluir(SESSAO, 'senha-correta'));
    const [, p] = query.mock.calls.find(([s]) => /INSERT INTO auditoria/.test(s))!;
    expect(p!.slice(0, 4)).toEqual([CLIENTE, 'usuarios', CLIENTE, 'DESATIVACAO']);
    expect(JSON.parse(p![4] as string)).toEqual({ ativo: true, anonimizadoEm: null });
    expect(JSON.parse(p![5] as string)).toEqual({ ativo: false, anonimizadoEm: criado.toISOString() });
    expect(p![6]).toBe('corr-lgpd');
    expect(JSON.stringify(p)).not.toMatch(/ana@exemplo|12345678909|11999998888|Ana/);
  });
});
