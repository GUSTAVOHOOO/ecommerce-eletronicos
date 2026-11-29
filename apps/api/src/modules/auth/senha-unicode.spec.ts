import { afterEach, describe, expect, it, jest } from '@jest/globals';
import * as argon2 from 'argon2';
import { SenhaService } from './senha.service.js';

afterEach(() => {
  jest.restoreAllMocks();
});
describe('SenhaService Unicode', () => {
  it('gera hash NFC para o limite e preserva SENHA_VAZADA para tamanho inv\u00e1lido', async () => {
    jest.spyOn(globalThis, 'fetch').mockImplementation(async () => new Response(`${'A'.repeat(35)}:0`));
    const servico = new SenhaService({ get: () => 'https://example.com' } as never);
    for (const senha of ['\u{1F600}'.repeat(64), 'e\u0301'.repeat(64)]) {
      const hash = await servico.gerarHash(senha, 'ADMINISTRADOR');
      expect(await argon2.verify(hash, senha.normalize('NFC'))).toBe(true);
    }
    await expect(servico.gerarHash('\u{1F600}'.repeat(65), 'CLIENTE')).rejects.toMatchObject({
      codigo: 'SENHA_VAZADA',
      status: 422,
    });
    await expect(servico.gerarHash('e\u0301'.repeat(11), 'ADMINISTRADOR')).rejects.toMatchObject({
      codigo: 'SENHA_VAZADA',
      status: 422,
    });
  });
});
