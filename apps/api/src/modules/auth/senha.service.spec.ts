import { createHash } from 'node:crypto';
import { createServer, type Server, type IncomingMessage, type ServerResponse } from 'node:http';
import { afterAll, beforeAll, describe, expect, it } from '@jest/globals';
import type { ConfigService } from '@nestjs/config';
import * as argon2 from 'argon2';
import type { ApiEnv } from '../../config/env.js';
import { SenhaService } from './senha.service.js';

const senha = 'Senha \u00fanica \u{1F600}';
const digest = createHash('sha1').update(senha.normalize('NFC')).digest('hex').toUpperCase();
let resposta = '';
let status = 200;
let suspenderCorpo = false;
let pedido: { url?: string; padding?: string; userAgent?: string } = {};
let servidor: Server;
let servico: SenhaService;

beforeAll(async () => {
  servidor = createServer((req: IncomingMessage, res: ServerResponse) => {
    pedido = {
      url: req.url,
      padding: req.headers['add-padding'] as string,
      userAgent: req.headers['user-agent'],
    };
    res.writeHead(status, {
      'Content-Type': 'text/plain',
      ...(status === 302 ? { Location: '/destino' } : {}),
    });
    if (suspenderCorpo) {
      res.write('A');
      return;
    }
    res.end(resposta);
  });
  await new Promise<void>((resolve) => servidor.listen(0, '127.0.0.1', resolve));
  const endereco = servidor.address();
  if (!endereco || typeof endereco === 'string') throw new Error('Servidor indisponível');
  const config = { get: () => `http://127.0.0.1:${endereco.port}` } as unknown as ConfigService<
    ApiEnv,
    true
  >;
  servico = new SenhaService(config);
});
afterAll(async () => {
  servidor.closeAllConnections();
  await new Promise<void>((resolve, reject) =>
    servidor.close((erro) => (erro ? reject(erro) : resolve())),
  );
});

describe('SenhaService', () => {
  it('consulta somente prefixo, aceita contagem zero e gera Argon2id da senha NFC', async () => {
    status = 200;
    resposta = `${digest.slice(5)}:0\r\n${'A'.repeat(35)}:3\r\n`;
    const hash = await servico.gerarHash(senha.normalize('NFD'), 'CLIENTE');
    expect(pedido).toEqual({
      url: `/range/${digest.slice(0, 5)}`,
      padding: 'true',
      userAgent: 'loja-eletronicos-api',
    });
    expect(hash).toMatch(/^\$argon2id\$v=19\$m=19456,t=2,p=1\$/);
    expect(await argon2.verify(hash, senha.normalize('NFC'))).toBe(true);
  });

  it('recusa senha vazada e valida todas as linhas antes de decidir', async () => {
    resposta = `${digest.slice(5)}:123\r\n`;
    await expect(servico.gerarHash(senha, 'CLIENTE')).rejects.toMatchObject({
      codigo: 'SENHA_VAZADA',
      status: 422,
      detail: 'Esta senha consta em uma lista de vazamentos. Escolha outra.',
    });
    resposta += 'linha inválida';
    await expect(servico.gerarHash(senha, 'CLIENTE')).rejects.toThrow('Falha ao verificar senha.');
  });

  it('aplica limites por pontos Unicode após NFC para cada papel', async () => {
    for (const [valor, papel] of [
      ['\u{1F600}'.repeat(7), 'CLIENTE'],
      ['a'.repeat(11), 'ADMINISTRADOR'],
      ['a'.repeat(65), 'OPERADOR_LOGISTICO'],
    ] as const) {
      await expect(servico.gerarHash(valor, papel)).rejects.toMatchObject({
        codigo: 'SENHA_VAZADA',
        status: 422,
        detail: `A senha deve ter entre ${papel === 'CLIENTE' ? 8 : 12} e 64 caracteres.`,
      });
    }
    resposta = `${'A'.repeat(35)}:1`;
    for (const [valor, papel] of [
      ['\u{1F600}'.repeat(8), 'CLIENTE'],
      ['a'.repeat(12), 'ADMINISTRADOR'],
      ['e\u0301'.repeat(64), 'OPERADOR_LOGISTICO'],
    ] as const) {
      await expect(servico.gerarHash(valor, papel)).resolves.toMatch(/^\$argon2id\$/);
    }
  });

  it('falha de forma genérica em respostas inválidas, redirecionamento ou erro upstream', async () => {
    for (const [codigo, corpo] of [
      [200, ''],
      [200, 'dados inválidos'],
      [302, ''],
      [503, 'detalhes sensíveis'],
    ] as const) {
      status = codigo;
      resposta = corpo;
      await expect(servico.gerarHash(senha, 'CLIENTE')).rejects.toThrow('Falha ao verificar senha.');
    }
    status = 200;
  });

  it('interrompe leitura do corpo após três segundos', async () => {
    suspenderCorpo = true;
    try {
      await expect(servico.gerarHash(senha, 'CLIENTE')).rejects.toThrow('Falha ao verificar senha.');
    } finally {
      suspenderCorpo = false;
    }
  }, 6000);
});
