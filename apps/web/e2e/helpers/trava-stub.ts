import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

function resolverPortaStub(): string {
  const url = process.env.STUB_API_URL?.trim();
  if (url) {
    try {
      const { port, protocol } = new URL(url);
      return port || (protocol === 'https:' ? '443' : '80');
    } catch {
      // Ignora URL inválida e usa fallback de STUB_API_PORT ou '4011'.
    }
  }
  return process.env.STUB_API_PORT?.trim() || '4011';
}

export const CAMINHO_TRAVA_STUB = path.join(os.tmpdir(), `loja-eletronicos-stub-${resolverPortaStub()}.lock`);
export const ESPERA_MAXIMA_TRAVA_MS = 90_000;

const INTERVALO_ESPERA_MS = 25;
const ESPERA_MAXIMA_LIBERACAO_MS = 2_000;
const CODIGOS_TRANSITORIOS = new Set(['EPERM', 'EBUSY', 'EACCES']);

interface EstadoTrava {
  token: string;
  caminhoTicket: string;
  adquirida: boolean;
  cancelada: boolean;
}

const estadosAtivos = new Map<string, EstadoTrava>();
let sequenciaLocal = 0;

function codigoErro(erro: unknown): string | undefined {
  return typeof erro === 'object' && erro !== null && 'code' in erro && typeof erro.code === 'string'
    ? erro.code
    : undefined;
}

function ehTransitorio(code: string | undefined): code is string {
  return code !== undefined && CODIGOS_TRANSITORIOS.has(code);
}

const esperar = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

async function removerComRetentativa(caminho: string, limiteMs = ESPERA_MAXIMA_LIBERACAO_MS): Promise<void> {
  const inicio = Date.now();
  while (true) {
    try {
      await fs.unlink(caminho);
      return;
    } catch (erro) {
      const code = codigoErro(erro);
      if (code === 'ENOENT' || !ehTransitorio(code) || Date.now() - inicio >= limiteMs) return;
      await esperar(INTERVALO_ESPERA_MS);
    }
  }
}

async function limparSeExpirado(caminho: string, tempoMaximoMs: number): Promise<void> {
  try {
    const stats = await fs.stat(caminho);
    if (Date.now() - stats.mtimeMs > tempoMaximoMs) await removerComRetentativa(caminho, 250);
  } catch (erro) {
    const code = codigoErro(erro);
    if (code === 'ENOENT' || ehTransitorio(code)) return;
    throw erro;
  }
}

async function ehPrimeiroDaFila(dirFila: string, nomeTicket: string, tempoMaximoMs: number): Promise<boolean> {
  try {
    const primeiro = (await fs.readdir(dirFila)).filter((nome) => nome.endsWith('.ticket')).sort()[0];
    if (!primeiro || primeiro === nomeTicket) return true;
    await limparSeExpirado(path.join(dirFila, primeiro), tempoMaximoMs);
    return false;
  } catch (erro) {
    const code = codigoErro(erro);
    if (code === 'ENOENT' || ehTransitorio(code)) return false;
    throw erro;
  }
}

/**
 * Adquire trava exclusiva com fila FIFO justa para o stub HTTP (porta 4011), tolerando
 * EEXIST e erros transitórios do NTFS no Windows (EPERM, EBUSY, EACCES).
 */
export async function adquirirTravaStub(
  caminho = CAMINHO_TRAVA_STUB,
  tempoMaximoMs = ESPERA_MAXIMA_TRAVA_MS,
): Promise<void> {
  const dirFila = `${caminho}.fila`;
  await fs.mkdir(dirFila, { recursive: true });

  sequenciaLocal += 1;
  const token = `${String(Date.now()).padStart(15, '0')}-${String(process.pid).padStart(7, '0')}-${String(sequenciaLocal).padStart(4, '0')}`;
  const nomeTicket = `${token}.ticket`;
  const caminhoTicket = path.join(dirFila, nomeTicket);
  const estado: EstadoTrava = { token, caminhoTicket, adquirida: false, cancelada: false };
  estadosAtivos.set(caminho, estado);

  const inicio = Date.now();
  let ultimoCodigo = 'DESCONHECIDO';
  let ticketCriado = false;

  while (Date.now() - inicio < tempoMaximoMs) {
    if (estado.cancelada) {
      if (ticketCriado) await removerComRetentativa(caminhoTicket);
      return;
    }
    try {
      if (!ticketCriado) {
        await fs.writeFile(caminhoTicket, JSON.stringify({ pid: process.pid, token }), 'utf8');
        ticketCriado = true;
      }
      if (!(await ehPrimeiroDaFila(dirFila, nomeTicket, tempoMaximoMs))) {
        await esperar(INTERVALO_ESPERA_MS);
        continue;
      }
      await fs.writeFile(caminho, JSON.stringify({ pid: process.pid, token, criadoEm: Date.now() }), {
        encoding: 'utf8',
        flag: 'wx',
      });
      if (estado.cancelada) {
        await removerComRetentativa(caminho);
        await removerComRetentativa(caminhoTicket);
        return;
      }
      estado.adquirida = true;
      return;
    } catch (erro) {
      const code = codigoErro(erro);
      if (code === 'EEXIST') {
        ultimoCodigo = code;
        await limparSeExpirado(caminho, tempoMaximoMs);
      } else if (ehTransitorio(code)) {
        ultimoCodigo = code;
      } else {
        if (ticketCriado) await removerComRetentativa(caminhoTicket);
        estadosAtivos.delete(caminho);
        throw erro;
      }
      await esperar(INTERVALO_ESPERA_MS);
    }
  }

  if (ticketCriado) await removerComRetentativa(caminhoTicket);
  if (estadosAtivos.get(caminho) === estado) estadosAtivos.delete(caminho);
  throw new Error(`Tempo esgotado aguardando trava exclusiva do stub HTTP em "${caminho}" (último erro: ${ultimoCodigo}).`);
}

/** Libera apenas a trava adquirida por este worker e remove seu ticket da fila. */
export async function liberarTravaStub(caminho = CAMINHO_TRAVA_STUB): Promise<void> {
  const estado = estadosAtivos.get(caminho);
  if (!estado) return;

  estado.cancelada = true;
  estadosAtivos.delete(caminho);

  if (estado.adquirida) {
    try {
      const dados = JSON.parse(await fs.readFile(caminho, 'utf8')) as { token?: string };
      if (dados.token === estado.token) await removerComRetentativa(caminho);
    } catch (erro) {
      if (ehTransitorio(codigoErro(erro))) await removerComRetentativa(caminho);
    }
  }
  await removerComRetentativa(estado.caminhoTicket);
}
