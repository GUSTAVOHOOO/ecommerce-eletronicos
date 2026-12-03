import { describe, expect, it, jest } from '@jest/globals';
import type { DataSource } from 'typeorm';
import type { SessaoAutenticada } from '../../common/auth/acesso.js';
import { correlationIdStorage } from '../../common/context/correlation-id.context.js';
import { ProblemaException } from '../../common/errors/problema.exception.js';
import type { SenhaService } from '../auth/senha.service.js';
import { ContaService } from './conta.service.js';

const CLIENTE = '0194a1b2-c3d4-7e8f-9012-3456789abcde';
const SESSAO = { usuarioId: CLIENTE, sessaoId: 's1', papel: 'CLIENTE' } as unknown as SessaoAutenticada;
const antes = new Date('2026-01-02T03:04:05.000Z');
const depois = new Date('2026-12-02T10:00:00.000Z');
const linha = {
  id: CLIENTE,
  papel: 'CLIENTE',
  nome: 'Ana',
  email: 'ana@exemplo.com',
  cpf: '12345678909',
  telefone: '11999998888',
  email_verificado_em: antes,
  consentimento_marketing: false,
  consentimento_marketing_em: antes,
  troca_senha_obrigatoria: false,
  criado_em: antes,
  senha_hash: 'h',
  ativo: true,
};

function criar(atualizado: typeof linha) {
  const query = jest.fn(async (sql: string, _p?: unknown[]) => {
    if (/FOR UPDATE/.test(sql)) return [linha];
    if (/FROM tokens_renovacao/.test(sql)) return [{ ok: 1 }];
    if (/^SELECT \* FROM usuarios WHERE id = \$1$/.test(sql.trim())) return [atualizado];
    return [];
  });
  const banco = { query, transaction: jest.fn((fn: (m: unknown) => unknown) => fn({ query })) };
  const servico = new ContaService(banco as unknown as DataSource, {} as SenhaService);
  const auditorias = () => query.mock.calls.filter(([s]) => /INSERT INTO auditoria/.test(s));
  return { servico, auditorias };
}
const noContexto = <T>(fn: () => Promise<T>) =>
  correlationIdStorage.run({ correlationId: 'corr-p4', usuarioId: CLIENTE }, fn);

describe('ContaService.atualizar: auditoria do consentimento de marketing (P4, RNF-SEG-17, M15)', () => {
  it('mudança do consentimento grava ALTERACAO em usuarios com consentimento, data e versaoTermo 1.0, autor o Cliente', async () => {
    const { servico, auditorias } = criar({ ...linha, consentimento_marketing: true, consentimento_marketing_em: depois });
    await noContexto(() => servico.atualizar(SESSAO, { consentimentoMarketing: true, nome: 'Ana Maria' }));
    expect(auditorias()).toHaveLength(1);
    const [, p] = auditorias()[0]!;
    expect(p!.slice(0, 4)).toEqual([CLIENTE, 'usuarios', CLIENTE, 'ALTERACAO']);
    expect(JSON.parse(p![4] as string)).toEqual({
      consentimentoMarketing: false,
      consentimentoMarketingEm: antes.toISOString(),
      versaoTermo: '1.0',
    });
    expect(JSON.parse(p![5] as string)).toEqual({
      consentimentoMarketing: true,
      consentimentoMarketingEm: depois.toISOString(),
      versaoTermo: '1.0',
    });
    expect(p![6]).toBe('corr-p4');
  });

  it('mesmo valor reenviado não grava auditoria', async () => {
    const { servico, auditorias } = criar(linha);
    await noContexto(() => servico.atualizar(SESSAO, { consentimentoMarketing: false }));
    expect(auditorias()).toHaveLength(0);
  });

  it('PATCH sem consentimento (só nome ou telefone) não grava auditoria', async () => {
    const { servico, auditorias } = criar({ ...linha, nome: 'Ana Maria' });
    await noContexto(() => servico.atualizar(SESSAO, { nome: 'Ana Maria' }));
    expect(auditorias()).toHaveLength(0);
  });
});

