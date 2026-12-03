import { describe, expect, it, jest } from '@jest/globals';
import { QueryFailedError, type DataSource, type EntityManager } from 'typeorm';
import { PAPEIS } from '../../../common/auth/acesso.js';
import type { ProblemaException } from '../../../common/errors/problema.exception.js';
import type { SenhaService } from '../../auth/senha.service.js';
import { ContasInternasAdminController } from './contas-internas-admin.controller.js';
import { ContasInternasAdminService } from './contas-internas-admin.service.js';

type Query = (sql: string, params?: unknown[]) => Promise<unknown[]>;
type Linha = Record<string, unknown>;

const AUTOR = '019a0e10-0000-7000-8000-00000000000a';
const ALVO = '019a0e10-0000-7000-8000-00000000000b';
const OUTRO_ADMIN = '019a0e10-0000-7000-8000-00000000000c';
const HASH = '$argon2id$hash-falso';

function conta(sobre: Linha = {}): Linha {
  return {
    id: ALVO,
    nome: 'Bia',
    email: 'bia@loja.com',
    papel: 'OPERADOR_LOGISTICO',
    ativo: true,
    troca_senha_obrigatoria: false,
    ultimo_acesso_em: new Date('2026-11-30T12:00:00Z'),
    desativado_em: null,
    criado_em: new Date('2026-11-01T12:00:00Z'),
    ...sobre,
  };
}

/** `travadas`: linhas que a trava do PATCH devolve; `alvo`: a da redefinição de senha. */
function fixture(o: { travadas?: Linha[]; alvo?: Linha | null; emailExiste?: boolean; insertFalha?: unknown } = {}) {
  const ordem: string[] = [];
  const query = jest.fn<Query>().mockImplementation(async (sql, params) => {
    if (sql === 'SET TRANSACTION READ ONLY') return [];
    if (sql.startsWith('SELECT count(*)')) return [{ total: 3 }];
    if (sql.startsWith('SELECT 1 FROM usuarios WHERE email')) return o.emailExiste ? [{ '?column?': 1 }] : [];
    if (sql.includes('FOR UPDATE') && sql.includes('ORDER BY id')) return o.travadas ?? [conta()];
    if (sql.includes('FOR UPDATE')) return o.alvo === null ? [] : [o.alvo ?? conta()];
    if (sql.startsWith('INSERT INTO usuarios')) {
      if (o.insertFalha) throw o.insertFalha;
      return [conta({ id: ALVO, troca_senha_obrigatoria: true, ultimo_acesso_em: null })];
    }
    if (sql.startsWith('WITH x AS (UPDATE usuarios')) {
      const p = params ?? [];
      return [conta({ papel: p[1], ativo: p[2], desativado_em: p[2] ? null : new Date('2026-12-02T10:00:00Z') })];
    }
    if (sql.startsWith('SELECT')) return [conta()];
    return [];
  });
  const manager = { query } as unknown as EntityManager;
  const transaction = jest.fn(async (...args: unknown[]) => {
    ordem.push('transaction');
    const fn = args.at(-1) as (m: EntityManager) => Promise<unknown>;
    return fn(manager);
  });
  const gerarHash = jest.fn(async (_senha: string, _papel: string) => {
    ordem.push('hash');
    return HASH;
  });
  const banco = { transaction, query } as unknown as DataSource;
  const service = new ContasInternasAdminService(banco, { gerarHash } as unknown as SenhaService);
  const sqls = () => query.mock.calls.map(([sql]) => sql);
  const chamadas = (prefixo: string) => query.mock.calls.filter(([sql]) => sql.startsWith(prefixo));
  const auditorias = () =>
    chamadas('INSERT INTO auditoria').map(([, p]) => ({
      entidade: p![1],
      entidadeId: p![2],
      acao: p![3],
      antes: p![4] == null ? null : (JSON.parse(p![4] as string) as unknown),
      depois: p![5] == null ? null : (JSON.parse(p![5] as string) as unknown),
    }));
  const escritas = () => sqls().filter((s) => /\b(UPDATE (usuarios|tokens_renovacao)|DELETE)\b/.test(s));
  const revogacoes = () => chamadas('UPDATE tokens_renovacao').map(([, p]) => p);
  return { query, transaction, gerarHash, service, ordem, sqls, chamadas, escritas, auditorias, revogacoes };
}

