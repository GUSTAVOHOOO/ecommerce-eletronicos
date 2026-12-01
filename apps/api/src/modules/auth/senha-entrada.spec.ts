import { describe, expect, it, jest } from '@jest/globals';
import { AuthController } from './auth.controller.js';
import { CadastroController } from './cadastro.controller.js';
import { RecuperacaoSenhaController } from './recuperacao-senha.controller.js';
import { ContaController } from '../conta/conta.controller.js';

const cadastro = {
  nome: 'Ana Silva',
  cpf: '52998224725',
  email: 'ana@example.com',
  telefone: '11999999999',
  consentimentoMarketing: false,
};

describe('entradas de senha Unicode', () => {
  it('aceita at\u00e9 64 pontos ap\u00f3s NFC nos controladores e rejeita 65 com o c\u00f3digo de entrada', () => {
    const login = new AuthController({ login: jest.fn() } as never);
    const registro = new CadastroController({ cadastrar: jest.fn() } as never);
    const recuperacao = new RecuperacaoSenhaController({ confirmar: jest.fn() } as never);
    const conta = new ContaController({ alterarSenha: jest.fn() } as never);
    const chamadas = (senha: string) => [
      () => login.login({ email: cadastro.email, senha }),
      () => registro.cadastrar({ ...cadastro, senha }),
      () => recuperacao.confirmar({ token: 'x'.repeat(16), novaSenha: senha }),
      () => conta.alterarSenha({} as never, { senhaAtual: senha, novaSenha: senha }),
    ];
    for (const senha of ['\u{1F600}'.repeat(64), 'e\u0301'.repeat(64)]) {
      for (const chamada of chamadas(senha)) expect(chamada).not.toThrow();
    }
    for (const chamada of chamadas('\u{1F600}'.repeat(65))) {
      try {
        chamada();
        throw new Error('Deveria rejeitar');
      } catch (erro) {
        expect(erro).toMatchObject({ codigo: 'VALIDACAO_ENTRADA', status: 400 });
      }
    }
    expect(() => login.login({ email: cadastro.email, senha: '' })).toThrow();
    expect(() => registro.cadastrar({ ...cadastro, senha: '\u{1F600}'.repeat(7) })).toThrow();
  });
});
