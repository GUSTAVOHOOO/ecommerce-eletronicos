/**
 * Leitura das operações de packages/contrato/openapi.yaml para os e2e do gate (TC-SEG-03 passo 1).
 * Não é um spec: o jest-e2e só executa arquivos `*.e2e-spec.ts`.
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
import { readFileSync } from 'node:fs';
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