async function problema(p: Promise<unknown>): Promise<{ status: number; codigo: string }> {
  try {
    await p;
  } catch (e) {
    const erro = e as ProblemaException;
    return { status: erro.getStatus(), codigo: erro.codigo };
  }
  throw new Error('não falhou');
}

/** A senha em claro não pode aparecer em nenhum parâmetro de SQL, nem o hash na auditoria. */
function semSegredos(f: ReturnType<typeof fixture>, senha: string) {
  for (const [, params] of f.query.mock.calls) expect(JSON.stringify(params ?? [])).not.toContain(senha);
  for (const [, params] of f.chamadas('INSERT INTO auditoria')) expect(JSON.stringify(params)).not.toContain(HASH);
}

describe('rotas de contas internas', () => {
  const controller = new ContasInternasAdminController({} as ContasInternasAdminService);

  it('só o Administrador acessa as quatro operações', () => {
    for (const rota of ['listar', 'criar', 'atualizar', 'redefinirSenha'] as const)
      expect(Reflect.getMetadata(PAPEIS, ContasInternasAdminController.prototype[rota])).toEqual(['ADMINISTRADOR']);
  });

  it.each([
    ['campo extra na criação', () => controller.criar({ usuarioId: AUTOR } as never, { nome: 'Bia', email: 'b@x.com', papel: 'ADMINISTRADOR', senha: 'x' })],
    ['papel Cliente na criação', () => controller.criar({ usuarioId: AUTOR } as never, { nome: 'Bia', email: 'b@x.com', papel: 'CLIENTE' })],
    ['e-mail inválido', () => controller.criar({ usuarioId: AUTOR } as never, { nome: 'Bia', email: 'bia', papel: 'ADMINISTRADOR' })],
    ['nome no PATCH (fora do contrato)', () => controller.atualizar({ usuarioId: AUTOR } as never, ALVO, { nome: 'Outro' })],
    ['PATCH vazio', () => controller.atualizar({ usuarioId: AUTOR } as never, ALVO, {})],
    ['filtro desconhecido na lista', () => controller.listar({ papel: 'CLIENTE' })],
  ])('recusa %s com 400', async (_nome, chamar: () => unknown) => {
    expect(await problema(Promise.resolve().then(chamar))).toEqual({ status: 400, codigo: 'VALIDACAO_ENTRADA' });
  });
});

describe('listar contas internas', () => {
  it('lista só Administradores e Operadores, com filtros parametrizados, ordem estável e datas em ISO', async () => {
    const f = fixture();
    const r = await f.service.listar({ papel: 'OPERADOR_LOGISTICO', ativo: false, page: 2, size: 10 });
    const [sql, params] = f.query.mock.calls[1]!;
    expect(sql).toContain("papel IN ('ADMINISTRADOR', 'OPERADOR_LOGISTICO')");
    expect(sql).toMatch(/ORDER BY .*id ASC\s+LIMIT/);
    expect(sql).toContain('OFFSET $4::bigint');
    expect(params).toEqual(['OPERADOR_LOGISTICO', false, 10, 10]);
    expect(f.query.mock.calls[2]![1]).toEqual(['OPERADOR_LOGISTICO', false]);
    expect(r).toEqual({
      itens: [
        {
          id: ALVO,
          nome: 'Bia',
          email: 'bia@loja.com',
          papel: 'OPERADOR_LOGISTICO',
          ativo: true,
          trocaSenhaObrigatoria: false,
          ultimoAcessoEm: '2026-11-30T12:00:00.000Z',
          desativadoEm: null,
          criadoEm: '2026-11-01T12:00:00.000Z',
        },
      ],
      page: 2,
      size: 10,
      total: 3,
    });
  });
});

