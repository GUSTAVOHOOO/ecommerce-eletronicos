import { describe, expect, it, jest } from '@jest/globals';
import type { DataSource } from 'typeorm';
import type { SessaoAutenticada } from '../../common/auth/acesso.js';
import { correlationIdStorage } from '../../common/context/correlation-id.context.js';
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

describe('ContaService.atualizar: auditoria do consentimento de marketing (P4, RNF-SEG-17)', () => {
  it('mudança do consentimento grava ALTERACAO em usuarios só com consentimento e data, autor o Cliente', async () => {
    const { servico, auditorias } = criar({ ...linha, consentimento_marketing: true, consentimento_marketing_em: depois });
    await noContexto(() => servico.atualizar(SESSAO, { consentimentoMarketing: true, nome: 'Ana Maria' }));
    expect(auditorias()).toHaveLength(1);
    const [, p] = auditorias()[0]!;
    expect(p!.slice(0, 4)).toEqual([CLIENTE, 'usuarios', CLIENTE, 'ALTERACAO']);
    expect(JSON.parse(p![4] as string)).toEqual({ consentimentoMarketing: false, consentimentoMarketingEm: antes.toISOString() });
    expect(JSON.parse(p![5] as string)).toEqual({ consentimentoMarketing: true, consentimentoMarketingEm: depois.toISOString() });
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
