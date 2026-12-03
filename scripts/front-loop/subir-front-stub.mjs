#!/usr/bin/env node
/**
 * Sobe o front-end (`apps/web`) em modo de producao conectado ao stub+Prism local
 * em um unico comando multiplataforma (Windows/Linux), sem dependencias externas.
 *
 * Uso:
 *   pnpm --filter web run front:stub
 *   pnpm --filter web run front:stub -- --porta 3200
 *   pnpm --filter web run front:stub -- --build
 *   node scripts/front-loop/subir-front-stub.mjs --porta 3200 --build
 */

import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import net from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { criarEstadoInicialMarco1 } from '../../apps/web/e2e/mocks/fixtures-marco1.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const REPO_ROOT = path.resolve(__dirname, '../..');
const WEB_DIR = path.join(REPO_ROOT, 'apps', 'web');
const BUILD_ID_PATH = path.join(WEB_DIR, '.next', 'BUILD_ID');

const HOST = '127.0.0.1';
const PORTA_PADRAO = 3000;
const PRISM_PORT = 4010;
const STUB_PORT = 4011;
const PRISM_URL = `http://${HOST}:${PRISM_PORT}`;
const PRISM_HEALTH_URL = `${PRISM_URL}/categorias`;
const TIMEOUT_ESPERA_MS = 60_000;
const INTERVALO_POLL_MS = 300;

// Mesmos valores de desenvolvimento definidos em apps/web/playwright.config.ts.
const COOKIE_SECRET_DEV =
  'dev_cookie_secret_nao_usar_em_producao_0123456789abcdef0123456789abcdef';
const BFF_PROXY_SHARED_SECRET_DEV =
  'dev_bff_proxy_secret_nao_usar_em_producao_abcdef0123456789abcdef01234567';
const APP_NAME_PADRAO = 'Loja de Eletrônicos';

const ROTAS_PRINCIPAIS = [
  '/',
  '/busca?q=a',
  '/categorias/informatica',
  '/produtos/notebook-eletronico-pro-14-16gb',
  '/comparar',
  '/login',
  '/cadastro',
  '/recuperar-senha',
  '/verificar-email',
  '/conta',
  '/enderecos',
];

function imprimirUso() {
  process.stdout.write(
    [
      'Uso: pnpm --filter web run front:stub -- [--porta N] [--build]',
      '',
      'Opcoes:',
      `  --porta N, --porta=N   Porta HTTP do Next.js (padrao: ${PORTA_PADRAO})`,
      '  --build                Forca novo build mesmo se apps/web/.next/BUILD_ID ja existir',
      '  --help, -h             Exibe esta ajuda',
      '',
    ].join('\n'),
  );
}

function parseArgs(argv) {
  let porta = PORTA_PADRAO;
  let forcarBuild = false;

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--') {
      continue;
    }
    if (arg === '--help' || arg === '-h') {
      imprimirUso();
      process.exit(0);
    }
    if (arg === '--build') {
      forcarBuild = true;
      continue;
    }
    if (arg === '--porta' || arg === '-p') {
      const valor = argv[i + 1];
      if (!valor || valor.startsWith('-')) {
        throw new Error(`Flag ${arg} exige um numero de porta valido (ex.: --porta 3200).`);
      }
      i += 1;
      porta = validarPorta(valor);
      continue;
    }
    if (arg.startsWith('--porta=')) {
      porta = validarPorta(arg.slice('--porta='.length));
      continue;
    }
    throw new Error(`Argumento desconhecido: ${arg}. Use --help para ver as opcoes.`);
  }

  return { porta, forcarBuild };
}

function validarPorta(valorRaw) {
  if (!/^\d+$/.test(valorRaw)) {
    throw new Error(`Porta invalida: "${valorRaw}". Informe um numero inteiro entre 1 e 65535.`);
  }
  const numero = Number(valorRaw);
  if (!Number.isInteger(numero) || numero < 1 || numero > 65535) {
    throw new Error(`Porta fora da faixa permitida: ${numero}. Use entre 1 e 65535.`);
  }
  return numero;
}