describe('criar conta interna', () => {
  it('gera senha temporária com crypto, faz o hash antes da transação e grava troca obrigatória e autor', async () => {
    const f = fixture();
    const r = await f.service.criar(AUTOR, { nome: 'Bia', email: 'Bia@Loja.com', papel: 'OPERADOR_LOGISTICO' });
    expect(r.senhaTemporaria.length).toBeGreaterThanOrEqual(12);
    expect(f.gerarHash).toHaveBeenCalledWith(r.senhaTemporaria, 'OPERADOR_LOGISTICO');
    expect(f.ordem).toEqual(['hash', 'transaction']);
    const [sql, params] = f.chamadas('INSERT INTO usuarios')[0]!;
    expect(sql).toMatch(/troca_senha_obrigatoria, criado_por_id/);
    expect(params).toEqual(['OPERADOR_LOGISTICO', 'Bia', 'bia@loja.com', HASH, AUTOR]);
    expect(r.conta).toMatchObject({ id: ALVO, trocaSenhaObrigatoria: true, ultimoAcessoEm: null });
    expect(f.auditorias()).toEqual([
      {
        entidade: 'usuarios',
        entidadeId: ALVO,
        acao: 'CRIACAO',
        antes: null,
        depois: { nome: 'Bia', email: 'bia@loja.com', papel: 'OPERADOR_LOGISTICO', ativo: true, trocaSenhaObrigatoria: true, criadoPorId: AUTOR },
      },
    ]);
    semSegredos(f, r.senhaTemporaria);
  });

  it('gera uma senha diferente a cada conta', async () => {
    const f = fixture();
    const a = await f.service.criar(AUTOR, { nome: 'Bia', email: 'a@x.com', papel: 'ADMINISTRADOR' });
    const b = await f.service.criar(AUTOR, { nome: 'Bia', email: 'b@x.com', papel: 'ADMINISTRADOR' });
    expect(a.senhaTemporaria).not.toBe(b.senhaTemporaria);
  });

  it('e-mail já cadastrado: 409 EMAIL_JA_CADASTRADO, sem gerar senha', async () => {
    const f = fixture({ emailExiste: true });
    const r = await problema(f.service.criar(AUTOR, { nome: 'Bia', email: 'bia@loja.com', papel: 'ADMINISTRADOR' }));
    expect(r).toEqual({ status: 409, codigo: 'EMAIL_JA_CADASTRADO' });
    expect(f.gerarHash).not.toHaveBeenCalled();
    expect(f.transaction).not.toHaveBeenCalled();
  });

  it('corrida no uq_usuarios_email também vira 409 EMAIL_JA_CADASTRADO', async () => {
    const erro = new QueryFailedError('INSERT', [], Object.assign(new Error('dup'), { code: '23505', constraint: 'uq_usuarios_email' }));
    const f = fixture({ insertFalha: erro });
    const r = await problema(f.service.criar(AUTOR, { nome: 'Bia', email: 'bia@loja.com', papel: 'ADMINISTRADOR' }));
    expect(r).toEqual({ status: 409, codigo: 'EMAIL_JA_CADASTRADO' });
    expect(f.auditorias()).toEqual([]);
  });
});

