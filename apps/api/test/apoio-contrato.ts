/**
 * Leitura das operações de packages/contrato/openapi.yaml para os e2e do gate (TC-SEG-03 passo 1).
 * Não é um spec: o jest-e2e só executa arquivos `*.e2e-spec.ts`. No fim, os apoios do gate do Marco 4 (X8):
 * stubs do ViaCEP e da lista de senhas vazadas, gerador de CPF e a checagem de Problem Details.
 *
 * Por que um leitor de linhas e não um parser YAML: `apps/api` não declara `yaml` nem `js-yaml`
 * (eles só existem em node_modules/.pnpm como dependências transitivas de outras ferramentas, sem
 * tipos e fora da resolução estrita do pnpm), e a tarefa proíbe instalar dependências. O
 * `@loja/contrato` só exporta tipos (openapi-typescript), sem lista de operações em tempo de execução.
 *
 * O trecho `paths:` do contrato segue um leiaute fixo: caminho com 2 espaços, método com 4, campos
 * da operação com 6, itens de `x-papeis` com 8 e, sob `requestBody:` > `content:`, o tipo de mídia com 10.
 * Para que uma reformatação falhe alto em vez de encolher a cobertura, `lerOperacoes` confere que
 * cada operação tem `operationId` e `x-papeis` e que o total bate com as ocorrências de `operationId:`
 * dentro de `paths:`.
 */
import { createHash, randomInt } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const CAMINHO_CONTRATO = join(
  resolve(dirname(fileURLToPath(import.meta.url)), '../../..'),
  'packages/contrato/openapi.yaml',
);

export type MetodoHttp = 'get' | 'post' | 'put' | 'patch' | 'delete';

export interface OperacaoContrato {
  operationId: string;
  metodo: MetodoHttp;
  /** Caminho do contrato, sem o prefixo /v1 (ex.: /admin/pedidos/{pedidoId}). */
  caminho: string;
  /** Valores de `x-papeis` em minúsculas, como no contrato (cliente, administrador, operador_logistico). */
  papeis: string[];
  /** Tipos de mídia do `requestBody` (ex.: application/json, multipart/form-data); vazio se a operação não tem corpo. */
  corpo: string[];
}

export function lerOperacoes(caminhoArquivo: string = CAMINHO_CONTRATO): OperacaoContrato[] {
  const linhas = readFileSync(caminhoArquivo, 'utf8').split(/\r?\n/);
  const inicio = linhas.findIndex((linha) => linha === 'paths:');
  if (inicio < 0) throw new Error('openapi.yaml sem a chave raiz "paths:"');

  const operacoes: Array<Partial<OperacaoContrato> & { metodo: MetodoHttp; caminho: string; corpo: string[] }> = [];
  let caminho: string | undefined;
  let atual: (typeof operacoes)[number] | undefined;
  let emPapeis = false;
  let emCorpo = false;
  let idsNoTrecho = 0;
  let corposNoTrecho = 0;

  for (const linha of linhas.slice(inicio + 1)) {
    if (/^\S/.test(linha)) break; // próxima chave raiz (components:)
    if (/^ {6}operationId:/.test(linha)) idsNoTrecho++;
    if (/^ {6}requestBody:/.test(linha)) corposNoTrecho++;
    let m: RegExpExecArray | null;
    if ((m = /^ {2}(\/\S*):\s*$/.exec(linha))) {
      caminho = m[1];
      atual = undefined;
      emPapeis = false;
    } else if ((m = /^ {4}(get|post|put|patch|delete):\s*$/.exec(linha))) {
      if (!caminho) throw new Error(`Método fora de um caminho: "${linha}"`);
      atual = { metodo: m[1] as MetodoHttp, caminho, corpo: [] };
      operacoes.push(atual);
      emPapeis = false;
      emCorpo = false;
    } else if (atual && (m = /^ {6}operationId:\s*(\S+)\s*$/.exec(linha))) {
      atual.operationId = m[1];
      emPapeis = false;
    } else if (atual && /^ {6}x-papeis:\s*\[\]\s*$/.test(linha)) {
      atual.papeis = [];
      emPapeis = false;
    } else if (atual && /^ {6}x-papeis:\s*$/.test(linha)) {
      atual.papeis = [];
      emPapeis = true;
    } else if (atual && emPapeis && (m = /^ {8}- ([a-z_]+)\s*$/.exec(linha))) {
      atual.papeis!.push(m[1]!);
    } else if (atual && /^ {6}requestBody:\s*$/.test(linha)) {
      emPapeis = false;
      emCorpo = true;
    } else if (atual && emCorpo && (m = /^ {10}([a-z]+\/[a-z0-9.+-]+):\s*$/.exec(linha))) {
      atual.corpo.push(m[1]!);
    } else if (/^ {0,6}\S/.test(linha)) {
      emPapeis = false;
      emCorpo = false;
    }
  }

  const incompletas = operacoes.filter((o) => !o.operationId || !o.papeis);
  if (incompletas.length)
    throw new Error(`Operações sem operationId ou x-papeis: ${incompletas.map((o) => `${o.metodo} ${o.caminho}`).join(', ')}`);
  if (operacoes.length !== idsNoTrecho)
    throw new Error(`Leitor achou ${operacoes.length} operações, mas há ${idsNoTrecho} "operationId:" em paths`);
  const comCorpo = operacoes.filter((o) => o.corpo.length > 0).length;
  if (comCorpo !== corposNoTrecho)
    throw new Error(`Leitor achou tipo de mídia em ${comCorpo} corpos, mas há ${corposNoTrecho} "requestBody:" em paths`);
  return operacoes as OperacaoContrato[];
}

