import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { prepararAmbiente } from './preparar-ambiente.mjs';

test('preparação concorrente cria apenas os arquivos ausentes', async () => {
  const raiz = await mkdtemp(join(tmpdir(), 'ambiente-'));
  try {
    for (const app of ['api', 'web']) {
      await mkdir(join(raiz, 'apps', app), { recursive: true });
      await writeFile(join(raiz, 'apps', app, '.env.example'), `exemplo-${app}`);
    }
    await writeFile(join(raiz, 'apps/api/.env'), 'existente');
    await Promise.all(Array.from({ length: 20 }, () => prepararAmbiente(raiz)));
    assert.equal(await readFile(join(raiz, 'apps/api/.env'), 'utf8'), 'existente');
    assert.equal(await readFile(join(raiz, 'apps/web/.env'), 'utf8'), 'exemplo-web');
  } finally {
    await rm(raiz, { recursive: true, force: true });
  }
});

function executarEspera(url) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [fileURLToPath(new URL('./aguardar-banco.mjs', import.meta.url))], {
      env: { ...process.env, DATABASE_URL_MIGRATIONS: url },
    });
    let saida = '';
    child.stdout.on('data', (data) => { saida += data; });
    child.stderr.on('data', (data) => { saida += data; });
    child.on('error', reject);
    child.on('close', (codigo) => resolve({ codigo, saida }));
  });
}

test('URL inválida falha sem revelar seu conteúdo', async () => {
  const resultado = await executarEspera('segredo-invalido');
  assert.equal(resultado.codigo, 1);
  assert.match(resultado.saida, /inválida/);
  assert.doesNotMatch(resultado.saida, /segredo-invalido/);
});

test('erro de autenticação do servidor é sanitizado', async () => {
  const servidor = createServer((socket) => {
    socket.once('data', () => {
      const payload = Buffer.from('SFATAL\0C28P01\0Msenha secreta\0\0');
      const cabecalho = Buffer.alloc(5);
      cabecalho.write('E');
      cabecalho.writeInt32BE(payload.length + 4, 1);
      socket.end(Buffer.concat([cabecalho, payload]));
    });
  });
  await new Promise((resolve) => servidor.listen(0, '127.0.0.1', resolve));
  try {
    const { port } = servidor.address();
    const resultado = await executarEspera(`postgresql://usuario:segredo@127.0.0.1:${port}/teste`);
    assert.equal(resultado.codigo, 1);
    assert.match(resultado.saida, /autenticar/);
    assert.doesNotMatch(resultado.saida, /segredo|127\.0\.0\.1/);
  } finally {
    await new Promise((resolve) => servidor.close(resolve));
  }
});

test('servidor que não responde respeita o prazo', { timeout: 35_000 }, async () => {
  const sockets = new Set();
  const servidor = createServer((socket) => {
    sockets.add(socket);
    socket.on('close', () => sockets.delete(socket));
  });
  await new Promise((resolve) => servidor.listen(0, '127.0.0.1', resolve));
  try {
    const { port } = servidor.address();
    const inicio = Date.now();
    const resultado = await executarEspera(`postgresql://usuario:segredo@127.0.0.1:${port}/teste`);
    assert.equal(resultado.codigo, 1);
    assert.match(resultado.saida, /prazo/);
    assert.doesNotMatch(resultado.saida, /segredo|127\.0\.0\.1/);
    assert.ok(Date.now() - inicio < 34_000);
  } finally {
    for (const socket of sockets) socket.destroy();
    await new Promise((resolve) => servidor.close(resolve));
  }
});