function obterCredenciaisClienteA() {
  try {
    const estado = criarEstadoInicialMarco1();
    const clienteA = estado.usuarios.find((u) => u.email === 'cliente.a@loja-eletronicos.local');
    if (clienteA) {
      return {
        nome: clienteA.nome,
        email: clienteA.email,
        senha: clienteA.senha,
      };
    }
  } catch {
    // Fallback deterministico caso a leitura da fixture falhe.
  }
  return {
    nome: 'Ana Oliveira',
    email: 'cliente.a@loja-eletronicos.local',
    senha: 'ClienteADev2026!',
  };
}

function testarConexaoTcp(host, port, timeoutMs = 600) {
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
    server.once('listening', () => {
      server.close(() => resolve(false));
    });
    server.listen({ host, port, exclusive: true });
  });
}

async function portaOcupada(host, port) {
  if (await testarConexaoTcp(host, port)) {
    return true;
  }
  return testarBindExclusivo(host, port);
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

function aguardarMs(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function aguardarHttp200(url, { timeoutMs, processoMonitorado, nomeProcesso }) {
  const limite = Date.now() + timeoutMs;
  while (Date.now() < limite) {
    if (processoMonitorado && processoMonitorado.exitCode !== null) {
      throw new Error(
        `${nomeProcesso} encerrou antes de ficar pronto (exit code ${processoMonitorado.exitCode}).`,
      );
    }
    const status = await requisicaoHttpStatus(url);
    if (status === 200) {
      return;
    }
    await aguardarMs(INTERVALO_POLL_MS);
  }
  throw new Error(`Tempo esgotado (${timeoutMs / 1000}s) aguardando HTTP 200 em ${url}.`);
}

function resolverComandoPnpm(args) {
  const npmExecPath = process.env.npm_execpath;
  if (npmExecPath && /\.(c?m?js)$/i.test(npmExecPath) && fs.existsSync(npmExecPath)) {
    return {
      command: process.execPath,
      args: [npmExecPath, ...args],
      shell: false,
    };
  }
  if (process.platform === 'win32') {
    return {
      command: process.env.ComSpec || 'cmd.exe',
      args: ['/d', '/s', '/c', 'pnpm.cmd', ...args],
      shell: false,
    };
  }
  return {
    command: 'pnpm',
    args,
    shell: false,
  };
}

function spawnPnpmWeb(args, { env, stdio }) {
  const { command, args: fullArgs, shell } = resolverComandoPnpm(args);
  return spawn(command, fullArgs, {
    cwd: WEB_DIR,
    env,
    stdio,
    shell,
    detached: process.platform !== 'win32',
    windowsHide: true,
  });
}

function executarBuildSincrono(env) {
  const { command, args: fullArgs, shell } = resolverComandoPnpm(['build']);
  return spawnSync(command, fullArgs, {
    cwd: WEB_DIR,
    env,
    stdio: 'inherit',
    shell,
  });
}

function encerrarArvoreProcesso(child) {
  if (!child || !child.pid || child.exitCode !== null) {
    return;
  }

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

function encaminharSaidaComPrefixo(stream, destino, prefixo) {
  if (!stream) return;
  let resto = '';
  stream.setEncoding('utf8');
  stream.on('data', (chunk) => {
    const linhas = (resto + chunk).split(/\r?\n/);
    resto = linhas.pop() ?? '';
    for (const linha of linhas) {
      destino.write(`${prefixo} ${linha}\n`);
    }
  });
  stream.on('end', () => {
    if (resto.length > 0) {
      destino.write(`${prefixo} ${resto}\n`);
      resto = '';
    }
  });
}

function imprimirResumo({ porta, reutilizandoStub }) {
  const baseUrl = `http://${HOST}:${porta}`;
  const clienteA = obterCredenciaisClienteA();
  const modoStub = reutilizandoStub
    ? `reutilizando instancia existente em ${PRISM_URL} (nao sera encerrada ao sair)`
    : `iniciado neste terminal em ${PRISM_URL} (stub :${STUB_PORT} + Prism :${PRISM_PORT})`;

  const linhas = [
    '',
    '========================================================================',
    `[front:stub] Front-end pronto em ${baseUrl}`,
    `[front:stub] Stub da API: ${modoStub}`,
    '------------------------------------------------------------------------',
    'Paginas principais:',
    ...ROTAS_PRINCIPAIS.map((rota) => `  - ${baseUrl}${rota}`),
    '------------------------------------------------------------------------',
    'Login de teste do stub (cliente.a):',
    `  Nome:  ${clienteA.nome}`,
    `  Email: ${clienteA.email}`,
    `  Senha: ${clienteA.senha}`,
    '------------------------------------------------------------------------',
    'Dar baixa em pagamento PIX/boleto no stub (em outro terminal):',
    '  pnpm --filter web run pagamento:baixa -- #100001   (aceita numero, link ou PIX copia e cola)',
    '------------------------------------------------------------------------',
    'Aviso: os dados do stub sao ficticios (em memoria) e somem ao desligar.',
    'Pressione Ctrl+C para encerrar.',
    '========================================================================',
    '',
  ];

  process.stdout.write(linhas.join('\n'));
}

async function main() {
  let opcoes;
  try {
    opcoes = parseArgs(process.argv.slice(2));
  } catch (erro) {
    process.stderr.write(`[front:stub] Erro: ${erro.message}\n`);
    process.exit(1);
  }

  const { porta, forcarBuild } = opcoes;
  const baseUrl = `http://${HOST}:${porta}`;

  // 1. Verifica porta alvo do Next.js antes de iniciar qualquer processo.
  if (await portaOcupada(HOST, porta)) {
    process.stderr.write(
      `[front:stub] A porta ${porta} (${baseUrl}) ja esta ocupada.\n` +
        '[front:stub] Nenhum processo foi encerrado. Encerre o servico atual ou use outra porta (ex.: pnpm --filter web run front:stub -- --porta 3200).\n',
    );
    process.exit(1);
  }

  // 2. Detecta se o stub+Prism ja responde 200 em :4010/categorias; caso contrario, valida portas :4010 e :4011.
  const prismStatusInicial = await requisicaoHttpStatus(PRISM_HEALTH_URL);
  const reutilizandoStub = prismStatusInicial === 200;

  if (!reutilizandoStub) {
    const portasConflito = [];
    if (await portaOcupada(HOST, PRISM_PORT)) {
      portasConflito.push(String(PRISM_PORT));
    }
    if (await portaOcupada(HOST, STUB_PORT)) {
      portasConflito.push(String(STUB_PORT));
    }

    if (portasConflito.length > 0) {
      process.stderr.write(
        `[front:stub] Porta(s) do stub/Prism ja ocupada(s): ${portasConflito.join(', ')}, mas ${PRISM_HEALTH_URL} nao respondeu HTTP 200.\n` +
          '[front:stub] Nenhum processo foi encerrado. Libere a(s) porta(s) e tente novamente.\n',
      );
      process.exit(1);
    }
  }

  const processosFilhos = [];
  let encerrando = false;
  let limpezaFeita = false;

  const limparProcessos = () => {
    if (limpezaFeita) return;
    limpezaFeita = true;
    for (const filho of processosFilhos) {
      encerrarArvoreProcesso(filho);
    }
  };

  const encerrarComSinal = (sinal) => {
    if (encerrando) return;
    encerrando = true;
    process.stdout.write(`\n[front:stub] Recebido ${sinal}. Encerrando processos iniciados...\n`);
    limparProcessos();
    process.exit(0);
  };

  process.on('SIGINT', () => encerrarComSinal('SIGINT'));
  process.on('SIGTERM', () => encerrarComSinal('SIGTERM'));
  process.on('SIGHUP', () => encerrarComSinal('SIGHUP'));
  if (process.platform === 'win32') {
    process.on('SIGBREAK', () => encerrarComSinal('SIGBREAK'));
  }
  process.on('exit', () => {
    limparProcessos();
  });

  const envStub = {
    ...process.env,
    STUB_API_HOST: HOST,
    STUB_API_PORT: String(STUB_PORT),
    PRISM_HOST: HOST,
    PRISM_PORT: String(PRISM_PORT),
  };

  const envNext = {
    ...process.env,
    NODE_ENV: 'production',
    API_BASE_URL: PRISM_URL,
    APP_BASE_URL: baseUrl,
    COOKIE_SECRET: process.env.COOKIE_SECRET ?? COOKIE_SECRET_DEV,
    BFF_PROXY_SHARED_SECRET: process.env.BFF_PROXY_SHARED_SECRET ?? BFF_PROXY_SHARED_SECRET_DEV,
    SSE_MOCK_ENABLED: 'false',
    NEXT_PUBLIC_APP_NAME: process.env.NEXT_PUBLIC_APP_NAME ?? APP_NAME_PADRAO,
  };

  let procStub = null;

  try {
    // 3. Sobe ou reutiliza o stub+Prism.
    if (reutilizandoStub) {
      process.stdout.write(
        `[front:stub] Stub+Prism ja respondendo 200 em ${PRISM_HEALTH_URL}; reutilizando instancia existente.\n`,
      );
    } else {
      process.stdout.write('[front:stub] Subindo stub da API + Prism (e2e:stub)...\n');
      procStub = spawnPnpmWeb(['run', 'e2e:stub'], {
        env: envStub,
        stdio: ['ignore', 'pipe', 'pipe'],
      });
      processosFilhos.push(procStub);
      encaminharSaidaComPrefixo(procStub.stdout, process.stdout, '[stub]');
      encaminharSaidaComPrefixo(procStub.stderr, process.stderr, '[stub]');

      await aguardarHttp200(PRISM_HEALTH_URL, {
        timeoutMs: TIMEOUT_ESPERA_MS,
        processoMonitorado: procStub,
        nomeProcesso: 'e2e:stub',
      });
      process.stdout.write(`[front:stub] Stub+Prism pronto em ${PRISM_HEALTH_URL}.\n`);
    }

    // 4. Executa build apenas se faltar apps/web/.next/BUILD_ID ou se --build foi passado.
    const buildExiste = fs.existsSync(BUILD_ID_PATH);
    if (forcarBuild || !buildExiste) {
      const motivo = forcarBuild
        ? 'flag --build informada'
        : 'apps/web/.next/BUILD_ID ausente';
      process.stdout.write(`[front:stub] Executando pnpm build (${motivo})...\n`);
      const resultadoBuild = executarBuildSincrono(envNext);
      if (resultadoBuild.error) {
        throw resultadoBuild.error;
      }
      if ((resultadoBuild.status ?? 1) !== 0) {
        throw new Error(`pnpm build falhou com codigo ${resultadoBuild.status ?? 1}.`);
      }
      process.stdout.write('[front:stub] Build de producao concluido.\n');
    } else {
      process.stdout.write(
        '[front:stub] Build existente detectado (apps/web/.next/BUILD_ID). Use --build para reconstruir.\n',
      );
    }

    // 5. Sobe next start na porta solicitada e aguarda a Home responder 200.
    process.stdout.write(`[front:stub] Subindo Next.js em producao (${baseUrl})...\n`);
    const procNext = spawnPnpmWeb(['start', '-p', String(porta), '-H', HOST], {
      env: envNext,
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    processosFilhos.push(procNext);
    encaminharSaidaComPrefixo(procNext.stdout, process.stdout, '[next]');
    encaminharSaidaComPrefixo(procNext.stderr, process.stderr, '[next]');

    await aguardarHttp200(`${baseUrl}/`, {
      timeoutMs: TIMEOUT_ESPERA_MS,
      processoMonitorado: procNext,
      nomeProcesso: 'next start',
    });

    imprimirResumo({ porta, reutilizandoStub });

    // Monitora encerramento inesperado de qualquer processo iniciado por este script.
    const monitorarSaidaInesperada = (nome, proc) => {
      if (!proc) return;
      proc.on('exit', (codigo, sinal) => {
        if (encerrando) return;
        encerrando = true;
        process.stderr.write(
          `\n[front:stub] ${nome} encerrou inesperadamente (codigo=${codigo ?? 'null'}, sinal=${sinal ?? 'null'}). Encerrando...\n`,
        );
        limparProcessos();
        process.exit(codigo && codigo !== 0 ? codigo : 1);
      });
    };

    monitorarSaidaInesperada('e2e:stub', procStub);
    monitorarSaidaInesperada('next start', procNext);
  } catch (erro) {
    encerrando = true;
    process.stderr.write(`[front:stub] Falha: ${erro instanceof Error ? erro.message : String(erro)}\n`);
    limparProcessos();
    process.exit(1);
  }
}

void main();
