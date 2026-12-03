import { describe, expect, it, jest } from '@jest/globals';
import type { DataSource } from 'typeorm';
import type { EmailService } from '../integracoes/email.service.js';
import { RecuperacaoSenhaService } from './recuperacao-senha.service.js';
import type { SenhaService } from './senha.service.js';

const USER_ID = '0194a1b2-c3d4-7e8f-9012-3456789abcde';
const TOKEN_ID = '0194a1b2-c3d4-7e8f-9012-3456789abc01';

describe('RecuperacaoSenhaService.confirmar (M7)', () => {
  it('atualiza senha_hash e limpa troca_senha_obrigatoria = false (RN-CON-05, UC-CON-04)', async () => {
    const normal = (sql: string) => sql.replace(/\s+/g, ' ').trim();
    const queryBanco = jest.fn(async () => [{ id: TOKEN_ID, usuario_id: USER_ID, papel: 'ADMINISTRADOR' }]);
    const queryTx = jest.fn(async (sql: string, _params?: unknown[]) => {
      const s = normal(sql);
      if (/FROM usuarios WHERE id = \$1 FOR UPDATE/.test(s)) {
        return [{ papel: 'ADMINISTRADOR', ativo: true }];
      }
      if (/FROM tokens_recuperacao_senha WHERE id = \$1/.test(s)) {
        return [{ id: TOKEN_ID }];
      }
      return [];
    });
    const banco = {
      query: queryBanco,
      transaction: jest.fn(async (fn: (m: { query: typeof queryTx }) => Promise<unknown>) => fn({ query: queryTx })),
    } as unknown as DataSource;
    const gerarHash = jest.fn<() => Promise<string>>().mockResolvedValue('hash-nova-senha');
    const service = new RecuperacaoSenhaService(
      banco,
      {} as EmailService,
      { gerarHash } as unknown as SenhaService,
    );

    await service.confirmar({ token: 'token-recuperacao-valido', novaSenha: 'nova senha segura' });

    const updateUsuario = queryTx.mock.calls.find(([sql]) => /^UPDATE usuarios SET/.test(normal(sql)));
    expect(updateUsuario).toBeDefined();
    expect(normal(updateUsuario![0])).toBe(
      'UPDATE usuarios SET senha_hash = $2, troca_senha_obrigatoria = false WHERE id = $1',
    );
    expect(updateUsuario![1]).toEqual([USER_ID, 'hash-nova-senha']);
  });
});