describe('atualizar conta interna', () => {
  const admin = (id: string, sobre: Linha = {}) => conta({ id, papel: 'ADMINISTRADOR', ...sobre });

  it.each([
    ['desativar a própria conta', { ativo: false }],
    ['rebaixar o próprio papel', { papel: 'OPERADOR_LOGISTICO' as const }],
  ])('%s: 409 AUTO_DESATIVACAO_PROIBIDA, mesmo havendo outros Administradores', async (_n, entrada) => {
    const f = fixture({ travadas: [admin(AUTOR), admin(OUTRO_ADMIN)] });
    expect(await problema(f.service.atualizar(AUTOR, AUTOR, entrada))).toEqual({
      status: 409,
      codigo: 'AUTO_DESATIVACAO_PROIBIDA',
    });
    expect(f.escritas()).toEqual([]);
  });

  it('a própria conta com o uuid em maiúsculas também dá 409 AUTO_DESATIVACAO_PROIBIDA', async () => {
    const f = fixture({ travadas: [admin(AUTOR), admin(OUTRO_ADMIN)] });
    expect(await problema(f.service.atualizar(AUTOR, AUTOR.toUpperCase(), { ativo: false }))).toEqual({
      status: 409,
      codigo: 'AUTO_DESATIVACAO_PROIBIDA',
    });
  });

  it('trava Administradores ativos e a conta alvo numa instrução só, em ordem de id, antes de contar', async () => {
    const f = fixture({ travadas: [admin(OUTRO_ADMIN), conta()] });
    await f.service.atualizar(AUTOR, ALVO, { ativo: false });
    const [primeira, ...resto] = f.sqls();
    expect(primeira).toMatch(/papel = 'ADMINISTRADOR' AND ativo\) OR \(id = \$1/);
    expect(primeira).toMatch(/ORDER BY id FOR UPDATE$/);
    expect(resto.some((s) => s.includes('FOR UPDATE'))).toBe(false);
  });

  it.each([
    ['desativar', { ativo: false }],
    ['rebaixar', { papel: 'OPERADOR_LOGISTICO' as const }],
  ])('%s o último Administrador ativo: 409 ULTIMO_ADMINISTRADOR_ATIVO', async (_n, entrada) => {
    const f = fixture({ travadas: [admin(ALVO)] });
    expect(await problema(f.service.atualizar(AUTOR, ALVO, entrada))).toEqual({
      status: 409,
      codigo: 'ULTIMO_ADMINISTRADOR_ATIVO',
    });
    expect(f.escritas()).toEqual([]);
    expect(f.auditorias()).toEqual([]);
  });

  it('conta inexistente, de Cliente ou id que não é uuid: 404', async () => {
    const f = fixture({ travadas: [admin(OUTRO_ADMIN)] });
    expect(await problema(f.service.atualizar(AUTOR, ALVO, { ativo: false }))).toEqual({
      status: 404,
      codigo: 'RECURSO_NAO_ENCONTRADO',
    });
    expect(await problema(f.service.atualizar(AUTOR, 'nao-uuid', { ativo: false }))).toMatchObject({ status: 404 });
    expect(f.sqls()[0]).toContain("papel IN ('ADMINISTRADOR', 'OPERADOR_LOGISTICO')");
  });

  it('desativar: ativo = false com desativado_em, revoga com DESATIVACAO e audita, sem DELETE', async () => {
    const f = fixture({ travadas: [admin(AUTOR), admin(ALVO)] });
    const r = await f.service.atualizar(AUTOR, ALVO, { ativo: false });
    const [sql, params] = f.chamadas('WITH x AS (UPDATE usuarios')[0]!;
    expect(sql).toContain('WHEN ativo THEN clock_timestamp()');
    expect(params).toEqual([ALVO, 'ADMINISTRADOR', false, null]);
    expect(f.revogacoes()).toEqual([[ALVO, 'DESATIVACAO']]);
    expect(f.auditorias()).toEqual([
      { entidade: 'usuarios', entidadeId: ALVO, acao: 'DESATIVACAO', antes: { ativo: true }, depois: { ativo: false } },
    ]);
    expect(f.sqls().some((s) => s.includes('DELETE'))).toBe(false);
    expect(r.senhaTemporaria).toBeNull();
    expect(f.gerarHash).not.toHaveBeenCalled();
  });

  it('mudar papel: grava, revoga com MUDANCA_PAPEL e audita ALTERACAO só do papel', async () => {
    const f = fixture({ travadas: [admin(AUTOR), conta()] });
    const r = await f.service.atualizar(AUTOR, ALVO, { papel: 'ADMINISTRADOR' });
    expect(f.chamadas('WITH x AS (UPDATE usuarios')[0]![1]).toEqual([ALVO, 'ADMINISTRADOR', true, null]);
    expect(f.revogacoes()).toEqual([[ALVO, 'MUDANCA_PAPEL']]);
    expect(f.auditorias()).toEqual([
      {
        entidade: 'usuarios',
        entidadeId: ALVO,
        acao: 'ALTERACAO',
        antes: { papel: 'OPERADOR_LOGISTICO' },
        depois: { papel: 'ADMINISTRADOR' },
      },
    ]);
    expect(r.conta.papel).toBe('ADMINISTRADOR');
  });

  it('mudar papel e desativar juntos: revoga uma vez (DESATIVACAO) e audita as duas mudanças', async () => {
    const f = fixture({ travadas: [admin(AUTOR), admin(ALVO)] });
    await f.service.atualizar(AUTOR, ALVO, { papel: 'OPERADOR_LOGISTICO', ativo: false });
    expect(f.revogacoes()).toEqual([[ALVO, 'DESATIVACAO']]);
    expect(f.auditorias().map((a) => a.acao)).toEqual(['ALTERACAO', 'DESATIVACAO']);
  });

  it('reativar: gera senha temporária nova, troca obrigatória, devolve a senha e audita ATIVACAO sem segredo', async () => {
    const f = fixture({ travadas: [admin(AUTOR), conta({ ativo: false, desativado_em: new Date() })] });
    const r = await f.service.atualizar(AUTOR, ALVO, { ativo: true });
    expect(r.senhaTemporaria).toEqual(expect.any(String));
    expect(r.senhaTemporaria!.length).toBeGreaterThanOrEqual(12);
    expect(f.gerarHash).toHaveBeenCalledWith(r.senhaTemporaria!, expect.any(String));
    expect(f.ordem).toEqual(['hash', 'transaction']);
    const [sql, params] = f.chamadas('WITH x AS (UPDATE usuarios')[0]!;
    expect(sql).toContain('troca_senha_obrigatoria = troca_senha_obrigatoria OR $4::text IS NOT NULL');
    expect(params).toEqual([ALVO, 'OPERADOR_LOGISTICO', true, HASH]);
    expect(f.revogacoes()).toEqual([]);
    expect(f.auditorias()).toEqual([
      {
        entidade: 'usuarios',
        entidadeId: ALVO,
        acao: 'ATIVACAO',
        antes: { ativo: false },
        depois: { ativo: true, trocaSenhaObrigatoria: true },
      },
    ]);
    semSegredos(f, r.senhaTemporaria!);
  });

  it('sem mudança real (mesmo papel, já ativa): 200 sem UPDATE, revogação, auditoria nem senha', async () => {
    const f = fixture({ travadas: [admin(AUTOR), conta()] });
    const r = await f.service.atualizar(AUTOR, ALVO, { papel: 'OPERADOR_LOGISTICO', ativo: true });
    expect(f.escritas()).toEqual([]);
    expect(f.auditorias()).toEqual([]);
    expect(r.senhaTemporaria).toBeNull();
  });
});

