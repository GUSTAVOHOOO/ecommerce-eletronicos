import { describe, expect, it, vi } from 'vitest';
const { requisitar } = vi.hoisted(() => ({ requisitar: vi.fn() }));
vi.mock('@/lib/api', () => ({ requisitarApi: requisitar }));
import { autenticarUsuario } from '@/lib/auth';
import { loginSchema, trocaSenhaSchema } from '@/lib/schemas/auth';
import { cadastroSchema, redefinicaoSchema } from '@/lib/schemas/cadastro-recuperacao';
import { senhaSchema } from '@/lib/schemas/conta-enderecos';

const cadastro = {
  nome: 'Ana Silva',
  cpf: '52998224725',
  email: 'ana@example.com',
  telefone: '11999999999',
  consentimentoMarketing: false,
};
describe('senhas Unicode no BFF', () => {
  it('normaliza e conta pontos nos esquemas de entrada', () => {
    for (const senha of ['\u{1F600}'.repeat(64), 'e\u0301'.repeat(64)]) {
      const nfc = senha.normalize('NFC');
      expect(loginSchema.parse({ email: cadastro.email, senha }).senha).toBe(nfc);
      expect(cadastroSchema.parse({ ...cadastro, senha, confirmacao: nfc }).senha).toBe(nfc);
      expect(
        redefinicaoSchema.parse({ token: 'x'.repeat(16), novaSenha: senha, confirmacao: nfc }).novaSenha,
      ).toBe(nfc);
      expect(trocaSenhaSchema.parse({ novaSenha: senha, confirmacao: nfc }).novaSenha).toBe(nfc);
      expect(
        senhaSchema(8).parse({ senhaAtual: senha, novaSenha: senha, confirmacao: nfc }),
      ).toMatchObject({ senhaAtual: nfc, novaSenha: nfc });
    }
    const longa = '\u{1F600}'.repeat(65);
    expect(loginSchema.safeParse({ email: cadastro.email, senha: longa }).success).toBe(false);
    expect(cadastroSchema.safeParse({ ...cadastro, senha: longa, confirmacao: longa }).success).toBe(
      false,
    );
    expect(
      redefinicaoSchema.safeParse({ token: 'x'.repeat(16), novaSenha: longa, confirmacao: longa })
        .success,
    ).toBe(false);
    expect(trocaSenhaSchema.safeParse({ novaSenha: longa, confirmacao: longa }).success).toBe(false);
    expect(
      senhaSchema(8).safeParse({ senhaAtual: longa, novaSenha: longa, confirmacao: longa }).success,
    ).toBe(false);
  });
  it('envia a senha NFC ao chamar login diretamente', async () => {
    requisitar.mockRejectedValue(new Error('interceptado'));
    await expect(
      autenticarUsuario({ email: cadastro.email, senha: 'e\u0301'.repeat(64) }),
    ).rejects.toThrow('interceptado');
    expect(requisitar).toHaveBeenCalledWith(
      expect.objectContaining({ corpo: { email: cadastro.email, senha: '\u00e9'.repeat(64) } }),
    );
  });
});
