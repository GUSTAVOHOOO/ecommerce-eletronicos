import { createRequire } from 'node:module';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { setTimeout as esperar } from 'node:timers/promises';

const raiz = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const requireApi = createRequire(resolve(raiz, 'apps/api/package.json'));
const { config } = requireApi('dotenv');
const { Client } = requireApi('pg');
config({ path: resolve(raiz, 'apps/api/.env'), quiet: true });

const url = process.env.DATABASE_URL_MIGRATIONS;
try {
  const parsed = new URL(url);
  if (!['postgres:', 'postgresql:'].includes(parsed.protocol) || !parsed.hostname || !parsed.username || !parsed.pathname || parsed.pathname === '/') throw new Error();
} catch {
  console.error('DATABASE_URL_MIGRATIONS ausente ou inválida.');
  process.exit(1);
}

const prazo = Date.now() + 30_000;
const limite = setTimeout(() => {
  console.error('Não foi possível conectar ao banco de migrações dentro do prazo. Verifique a configuração e a disponibilidade.');
  process.exit(1);
}, 30_000);

while (Date.now() < prazo) {
  let client;
  try {
    client = new Client({ connectionString: url, connectionTimeoutMillis: 2_000 });
    await client.connect();
    await client.end();
    clearTimeout(limite);
    process.exit(0);
  } catch (erro) {
    if (client) await client.end().catch(() => {});
    else {
      clearTimeout(limite);
      console.error('DATABASE_URL_MIGRATIONS ausente ou inválida.');
      process.exit(1);
    }
    if (typeof erro.code === 'string' && (erro.code.startsWith('28') || erro.code === '3D000')) {
      clearTimeout(limite);
      console.error('Não foi possível autenticar ou acessar o banco de migrações. Verifique DATABASE_URL_MIGRATIONS.');
      process.exit(1);
    }
    await esperar(Math.min(1_000, Math.max(0, prazo - Date.now())));
  }
}
clearTimeout(limite);
console.error('Não foi possível conectar ao banco de migrações dentro do prazo. Verifique a configuração e a disponibilidade.');
process.exit(1);
