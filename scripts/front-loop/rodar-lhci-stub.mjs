#!/usr/bin/env node
/**
 * Executa Lighthouse CI (`lhci autorun`) contra o build de producao (`next start`)
 * com o stub da API + Prism ativo (127.0.0.1:4010 -> 127.0.0.1:4011), garantindo
 * que a Home (`/`) seja auditada com dados reais do catalogo (e nao `error.tsx`).
 *
 * Comportamento:
 * - Se `127.0.0.1:4010/categorias` ja responder HTTP 200, reutiliza o stub existente
 *   sem encerra-lo ao terminar.
 * - Caso contrario, sobe `apps/web/e2e/mocks/stub-api.mjs --prism`, aguarda HTTP 200
 *   e encerra toda a arvore de processos (Windows e Linux) ao final do LHCI.
 */

import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import net from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const REPO_ROOT = path.resolve(__dirname, '../..');
const WEB_DIR = path.join(REPO_ROOT, 'apps', 'web');
const STUB_SCRIPT = path.join(WEB_DIR, 'e2e', 'mocks', 'stub-api.mjs');
const BUILD_ID_PATH = path.join(WEB_DIR, '.next', 'BUILD_ID');

const HOST = '127.0.0.1';
const LHCI_PORT = Number(process.env.LHCI_PORT ?? '3100');
const PRISM_PORT = Number(process.env.PRISM_PORT ?? '4010');
const STUB_PORT = Number(process.env.STUB_API_PORT ?? '4011');
const PRISM_URL = `http://${HOST}:${PRISM_PORT}`;
const PRISM_HEALTH_URL = `${PRISM_URL}/categorias`;
const BASE_URL = `http://${HOST}:${LHCI_PORT}`;
const TIMEOUT_ESPERA_MS = 60_000;
const INTERVALO_POLL_MS = 250;

const COOKIE_SECRET_DEV =
  'dev_cookie_secret_nao_usar_em_producao_0123456789abcdef0123456789abcdef';
const BFF_PROXY_SHARED_SECRET_DEV =
  'dev_bff_proxy_secret_nao_usar_em_producao_abcdef0123456789abcdef01234567';