// ---------------------------------------------------------------- Gate do Marco 4 (X8)

/** CPF com dígitos verificadores válidos (o cadastro recusa CPF inválido com 400). */
export function gerarCpf(): string {
  const base = Array.from({ length: 9 }, () => randomInt(10));
  if (new Set(base).size === 1) base[0] = (base[0]! + 1) % 10;
  const digito = (numeros: number[]) => {
    const soma = numeros.reduce((total, n, i) => total + n * (numeros.length + 1 - i), 0);
    const resto = (soma * 10) % 11;
    return resto === 10 ? 0 : resto;
  };
  const primeiro = digito(base);
  return [...base, primeiro, digito([...base, primeiro])].join('');
}

/** Senha que o stub da lista de senhas vazadas aponta como vazada (422 SENHA_VAZADA). */
export const SENHA_VAZADA = 'Senha vazada do contrato 1';
/** CEP que o stub do ViaCEP dá como inexistente (404) e o que ele responde com 503. */
export const CEP_INEXISTENTE = '00000001';
export const CEP_INDISPONIVEL = '11111111';

export interface StubsExternos {
  /** Para VIACEP_BASE_URL. */
  viaCepUrl: string;
  /** Para SENHAS_VAZADAS_BASE_URL (só aceito em http fora de produção). */
  senhasUrl: string;
  encerrar(): Promise<void>;
}

/**
 * ViaCEP e lista de senhas vazadas (k-anonimato) num servidor local, para os e2e não dependerem da
 * internet. Precisa subir ANTES de `amb.iniciar()`: as URLs entram no process.env que o ConfigModule lê.
 */
