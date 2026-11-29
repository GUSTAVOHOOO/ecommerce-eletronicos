import { describe, expect, it } from 'vitest';
import {
  cepSchema,
  contaSchema,
  enderecoSchema,
  senhaSchema,
} from '@/lib/schemas/conta-enderecos';

describe('validação de conta e endereços', () => {
  it('aplica limites de senha por papel e confirmação', () => {
    const senha = { senhaAtual: 'atual', novaSenha: '12345678', confirmacao: '12345678' };
    expect(senhaSchema(8).safeParse(senha).success).toBe(true);
    expect(senhaSchema(12).safeParse(senha).success).toBe(false);
    expect(senhaSchema(8).safeParse({ ...senha, confirmacao: 'diferente' }).success).toBe(false);
    expect(senhaSchema(8).safeParse({ ...senha, senhaAtual: '' }).success).toBe(false);
  });
  it('valida CEP, telefone e os campos obrigatórios de endereço', () => {
    expect(cepSchema.safeParse('01310100').success).toBe(true);
    expect(cepSchema.safeParse('01310-100').success).toBe(false);
    expect(
      contaSchema.safeParse({
        nome: 'Ana',
        telefone: '11999999999',
        consentimentoMarketing: false,
      }).success,
    ).toBe(true);
    expect(
      contaSchema.safeParse({ nome: 'Ana', telefone: '123', consentimentoMarketing: false })
        .success,
    ).toBe(false);
    const endereco = {
      apelido: 'Casa',
      destinatario: 'Ana',
      cep: '01310100',
      logradouro: 'Rua',
      numero: '1',
      complemento: '',
      bairro: 'Centro',
      cidade: 'São Paulo',
      uf: 'SP',
      padrao: false,
    };
    expect(enderecoSchema.safeParse(endereco).success).toBe(true);
    expect(enderecoSchema.safeParse({ ...endereco, uf: 'XX' }).success).toBe(false);
    expect(enderecoSchema.safeParse({ ...endereco, numero: ' ' }).success).toBe(false);
  });
});