describe('ContaService.alterarSenha (M3 + B3)', () => {
  type Rota = [RegExp, unknown];
  const normal = (sql: string) => sql.replace(/\s+/g, ' ').trim();
  const erroDe = async (p: Promise<unknown>) => (await p.catch((e: unknown) => e)) as ProblemaException;

  function criarAlterarSenha(...rotas: Rota[]) {
    let transacoesComitadas = 0;
    const padrao: Rota[] = [
      [/^SELECT email FROM usuarios/, [{ email: linha.email }]],
      [/FROM tentativas_login/, [{ falhas: 0, janela_inicio_em: antes, bloqueado_ate: null, agora: new Date() }]],
      [/FROM usuarios WHERE id = \$1 FOR UPDATE/, [linha]],
      [/FROM tokens_renovacao/, [{ ok: 1 }]],
    ];
    const query = jest.fn(async (sql: string, _p?: unknown[]) => {
      const s = normal(sql);
      const rota = [...rotas, ...padrao].find(([re]) => re.test(s));
      return rota ? rota[1] : [];
    });
    const banco = {
      query,
      transaction: jest.fn(async (fn: (m: { query: typeof query }) => Promise<unknown>) => {
        const res = await fn({ query });
        transacoesComitadas += 1;
        return res;
      }),
    };
    const servico = new ContaService(banco as unknown as DataSource, {} as SenhaService);
    return { servico, commitou: () => transacoesComitadas };
  }

  it.each([
    ['usuário anonimizado/inativo após travarTentativasCredencial', [/FROM usuarios WHERE id = \$1 FOR UPDATE/, [{ ...linha, ativo: false, email: null }]] as Rota],
    ['sessão revogada após travarTentativasCredencial', [/FROM tokens_renovacao/, []] as Rota],
    ['e-mail alterado após travarTentativasCredencial', [/FROM usuarios WHERE id = \$1 FOR UPDATE/, [{ ...linha, email: 'outro@exemplo.com' }]] as Rota],
  ])('lança SESSAO_REVOGADA dentro da transação (ROLLBACK) quando %s (M3)', async (_nome, rota) => {
    const { servico, commitou } = criarAlterarSenha(rota);
    const e = await erroDe(servico.alterarSenha(SESSAO, { senhaAtual: 'x', novaSenha: 'nova senha segura' }));
    expect(e).toBeInstanceOf(ProblemaException);
    expect([e.getStatus(), e.codigo]).toEqual([401, 'SESSAO_REVOGADA']);
    expect(commitou()).toBe(0);
  });

  it('quando senhaAtual falta, devolve 400 VALIDACAO_ENTRADA com erro no campo senhaAtual e faz ROLLBACK (B3 + M3)', async () => {
    const { servico, commitou } = criarAlterarSenha();
    const e = await erroDe(servico.alterarSenha(SESSAO, { novaSenha: 'nova senha segura' }));
    expect(e).toBeInstanceOf(ProblemaException);
    expect([e.getStatus(), e.codigo]).toEqual([400, 'VALIDACAO_ENTRADA']);
    expect(e.erros).toEqual([
      { campo: 'senhaAtual', ponteiro: '/senhaAtual', mensagem: 'Informe a senha atual.' },
    ]);
    expect(commitou()).toBe(0);
  });

  it('quando credencial bloqueada, comita transação e retorna 429 LOGIN_BLOQUEADO (M3)', async () => {
    const futuro = new Date(Date.now() + 60_000);
    const { servico, commitou } = criarAlterarSenha([
      /FROM tentativas_login/,
      [{ falhas: 5, janela_inicio_em: antes, bloqueado_ate: futuro, agora: new Date() }],
    ]);
    const e = await erroDe(servico.alterarSenha(SESSAO, { senhaAtual: 'x', novaSenha: 'nova senha segura' }));
    expect([e.getStatus(), e.codigo]).toEqual([429, 'LOGIN_BLOQUEADO']);
    expect(commitou()).toBe(1);
  });
});