function aguardarMs(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function testarConexaoTcp(host, port, timeoutMs = 500) {
  return new Promise((resolve) => {
    const socket = net.createConnection({ host, port });
    let finalizado = false;
    const concluir = (conectou) => {
      if (finalizado) return;
      finalizado = true;
      socket.destroy();
      resolve(conectou);
    };
    socket.setTimeout(timeoutMs);
    socket.once('connect', () => concluir(true));
    socket.once('timeout', () => concluir(false));
    socket.once('error', () => concluir(false));
  });
}

function testarBindExclusivo(host, port) {
  return new Promise((resolve) => {
    const server = net.createServer();
    server.once('error', (erro) => {
      const codigo = erro && typeof erro === 'object' ? erro.code : undefined;
      resolve(codigo === 'EADDRINUSE' || codigo === 'EACCES');
    });
    server.once('listening', () => server.close(() => resolve(false)));
    server.listen({ host, port, exclusive: true });
  });
}

async function portaOcupada(host, port) {
  return (await testarConexaoTcp(host, port)) || testarBindExclusivo(host, port);
}

function requisicaoHttpStatus(url, timeoutMs = 2000) {
  return new Promise((resolve) => {
    let finalizado = false;
    const concluir = (status) => {
      if (finalizado) return;
      finalizado = true;
      resolve(status);
    };
    const req = http.get(url, { timeout: timeoutMs }, (res) => {
      res.resume();
      concluir(res.statusCode ?? null);
    });
    req.once('timeout', () => {
      req.destroy();
      concluir(null);
    });
    req.once('error', () => concluir(null));
  });
}

async function aguardarHttp200(url, { timeoutMs, processoMonitorado, nomeProcesso }) {
  const limite = Date.now() + timeoutMs;
  while (Date.now() < limite) {
    if (processoMonitorado && processoMonitorado.exitCode !== null) {
      throw new Error(`${nomeProcesso} encerrou antes de ficar pronto (exit code ${processoMonitorado.exitCode}).`);
    }
    if ((await requisicaoHttpStatus(url)) === 200) return;
    await aguardarMs(INTERVALO_POLL_MS);
  }
  throw new Error(`Tempo esgotado (${timeoutMs / 1000}s) aguardando HTTP 200 em ${url}.`);
}

async function aguardarPortasLivres(portas, timeoutMs = 5000) {
  const limite = Date.now() + timeoutMs;
  while (Date.now() < limite) {
    let algumaOcupada = false;
    for (const porta of portas) {
      if (await portaOcupada(HOST, porta)) {
        algumaOcupada = true;
        break;
      }
    }
    if (!algumaOcupada) return;
    await aguardarMs(150);
  }
}

function resolverComandoPnpm(args) {
  const npmExecPath = process.env.npm_execpath;
  if (npmExecPath && /\.(c?m?js)$/i.test(npmExecPath) && fs.existsSync(npmExecPath)) {
    return { command: process.execPath, args: [npmExecPath, ...args] };
  }
  if (process.platform === 'win32') {
    return { command: process.env.ComSpec || 'cmd.exe', args: ['/d', '/s', '/c', 'pnpm.cmd', ...args] };
  }
  return { command: 'pnpm', args };
}

function encerrarArvoreProcesso(child) {
  if (!child || !child.pid || child.exitCode !== null) return;
  if (process.platform === 'win32') {
    try {
      spawnSync('taskkill', ['/PID', String(child.pid), '/T', '/F'], {
        stdio: 'ignore',
        windowsHide: true,
      });
    } catch {
      // Processo pode ja ter encerrado.
    }
    return;
  }
  try {
    process.kill(-child.pid, 'SIGTERM');
  } catch {
    try {
      child.kill('SIGTERM');
    } catch {
      // Processo pode ja ter encerrado.
    }
  }
}

async function main() {
  if (!fs.existsSync(BUILD_ID_PATH)) {
    process.stderr.write(
      '[lhci:stub] Build de producao ausente (apps/web/.next/BUILD_ID). Execute "pnpm --filter web build" antes.\n',
    );
    process.exit(1);
  }

  if (await portaOcupada(HOST, LHCI_PORT)) {
    process.stderr.write(
      `[lhci:stub] A porta ${LHCI_PORT} (${BASE_URL}) ja esta ocupada. Nenhum processo foi encerrado.\n`,
    );
    process.exit(1);
  }

  const reutilizandoStub = (await requisicaoHttpStatus(PRISM_HEALTH_URL)) === 200;
  if (!reutilizandoStub) {
    const conflitos = [];
    if (await portaOcupada(HOST, PRISM_PORT)) conflitos.push(String(PRISM_PORT));
    if (await portaOcupada(HOST, STUB_PORT)) conflitos.push(String(STUB_PORT));
    if (conflitos.length > 0) {
      process.stderr.write(
        `[lhci:stub] Porta(s) do stub/Prism ja ocupada(s): ${conflitos.join(', ')}, mas ${PRISM_HEALTH_URL} nao respondeu HTTP 200.\n`,
      );
      process.exit(1);
    }
  }

  let procStub = null;
  let procLhci = null;
  let limpezaFeita = false;

  const limparProcessos = () => {
    if (limpezaFeita) return;
    limpezaFeita = true;
    encerrarArvoreProcesso(procLhci);
    if (procStub) encerrarArvoreProcesso(procStub);
  };

  const aoSinal = (sinal) => {
    process.stderr.write(`\n[lhci:stub] Recebido ${sinal}. Encerrando processos iniciados...\n`);
    limparProcessos();
    process.exit(130);
  };

  process.on('SIGINT', () => aoSinal('SIGINT'));
  process.on('SIGTERM', () => aoSinal('SIGTERM'));
  process.on('SIGHUP', () => aoSinal('SIGHUP'));
  if (process.platform === 'win32') process.on('SIGBREAK', () => aoSinal('SIGBREAK'));
  process.on('exit', () => limparProcessos());

  let exitCode = 1;
  try {
    if (reutilizandoStub) {
      process.stdout.write(
        `[lhci:stub] Reutilizando stub+Prism ja ativo em ${PRISM_HEALTH_URL} (nao sera encerrado ao sair).\n`,
      );
    } else {
      process.stdout.write(`[lhci:stub] Subindo stub da API (:${STUB_PORT}) + Prism (:${PRISM_PORT})...\n`);
      procStub = spawn(process.execPath, [STUB_SCRIPT, '--prism'], {
        cwd: WEB_DIR,
        env: {
          ...process.env,
          STUB_API_HOST: HOST,
          STUB_API_PORT: String(STUB_PORT),
          PRISM_HOST: HOST,
          PRISM_PORT: String(PRISM_PORT),
        },
        stdio: 'inherit',
        detached: process.platform !== 'win32',
        windowsHide: true,
      });

      await aguardarHttp200(PRISM_HEALTH_URL, {
        timeoutMs: TIMEOUT_ESPERA_MS,
        processoMonitorado: procStub,
        nomeProcesso: 'stub-api --prism',
      });
      process.stdout.write(`[lhci:stub] Stub+Prism pronto em ${PRISM_HEALTH_URL}.\n`);
    }

    const { command, args } = resolverComandoPnpm(['exec', 'lhci', 'autorun', ...process.argv.slice(2)]);
    const envLhci = {
      ...process.env,
      LHCI_PORT: String(LHCI_PORT),
      API_BASE_URL: PRISM_URL,
      APP_BASE_URL: BASE_URL,
      COOKIE_SECRET: process.env.COOKIE_SECRET ?? COOKIE_SECRET_DEV,
      BFF_PROXY_SHARED_SECRET: process.env.BFF_PROXY_SHARED_SECRET ?? BFF_PROXY_SHARED_SECRET_DEV,
      SSE_MOCK_ENABLED: 'false',
      NEXT_PUBLIC_APP_NAME: process.env.NEXT_PUBLIC_APP_NAME ?? 'Loja de Eletrônicos',
    };

    exitCode = await new Promise((resolve, reject) => {
      procLhci = spawn(command, args, {
        cwd: WEB_DIR,
        env: envLhci,
        stdio: 'inherit',
        detached: process.platform !== 'win32',
        windowsHide: true,
      });
      procLhci.once('error', reject);
      procLhci.once('exit', (code, signal) => resolve(code ?? (signal ? 1 : 0)));
    });
  } catch (erro) {
    process.stderr.write(`[lhci:stub] Falha: ${erro instanceof Error ? erro.message : String(erro)}\n`);
    exitCode = 1;
  } finally {
    limparProcessos();
    const portasVerificar = reutilizandoStub ? [LHCI_PORT] : [LHCI_PORT, PRISM_PORT, STUB_PORT];
    await aguardarPortasLivres(portasVerificar);
  }

  process.exit(exitCode);
}

void main();