export async function iniciarStubsExternos(): Promise<StubsExternos> {
  const digest = createHash('sha1').update(SENHA_VAZADA.normalize('NFC'), 'utf8').digest('hex').toUpperCase();
  const servidor = createServer((req, res) => {
    const url = req.url ?? '';
    const faixa = /^\/senhas\/range\/([0-9A-F]{5})$/.exec(url);
    if (faixa) {
      const linhas = [`${'0'.repeat(35)}:0`];
      if (faixa[1] === digest.slice(0, 5)) linhas.push(`${digest.slice(5)}:7`);
      res.setHeader('Content-Type', 'text/plain');
      res.end(linhas.join('\r\n'));
      return;
    }
    res.setHeader('Content-Type', 'application/json');
    const cep = /^\/ws\/(\d{8})\/json\/$/.exec(url)?.[1];
    if (cep === CEP_INDISPONIVEL) {
      res.statusCode = 503;
      res.end(JSON.stringify({ erro: 'temporariamente indisponível' }));
    } else if (cep === CEP_INEXISTENTE) {
      res.end(JSON.stringify({ erro: true }));
    } else if (cep) {
      res.end(
        JSON.stringify({
          cep: `${cep.slice(0, 5)}-${cep.slice(5)}`,
          logradouro: 'Rua do Contrato',
          bairro: 'Centro',
          localidade: 'Fortaleza',
          uf: 'CE',
        }),
      );
    } else {
      res.statusCode = 404;
      res.end('{}');
    }
  });
  await new Promise<void>((ok) => servidor.listen(0, '127.0.0.1', ok));
  const { port } = servidor.address() as AddressInfo;
  return {
    viaCepUrl: `http://127.0.0.1:${port}/ws`,
    senhasUrl: `http://127.0.0.1:${port}/senhas`,
    encerrar: () => new Promise<void>((ok) => servidor.close(() => ok())),
  };
}

export interface RespostaComCorpo {
  status: number;
  headers: Record<string, unknown>;
  body: unknown;
}

/**
 * Sinais de vazamento de detalhe interno num Problem Details (RNF-COM-02, RNF-SEG-24): frame de pilha,
 * caminho de arquivo com linha, erro do driver e SQL. Sensível a maiúsculas de propósito, para não casar
 * com o texto em português do `detail`.
 */
const VAZAMENTO = / at [\w$.<>]+ \(|node_modules|[\w-]+\.(?:ts|js|mjs):\d+|QueryFailedError|\bSELECT\b|\bINSERT INTO\b|\bDELETE FROM\b|\bUPDATE \w+ SET\b|duplicate key|violates|syntax error/;

function temChave(valor: unknown, chave: string): boolean {
  if (Array.isArray(valor)) return valor.some((item) => temChave(item, chave));
  if (valor === null || typeof valor !== 'object') return false;
  return Object.entries(valor).some(([k, v]) => k === chave || temChave(v, chave));
}

/**
 * Falhas do formato de erro numa resposta 4xx/5xx (vazio quando está certo): Content-Type
 * application/problem+json; type, title, detail e correlationId preenchidos; `status` igual ao HTTP;
 * correlationId igual ao cabeçalho X-Correlation-Id; nada de `stack` nem de SQL ou pilha no corpo.
 */
export function falhasProblemDetails(resposta: RespostaComCorpo): string[] {
  const falhas: string[] = [];
  const tipo = String(resposta.headers['content-type'] ?? '');
  if (!/^application\/problem\+json\b/.test(tipo)) falhas.push(`Content-Type "${tipo}"`);
  const corpo = resposta.body;
  if (corpo === null || typeof corpo !== 'object' || Array.isArray(corpo)) return [...falhas, 'corpo não é um objeto JSON'];
  const campos = corpo as Record<string, unknown>;
  for (const campo of ['type', 'title', 'detail', 'correlationId']) {
    if (typeof campos[campo] !== 'string' || campos[campo] === '') falhas.push(`sem ${campo}`);
  }
  if (campos.status !== resposta.status) falhas.push(`status ${String(campos.status)} no corpo e ${resposta.status} no HTTP`);
  if (campos.correlationId !== resposta.headers['x-correlation-id']) falhas.push('correlationId diferente do X-Correlation-Id');
  if (temChave(corpo, 'stack')) falhas.push('campo stack no corpo');
  const vazamento = VAZAMENTO.exec(JSON.stringify(corpo));
  if (vazamento) falhas.push(`detalhe interno no corpo: "${vazamento[0]}"`);
  return falhas;
}
