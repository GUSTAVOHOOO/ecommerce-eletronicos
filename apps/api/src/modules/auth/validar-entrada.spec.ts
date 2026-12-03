import { describe, expect, it } from '@jest/globals';
import { z } from 'zod';
import { ProblemaException } from '../../common/errors/problema.exception.js';
import { validarEntrada } from './validar-entrada.js';

function capturar(fn: () => unknown): ProblemaException {
  try {
    fn();
  } catch (e) {
    if (e instanceof ProblemaException) return e;
    throw e;
  }
  throw new Error('Esperava ProblemaException');
}

describe('validarEntrada (B3: mensagens pt-BR)', () => {
  it('emite mensagens de validação em pt-BR para formatos, tamanhos, chaves extras e tipos inválidos', () => {
    const schema = z.strictObject({
      email: z.email(),
      id: z.uuid(),
      nome: z.string().min(3),
      uf: z.enum(['SP', 'RJ']),
    });

    const erro = capturar(() =>
      validarEntrada(schema, {
        email: 'invalido',
        id: 'nao-uuid',
        nome: 'A',
        uf: 'XX',
        extra: 1,
      }),
    );

    expect(erro.getStatus()).toBe(400);
    expect(erro.codigo).toBe('VALIDACAO_ENTRADA');
    const porCampo = new Map(erro.erros.map((e) => [e.campo, e.mensagem]));

    expect(porCampo.get('email')).toMatch(/e-mail|inválid/i);
    expect(porCampo.get('id')).toMatch(/UUID|inválid/i);
    expect(porCampo.get('nome')).toMatch(/pequeno|caracteres|esperava/i);
    expect(porCampo.get('uf')).toMatch(/inválid|esperava/i);
    expect(erro.erros.some((e) => /chave inválida/i.test(e.mensagem))).toBe(true);

    for (const item of erro.erros) {
      expect(item.mensagem).not.toMatch(/Invalid|Too small|Unrecognized key|Expected/i);
    }
  });
});