describe('redefinir senha de conta interna', () => {
  it('nova senha temporária, troca obrigatória, revoga com TROCA_SENHA e audita só a flag', async () => {
    const f = fixture({ alvo: conta({ troca_senha_obrigatoria: true }) });
    const r = await f.service.redefinirSenha(ALVO);
    expect(r).toEqual({ usuarioId: ALVO, senhaTemporaria: expect.any(String) });
    expect(f.ordem).toEqual(['hash', 'transaction']);
    expect(f.sqls()[0]).toMatch(/WHERE id = \$1 AND papel IN \('ADMINISTRADOR', 'OPERADOR_LOGISTICO'\) FOR UPDATE/);
    expect(f.chamadas('UPDATE usuarios SET senha_hash')[0]![1]).toEqual([ALVO, HASH]);
    expect(f.chamadas('UPDATE usuarios SET senha_hash')[0]![0]).toContain('troca_senha_obrigatoria = true');
    expect(f.revogacoes()).toEqual([[ALVO, 'TROCA_SENHA']]);
    expect(f.auditorias()).toEqual([
      {
        entidade: 'usuarios',
        entidadeId: ALVO,
        acao: 'ALTERACAO',
        antes: { trocaSenhaObrigatoria: true },
        depois: { trocaSenhaObrigatoria: true },
      },
    ]);
    semSegredos(f, r.senhaTemporaria);
  });

  it('conta inexistente ou de Cliente: 404, sem gravar', async () => {
    const f = fixture({ alvo: null });
    expect(await problema(f.service.redefinirSenha(ALVO))).toEqual({ status: 404, codigo: 'RECURSO_NAO_ENCONTRADO' });
    expect(await problema(f.service.redefinirSenha('x'))).toMatchObject({ status: 404 });
    expect(f.escritas()).toEqual([]);
  });
});
