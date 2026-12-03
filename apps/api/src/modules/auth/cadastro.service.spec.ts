import { describe, expect, it, jest } from '@jest/globals';
import type { DataSource, EntityManager } from 'typeorm';
import { correlationIdStorage } from '../../common/context/correlation-id.context.js';
import { CadastroService } from './cadastro.service.js';
import type { AuthService } from './auth.service.js';
import type { SenhaService } from './senha.service.js';
import type { EmailService } from '../integracoes/email.service.js';

const entrada = {
  nome: 'Cliente Teste',
  cpf: '52998224725',
  email: 'Teste@example.com',
  telefone: '11999999999',
  senha: 'senha segura',
  consentimentoMarketing: false,
};
function criar() {
  const query = jest.fn<(...args: unknown[]) => Promise<unknown>>();
  const manager = { query } as unknown as EntityManager;
  const transaction = jest.fn(async (fn: (m: EntityManager) => Promise<unknown>) => fn(manager));
  const gerarHash = jest.fn<() => Promise<string>>().mockResolvedValue('hash');
  const abrirSessao = jest.fn<() => Promise<unknown>>().mockResolvedValue({ accessToken: 'acesso' });
  const verificarSessao = jest.fn<() => Promise<unknown>>().mockResolvedValue({ usuarioId: 'usuario' });
  const enviarVerificacaoEmail = jest
    .fn<(destinatario: string, token: string) => Promise<void>>()
    .mockResolvedValue();
  const service = new CadastroService(
    { transaction } as unknown as DataSource,
    { abrirSessao, verificarSessao } as unknown as AuthService,
    { gerarHash } as unknown as SenhaService,
    { enviarVerificacaoEmail } as unknown as EmailService,
  );
  return { service, query, transaction, gerarHash, abrirSessao, enviarVerificacaoEmail };
}

describe('CadastroService', () => {
  it('gera hash antes da transação e tolera falha SMTP após abrir sessão', async () => {
    const t = criar();
    t.query
      .mockResolvedValueOnce([{ id: 'usuario', consentimento_marketing_em: null }])
      .mockResolvedValueOnce([]);
    t.enviarVerificacaoEmail.mockRejectedValue(new Error('segredo SMTP'));
    await expect(t.service.cadastrar(entrada)).resolves.toEqual({ accessToken: 'acesso' });
    expect(t.gerarHash.mock.invocationCallOrder[0]).toBeLessThan(
      t.transaction.mock.invocationCallOrder[0]!,
    );
    expect(t.enviarVerificacaoEmail.mock.invocationCallOrder[0]).toBeGreaterThan(
      t.abrirSessao.mock.invocationCallOrder[0]!,
    );
    expect(t.enviarVerificacaoEmail).toHaveBeenCalledWith('teste@example.com', expect.any(String));
    expect(t.query.mock.calls.some(([sql]) => /INSERT INTO auditoria/.test(String(sql)))).toBe(false);
  });

  it('grava auditoria CRIACAO na mesma transação quando consentimentoMarketing === true (M15)', async () => {
    const t = criar();
    const consentimentoEm = new Date('2026-06-01T12:00:00.000Z');
    t.query
      .mockResolvedValueOnce([{ id: 'usuario-1', consentimento_marketing_em: consentimentoEm }])
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([]);
    await correlationIdStorage.run({ correlationId: 'corr-cad' }, () =>
      t.service.cadastrar({ ...entrada, consentimentoMarketing: true }),
    );
    const chamadaAuditoria = t.query.mock.calls.find(([sql]) => /INSERT INTO auditoria/.test(String(sql)));
    expect(chamadaAuditoria).toBeDefined();
    const params = chamadaAuditoria![1] as unknown[];
    expect(params.slice(0, 5)).toEqual(['usuario-1', 'usuarios', 'usuario-1', 'CRIACAO', null]);
    expect(JSON.parse(params[5] as string)).toEqual({
      consentimentoMarketing: true,
      consentimentoMarketingEm: consentimentoEm.toISOString(),
      versaoTermo: '1.0',
    });
    expect(params[6]).toBe('corr-cad');
  });

  it('retorna conflito genérico quando CPF ou e-mail já existe', async () => {
    const t = criar();
    t.query.mockResolvedValueOnce([]).mockResolvedValueOnce([{ id: 'existente' }]);
    await expect(t.service.cadastrar(entrada)).rejects.toMatchObject({
      codigo: 'CADASTRO_NAO_CONCLUIDO',
      status: 422,
    });
    expect(t.enviarVerificacaoEmail).not.toHaveBeenCalled();
    const outra = criar();
    outra.query.mockResolvedValueOnce([]).mockResolvedValueOnce([]);
    await expect(outra.service.cadastrar(entrada)).rejects.toThrow('Falha ao criar usuário');
  });
  it('trava usuário antes da releitura e recusa token invalidado', async () => {
    const t = criar();
    t.query
      .mockResolvedValueOnce([{ id: 'token', usuario_id: 'usuario' }])
      .mockResolvedValueOnce([{ id: 'usuario', ativo: true, email_verificado_em: null }])
      .mockResolvedValueOnce([]);
    await expect(t.service.verificar('token-revogado')).rejects.toMatchObject({
      codigo: 'TOKEN_EXPIRADO_OU_USADO',
      status: 410,
    });
    expect(t.query.mock.calls[1]![0]).toContain('id, ativo, email_verificado_em FROM usuarios WHERE id = $1 FOR UPDATE');
    expect(t.query.mock.calls[2]![0]).toContain('invalidado_em IS NULL');
  });

  it('verificar recusa conta inativa com 410 TOKEN_EXPIRADO_OU_USADO (M6)', async () => {
    const t = criar();
    t.query
      .mockResolvedValueOnce([{ id: 'token', usuario_id: 'usuario' }])
      .mockResolvedValueOnce([{ id: 'usuario', ativo: false, email_verificado_em: null }]);
    await expect(t.service.verificar('token-inativo')).rejects.toMatchObject({
      codigo: 'TOKEN_EXPIRADO_OU_USADO',
      status: 410,
    });
    expect(t.query).toHaveBeenCalledTimes(2);
  });

  it('verificar retorna 200 idempotente se email_verificado_em já estiver preenchido, antes de exigir usado_em IS NULL (M6)', async () => {
    const t = criar();
    t.query
      .mockResolvedValueOnce([{ id: 'token', usuario_id: 'usuario' }])
      .mockResolvedValueOnce([
        { id: 'usuario', ativo: true, email_verificado_em: new Date('2026-06-01T10:00:00.000Z') },
      ]);
    await expect(t.service.verificar('token-ja-usado')).resolves.toEqual({
      mensagem: 'E-mail verificado com sucesso.',
    });
    expect(t.query).toHaveBeenCalledTimes(2);
  });
  it('trava usuário e limita reenvio antes de 60 segundos', async () => {
    const t = criar();
    t.query
      .mockResolvedValueOnce([
        {
          id: 'usuario',
          papel: 'CLIENTE',
          ativo: true,
          email: 'a@example.com',
          email_verificado_em: null,
        },
      ])
      .mockResolvedValueOnce([{ id: 'recente' }]);
    await expect(t.service.reenviar('Bearer token')).rejects.toMatchObject({
      codigo: 'LIMITE_REQUISICOES_EXCEDIDO',
      status: 429,
    });
    expect(t.enviarVerificacaoEmail).not.toHaveBeenCalled();
    expect(t.query.mock.calls[0]![0]).toContain('FOR UPDATE');
  });
});
