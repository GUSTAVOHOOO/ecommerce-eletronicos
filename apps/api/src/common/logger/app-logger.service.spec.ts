import { describe, expect, it } from '@jest/globals';
import { Writable } from 'node:stream';
import { correlationIdStorage } from '../context/correlation-id.context.js';
import {
  criarPinoLogger,
  mascararDadosSensiveis,
  VALOR_MASCARADO,
} from './app-logger.service.js';

describe('AppLoggerService e mascaramento de segredos (D-39, RNF-SEG-15, RNF-SEG-22)', () => {
  it('mascara senhas, tokens, cookies e dados de cartão recursivamente', () => {
    const sanitizado = mascararDadosSensiveis({
      email: 'cliente.a@loja-eletronicos.local',
      senha: 'MinhaSenhaSuperSecreta123!',
      refreshToken: 'tok_secreto_123',
      headers: {
        authorization: 'Bearer eyJhbGciOiJIUzI1NiJ9',
        cookie: '__Host-acesso=abc',
      },
      cartao: {
        bandeira: 'VISA',
        ultimos4: '4242',
        numero: '4242424242424242',
        cvv: '123',
      },
    }) as Record<string, unknown>;

    expect(sanitizado.email).toBe('cliente.a@loja-eletronicos.local');
    expect(sanitizado.senha).toBe(VALOR_MASCARADO);
    expect(sanitizado.refreshToken).toBe(VALOR_MASCARADO);
    expect(sanitizado.headers).toEqual({
      authorization: VALOR_MASCARADO,
      cookie: VALOR_MASCARADO,
    });
    expect(sanitizado.cartao).toEqual({
      bandeira: 'VISA',
      ultimos4: '4242',
      numero: VALOR_MASCARADO,
      cvv: VALOR_MASCARADO,
    });
  });

  it('emite JSON estruturado com correlationId do contexto e redação do Pino', () => {
    const linhas: string[] = [];
    const destino = new Writable({
      write(chunk, _encoding, callback) {
        linhas.push(chunk.toString('utf8'));
        callback();
      },
    });

    const logger = criarPinoLogger({ nivel: 'info', destino });
    const correlationId = '123e4567-e89b-42d3-a456-426614174000';

    correlationIdStorage.run({ correlationId }, () => {
      logger.info(
        {
          senha: 'segredo-nao-pode-aparecer',
          cartao: { numero: '4242424242424242', cvv: '999', bandeira: 'VISA' },
        },
        'Evento de teste',
      );
    });

    expect(linhas).toHaveLength(1);
    const registro = JSON.parse(linhas[0] ?? '{}') as Record<string, unknown>;
    expect(registro.servico).toBe('api');
    expect(registro.nivel).toBe('info');
    expect(registro.correlationId).toBe(correlationId);
    expect(registro.senha).toBe(VALOR_MASCARADO);
    expect(linhas[0]).not.toContain('segredo-nao-pode-aparecer');
    expect(linhas[0]).not.toContain('4242424242424242');
    expect(linhas[0]).not.toContain('999');
  });
});
