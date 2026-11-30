#!/usr/bin/env node
/**
 * Orquestrador da Cadência 1 (volta rápida intra-tarefa em apps/web).
 *
 * Responsabilidades:
 * 1. Validar o manifesto feature_list.json contra feature_list.schema.json
 *    (fail-closed, sem dependências externas), garantindo no máximo 1 item
 *    em `in_progress`, coerência `status === "passed" <=> passes === true`
 *    e fronteira estrita em `apps/web/` (STACK-01, sem holdout/__screenshots__).
 * 2. Executar os verificadores rápidos da Cadência 1:
 *    - `tsc --noEmit --incremental` em apps/web/
 *    - `eslint` incremental apenas nos arquivos JS/TS alterados em apps/web/
 *    - `vitest run` em apps/web/
 *    - Sondas `*.agent.spec.ts` em apps/web/ (quando existentes ou declaradas)
 * 3. Calcular `remaining_delta` e aplicar política de parada por:
 *    - Verde (`total === 0`)
 *    - Teto de voltas (`max_rounds`, padrão 3–5)
 *    - Teto de turnos (`--max-turns`, padrão 15)
 *    - Orçamento (`--max-budget-usd`, padrão 3.00)
 *    - Estagnação de `remaining_delta` (`max_stagnant_rounds`, padrão 2)
 *
 * Códigos de saída:
 *   0 = verde (ou --validate-only válido)
 *   1 = falhas encontradas; seguro continuar próxima volta na Cadência 1
 *   2 = erro de validação de feature_list.json / argumentos / ambiente (fail-closed)
 *   3 = critério de parada atingido (teto de voltas, turnos, orçamento ou estagnação)
 */

import { spawnSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const REPO_ROOT = path.resolve(__dirname, '../..');
const WEB_DIR = path.join(REPO_ROOT, 'apps', 'web');
const DEFAULT_SCHEMA_PATH = path.join(__dirname, 'feature_list.schema.json');
const DEFAULT_FEATURE_LIST_PATH = path.join(__dirname, 'feature_list.json');
const EXAMPLE_FEATURE_LIST_PATH = path.join(__dirname, 'feature_list.exemplo.json');
const WEB_FEATURE_LIST_PATH = path.join(WEB_DIR, 'feature_list.json');

const HARD_MAX_ROUNDS = 5;
const HARD_MAX_TURNS = 15;
const HARD_MAX_BUDGET_USD = 3.0;
const DEFAULT_MAX_STAGNANT_ROUNDS = 2;
const DEFAULT_MAX_LOC = 250;
const MAX_DIAGNOSTICS = 25;

const JS_TS_EXTENSIONS = new Set([
  '.js',
  '.jsx',
  '.mjs',
  '.cjs',
  '.ts',
  '.tsx',
  '.mts',
  '.cts',
]);

const ESLINT_IGNORED_PREFIXES = [
  '.next/',
  'out/',
  'build/',
  'node_modules/',
  'playwright-report/',
  'playwright-report-holdout/',
  'test-results/',
  'test-results-holdout/',
];

const ESLINT_IGNORED_FILES = new Set(['next-env.d.ts', 'tsconfig.tsbuildinfo']);

function isIgnoredWebArtifact(relFromWeb) {
  const norm = toPosix(relFromWeb).replace(/^\.\//, '');
  if (!norm || norm.startsWith('..')) return true;
  if (norm.endsWith('.tsbuildinfo')) return true;
  for (const prefix of ESLINT_IGNORED_PREFIXES) {
    if (norm.startsWith(prefix)) return true;
  }
  return false;
}

function isTestConfigOrSetupFile(relFromWeb) {
  const norm = toPosix(relFromWeb).replace(/^\.\//, '');
  const base = path.posix.basename(norm).toLowerCase();
  if (norm.toLowerCase() === 'package.json') return true;
  if (/^vitest\.config(\.[^.]+)?$/i.test(base)) return true;
  if (/^vitest\.setup(\.[^.]+)?$/i.test(base)) return true;
  if (/^tsconfig(\.[^.]+)?\.json$/i.test(base)) return true;
  if (/^eslint\.config(\.[^.]+)?$/i.test(base)) return true;
  return false;
}

function toPosix(value) {
  return String(value).replace(/\\/g, '/');
}

function repoRelative(absPath) {
  const rel = path.relative(REPO_ROOT, absPath);
  return toPosix(rel || '.');
}

function printUsage() {
  const help = `Uso:
  node scripts/front-loop/cadencia1-check.mjs [opcoes]
  pnpm --filter web run loop:c1 [-- opcoes]
  pnpm --filter web run verify:tarefa [-- opcoes]

Opcoes:
  --feature-list <caminho>      Manifesto feature_list.json (padrao: feature_list.json se existir, senao feature_list.exemplo.json)
  --schema <caminho>            JSON Schema de validacao (padrao: scripts/front-loop/feature_list.schema.json)
  --validate-only               Valida apenas o feature_list contra o schema e invariantes (sem rodar tsc/eslint/vitest)
  --round <n>                   Numero da volta atual da Cadencia 1 (padrao: 1 ou auto-incrementado via --state-file)
  --max-rounds <n>              Teto de voltas (1..5; padrao: session_limits.max_rounds ou 5)
  --turns-used <n>              Turnos ja consumidos na sessao (padrao: 0)
  --max-turns <n>               Teto de turnos (1..15; padrao: session_limits.max_turns ou 15)
  --budget-used-usd <valor>     Orcamento ja consumido em USD (padrao: 0)
  --max-budget-usd <valor>      Teto de orcamento em USD (<= 3.00; padrao: session_limits.max_budget_usd ou 3.00)
  --previous-issues <n>         Total de pendencias da volta anterior (para calcular remaining_delta)
  --stagnant-rounds <n>         Contador atual de voltas estagnadas consecutivas
  --max-stagnant-rounds <n>     Maximo de voltas estagnadas antes de parar (padrao: session_limits.max_stagnant_rounds ou 2)
  --state-file <caminho>        Arquivo JSON opcional para persistir historico/estagnacao entre voltas
  --base-ref <git-ref>          Ref Git opcional para incluir diff no ESLint incremental, Vitest --related e calculo de LOC
  --max-loc <n>                 Teto de LOC da tarefa em apps/web (padrao: max_loc da feature in_progress em apps/web/feature_list.json, senao 250)
  --eslint-all                  Executa ESLint em todo apps/web em vez de apenas arquivos alterados
  --related                     Executa Vitest apenas nos testes relacionados aos arquivos alterados (padrao do verify:tarefa; cai para --full se mudar config/setup ou sem arquivos alterados)
  --full                        Executa toda a suite unitaria do Vitest (padrao do loop:c1)
  --skip-probes                 Ignora sondas *.agent.spec.ts nesta execucao
  -h, --help                    Exibe esta ajuda
`;
  process.stderr.write(help);
}

function parseNumberArg(name, raw, { integer = false, min = 0, max = Number.POSITIVE_INFINITY } = {}) {
  const value = Number(raw);
  if (!Number.isFinite(value)) {
    throw new Error(`Valor numerico invalido para ${name}: "${raw}".`);
  }
  if (integer && !Number.isInteger(value)) {
    throw new Error(`Valor para ${name} deve ser um inteiro: "${raw}".`);
  }
  if (value < min || value > max) {
    throw new Error(`Valor para ${name} fora da faixa permitida [${min}, ${max}]: ${value}.`);
  }
  return value;
}

function parseArgs(argv) {
  const opts = {
    featureListPath: null,
    schemaPath: DEFAULT_SCHEMA_PATH,
    validateOnly: false,
    round: null,
    maxRounds: null,
    turnsUsed: 0,
    maxTurns: null,
    budgetUsedUsd: 0,
    maxBudgetUsd: null,
    previousIssues: null,
    stagnantRounds: null,
    maxStagnantRounds: null,
    stateFile: null,
    baseRef: null,
    maxLoc: null,
    eslintAll: false,
    vitestMode: 'full',
    skipProbes: false,
    help: false,
  };

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--') continue;
    switch (arg) {
      case '-h':
      case '--help':
        opts.help = true;
        break;
      case '--validate-only':
        opts.validateOnly = true;
        break;
      case '--eslint-all':
        opts.eslintAll = true;
        break;
      case '--related':
        opts.vitestMode = 'related';
        break;
      case '--full':
        opts.vitestMode = 'full';
        break;
      case '--skip-probes':
        opts.skipProbes = true;
        break;
      case '--feature-list':
        if (i + 1 >= argv.length) throw new Error('Opcao --feature-list exige um caminho.');
        opts.featureListPath = argv[++i];
        break;
      case '--schema':
        if (i + 1 >= argv.length) throw new Error('Opcao --schema exige um caminho.');
        opts.schemaPath = argv[++i];
        break;
      case '--round':
        if (i + 1 >= argv.length) throw new Error('Opcao --round exige um inteiro.');
        opts.round = parseNumberArg('--round', argv[++i], { integer: true, min: 1 });
        break;
      case '--max-rounds':
        if (i + 1 >= argv.length) throw new Error('Opcao --max-rounds exige um inteiro.');
        opts.maxRounds = parseNumberArg('--max-rounds', argv[++i], {
          integer: true,
          min: 1,
          max: HARD_MAX_ROUNDS,
        });
        break;
      case '--turns-used':
        if (i + 1 >= argv.length) throw new Error('Opcao --turns-used exige um inteiro.');
        opts.turnsUsed = parseNumberArg('--turns-used', argv[++i], { integer: true, min: 0 });
        break;
      case '--max-turns':
        if (i + 1 >= argv.length) throw new Error('Opcao --max-turns exige um inteiro.');
        opts.maxTurns = parseNumberArg('--max-turns', argv[++i], {
          integer: true,
          min: 1,
          max: HARD_MAX_TURNS,
        });
        break;
      case '--budget-used-usd':
        if (i + 1 >= argv.length) throw new Error('Opcao --budget-used-usd exige um numero.');
        opts.budgetUsedUsd = parseNumberArg('--budget-used-usd', argv[++i], { min: 0 });
        break;
      case '--max-budget-usd':
        if (i + 1 >= argv.length) throw new Error('Opcao --max-budget-usd exige um numero.');
        opts.maxBudgetUsd = parseNumberArg('--max-budget-usd', argv[++i], {
          min: 0.01,
          max: HARD_MAX_BUDGET_USD,
        });
        break;
      case '--previous-issues':
        if (i + 1 >= argv.length) throw new Error('Opcao --previous-issues exige um inteiro.');
        opts.previousIssues = parseNumberArg('--previous-issues', argv[++i], {
          integer: true,
          min: 0,
        });
        break;
      case '--stagnant-rounds':
        if (i + 1 >= argv.length) throw new Error('Opcao --stagnant-rounds exige um inteiro.');
        opts.stagnantRounds = parseNumberArg('--stagnant-rounds', argv[++i], {
          integer: true,
          min: 0,
        });
        break;
      case '--max-stagnant-rounds':
        if (i + 1 >= argv.length) throw new Error('Opcao --max-stagnant-rounds exige um inteiro.');
        opts.maxStagnantRounds = parseNumberArg('--max-stagnant-rounds', argv[++i], {
          integer: true,
          min: 1,
          max: 5,
        });
        break;
      case '--state-file':
        if (i + 1 >= argv.length) throw new Error('Opcao --state-file exige um caminho.');
        opts.stateFile = argv[++i];
        break;
      case '--base-ref':
        if (i + 1 >= argv.length) throw new Error('Opcao --base-ref exige uma referencia Git.');
        opts.baseRef = argv[++i];
        break;
      case '--max-loc':
        if (i + 1 >= argv.length) throw new Error('Opcao --max-loc exige um inteiro.');
        opts.maxLoc = parseNumberArg('--max-loc', argv[++i], { integer: true, min: 1 });
        break;
      default:
        throw new Error(`Argumento desconhecido: "${arg}". Use --help para ver as opcoes.`);
    }
  }

  return opts;
}

function resolveInputPath(rawPath, fallbackPath) {
  if (!rawPath) return fallbackPath;
  if (path.isAbsolute(rawPath)) return rawPath;
  const fromCwd = path.resolve(process.cwd(), rawPath);
  if (fs.existsSync(fromCwd)) return fromCwd;
  return path.resolve(REPO_ROOT, rawPath);
}

function getJsonType(value) {
  if (value === null) return 'null';
  if (Array.isArray(value)) return 'array';
  return typeof value;
}

function matchesSchemaType(value, expectedType) {
  if (Array.isArray(expectedType)) {
    return expectedType.some((t) => matchesSchemaType(value, t));
  }
  const actual = getJsonType(value);
  if (expectedType === 'integer') {
    return actual === 'number' && Number.isInteger(value);
  }
  if (expectedType === 'number') {
    return actual === 'number' && Number.isFinite(value);
  }
  return actual === expectedType;
}

function deepEqual(a, b) {
  if (Object.is(a, b)) return true;
  if (typeof a !== typeof b || a === null || b === null) return false;
  if (Array.isArray(a) || Array.isArray(b)) {
    if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length) return false;
    return a.every((item, idx) => deepEqual(item, b[idx]));
  }
  if (typeof a === 'object') {
    const keysA = Object.keys(a);
    const keysB = Object.keys(b);
    if (keysA.length !== keysB.length) return false;
    return keysA.every((k) => Object.prototype.hasOwnProperty.call(b, k) && deepEqual(a[k], b[k]));
  }
  return false;
}

/**
 * Validador JSON Schema (subconjunto Draft 2020-12 sem dependências externas).
 */
function validateAgainstSchema(data, schema, instancePath = '$') {
  const errors = [];
  if (!schema || typeof schema !== 'object') {
    return errors;
  }

  if (schema.type !== undefined && !matchesSchemaType(data, schema.type)) {
    errors.push(
      `${instancePath}: tipo esperado ${JSON.stringify(schema.type)}, recebido ${getJsonType(data)}.`,
    );
    return errors;
  }

  if (Object.prototype.hasOwnProperty.call(schema, 'const') && !deepEqual(data, schema.const)) {
    errors.push(
      `${instancePath}: valor esperado ${JSON.stringify(schema.const)}, recebido ${JSON.stringify(data)}.`,
    );
  }

  if (Array.isArray(schema.enum) && !schema.enum.some((v) => deepEqual(data, v))) {
    errors.push(
      `${instancePath}: valor ${JSON.stringify(data)} nao pertence a ${JSON.stringify(schema.enum)}.`,
    );
  }

  if (typeof data === 'string') {
    if (typeof schema.minLength === 'number' && data.length < schema.minLength) {
      errors.push(`${instancePath}: comprimento minimo ${schema.minLength}, recebido ${data.length}.`);
    }
    if (typeof schema.maxLength === 'number' && data.length > schema.maxLength) {
      errors.push(`${instancePath}: comprimento maximo ${schema.maxLength}, recebido ${data.length}.`);
    }
    if (typeof schema.pattern === 'string') {
      const re = new RegExp(schema.pattern);
      if (!re.test(data)) {
        errors.push(`${instancePath}: valor "${data}" nao corresponde ao padrao /${schema.pattern}/.`);
      }
    }
  }

  if (typeof data === 'number') {
    if (typeof schema.minimum === 'number' && data < schema.minimum) {
      errors.push(`${instancePath}: valor ${data} menor que minimo ${schema.minimum}.`);
    }
    if (typeof schema.maximum === 'number' && data > schema.maximum) {
      errors.push(`${instancePath}: valor ${data} maior que maximo ${schema.maximum}.`);
    }
    if (typeof schema.exclusiveMinimum === 'number' && data <= schema.exclusiveMinimum) {
      errors.push(`${instancePath}: valor ${data} deve ser maior que ${schema.exclusiveMinimum}.`);
    }
    if (typeof schema.exclusiveMaximum === 'number' && data >= schema.exclusiveMaximum) {
      errors.push(`${instancePath}: valor ${data} deve ser menor que ${schema.exclusiveMaximum}.`);
    }
  }

  if (Array.isArray(data)) {
    if (typeof schema.minItems === 'number' && data.length < schema.minItems) {
      errors.push(`${instancePath}: minimo de ${schema.minItems} item(ns), recebido ${data.length}.`);
    }
    if (typeof schema.maxItems === 'number' && data.length > schema.maxItems) {
      errors.push(`${instancePath}: maximo de ${schema.maxItems} item(ns), recebido ${data.length}.`);
    }
    if (schema.items && typeof schema.items === 'object') {
      for (let i = 0; i < data.length; i += 1) {
        errors.push(...validateAgainstSchema(data[i], schema.items, `${instancePath}[${i}]`));
      }
    }
    if (schema.contains && typeof schema.contains === 'object') {
      let matchCount = 0;
      for (let i = 0; i < data.length; i += 1) {
        if (validateAgainstSchema(data[i], schema.contains, `${instancePath}[${i}]`).length === 0) {
          matchCount += 1;
        }
      }
      const minContains = typeof schema.minContains === 'number' ? schema.minContains : 1;
      if (matchCount < minContains) {
        errors.push(
          `${instancePath}: esperado ao menos ${minContains} item(ns) satisfazendo 'contains', encontrado ${matchCount}.`,
        );
      }
      if (typeof schema.maxContains === 'number' && matchCount > schema.maxContains) {
        errors.push(
          `${instancePath}: maximo de ${schema.maxContains} item(ns) satisfazendo 'contains', encontrado ${matchCount}.`,
        );
      }
    }
  }

  if (data !== null && typeof data === 'object' && !Array.isArray(data)) {
    if (Array.isArray(schema.required)) {
      for (const reqKey of schema.required) {
        if (!Object.prototype.hasOwnProperty.call(data, reqKey)) {
          errors.push(`${instancePath}: propriedade obrigatoria ausente "${reqKey}".`);
        }
      }
    }

    const props = schema.properties && typeof schema.properties === 'object' ? schema.properties : {};
    for (const [key, val] of Object.entries(data)) {
      if (Object.prototype.hasOwnProperty.call(props, key)) {
        errors.push(...validateAgainstSchema(val, props[key], `${instancePath}.${key}`));
      } else if (schema.additionalProperties === false) {
        errors.push(`${instancePath}: propriedade nao permitida "${key}".`);
      } else if (schema.additionalProperties && typeof schema.additionalProperties === 'object') {
        errors.push(
          ...validateAgainstSchema(val, schema.additionalProperties, `${instancePath}.${key}`),
        );
      }
    }
  }

  if (schema.not && typeof schema.not === 'object') {
    const notErrors = validateAgainstSchema(data, schema.not, instancePath);
    if (notErrors.length === 0) {
      errors.push(`${instancePath}: valor nao deveria satisfazer restricao 'not'.`);
    }
  }

  if (Array.isArray(schema.allOf)) {
    for (const subSchema of schema.allOf) {
      errors.push(...validateAgainstSchema(data, subSchema, instancePath));
    }
  }

  if (Array.isArray(schema.anyOf)) {
    const ok = schema.anyOf.some((sub) => validateAgainstSchema(data, sub, instancePath).length === 0);
    if (!ok) {
      errors.push(`${instancePath}: nao satisfez nenhuma opcao de 'anyOf'.`);
    }
  }

  if (Array.isArray(schema.oneOf)) {
    const matches = schema.oneOf.filter(
      (sub) => validateAgainstSchema(data, sub, instancePath).length === 0,
    ).length;
    if (matches !== 1) {
      errors.push(`${instancePath}: deveria satisfazer exatamente 1 opcao de 'oneOf' (recebido ${matches}).`);
    }
  }

  if (schema.if && typeof schema.if === 'object') {
    const ifMatches = validateAgainstSchema(data, schema.if, instancePath).length === 0;
    if (ifMatches && schema.then) {
      errors.push(...validateAgainstSchema(data, schema.then, instancePath));
    } else if (!ifMatches && schema.else) {
      errors.push(...validateAgainstSchema(data, schema.else, instancePath));
    }
  }

  return errors;
}

function loadJsonFile(filePath, label) {
  let raw;
  try {
    raw = fs.readFileSync(filePath, 'utf8');
  } catch (err) {
    return { ok: false, error: `Nao foi possivel ler ${label} (${repoRelative(filePath)}): ${err.message}` };
  }
  try {
    return { ok: true, data: JSON.parse(raw) };
  } catch (err) {
    return { ok: false, error: `JSON invalido em ${label} (${repoRelative(filePath)}): ${err.message}` };
  }
}

function validateFeatureList(featureListPath, schemaPath) {
  const result = {
    path: repoRelative(featureListPath),
    schema_path: repoRelative(schemaPath),
    valid: false,
    active_feature_id: null,
    active_feature: null,
    session_limits: null,
    counts: {
      total: 0,
      pending: 0,
      in_progress: 0,
      passed: 0,
      blocked: 0,
    },
    errors: [],
  };

  const schemaRes = loadJsonFile(schemaPath, 'feature_list.schema.json');
  if (!schemaRes.ok) {
    result.errors.push(schemaRes.error);
    return result;
  }

  const listRes = loadJsonFile(featureListPath, 'feature_list');
  if (!listRes.ok) {
    result.errors.push(listRes.error);
    return result;
  }

  const data = listRes.data;
  const schemaErrors = validateAgainstSchema(data, schemaRes.data, '$');
  result.errors.push(...schemaErrors);

  if (data && typeof data === 'object' && Array.isArray(data.features)) {
    const seenIds = new Set();
    const inProgressIds = [];
    const maxLocPerPr =
      typeof data.session_limits?.max_loc_per_pr === 'number'
        ? data.session_limits.max_loc_per_pr
        : 250;

    result.counts.total = data.features.length;

    for (let i = 0; i < data.features.length; i += 1) {
      const item = data.features[i];
      if (!item || typeof item !== 'object') continue;

      if (typeof item.id === 'string') {
        if (seenIds.has(item.id)) {
          result.errors.push(`$.features[${i}].id: identificador duplicado "${item.id}".`);
        }
        seenIds.add(item.id);
      }

      if (typeof item.status === 'string' && Object.prototype.hasOwnProperty.call(result.counts, item.status)) {
        result.counts[item.status] += 1;
      }

      if (item.status === 'in_progress') {
        inProgressIds.push(item.id ?? `#${i}`);
      }

      if (typeof item.max_loc === 'number' && item.max_loc > maxLocPerPr) {
        result.errors.push(
          `$.features[${i}].max_loc: ${item.max_loc} excede session_limits.max_loc_per_pr (${maxLocPerPr}).`,
        );
      }

      const pathLists = [
        ['arquivos_alvo', item.arquivos_alvo],
        ['sondas', item.sondas],
      ];
      for (const [field, entries] of pathLists) {
        if (!Array.isArray(entries)) continue;
        for (let j = 0; j < entries.length; j += 1) {
          const entry = entries[j];
          if (typeof entry !== 'string') continue;
          const norm = toPosix(entry);
          if (norm.includes('..') || norm.startsWith('/')) {
            result.errors.push(
              `$.features[${i}].${field}[${j}]: caminho com travessia ou absoluto proibido ("${entry}").`,
            );
          }
          if (norm.startsWith('apps/web/src/')) {
            result.errors.push(
              `$.features[${i}].${field}[${j}]: STACK-01 proibe pasta apps/web/src/ ("${entry}").`,
            );
          }
        }
      }
    }

    const maxInProgress =
      typeof data.session_limits?.max_in_progress === 'number'
        ? data.session_limits.max_in_progress
        : 1;
    if (inProgressIds.length > Math.min(maxInProgress, 1)) {
      result.errors.push(
        `Violacao de foco unico: ${inProgressIds.length} itens marcados como "in_progress" simultaneamente (${inProgressIds.join(', ')}); maximo permitido e 1.`,
      );
    }

    if (inProgressIds.length === 1) {
      const active = data.features.find((f) => f && f.status === 'in_progress');
      result.active_feature_id = active?.id ?? null;
      result.active_feature = active ?? null;
    }

    if (data.session_limits && typeof data.session_limits === 'object') {
      result.session_limits = data.session_limits;
    }
  }

  // Remove mensagens duplicadas mantendo ordem
  result.errors = [...new Set(result.errors)];
  result.valid = result.errors.length === 0;
  return result;
}

function resolveToolEntrypoint(relFromNodeModules) {
  const candidates = [
    path.join(WEB_DIR, 'node_modules', ...relFromNodeModules),
    path.join(REPO_ROOT, 'node_modules', ...relFromNodeModules),
  ];
  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) {
      return candidate;
    }
  }
  return null;
}

function runTypecheck() {
  const started = Date.now();
  const tscBin = resolveToolEntrypoint(['typescript', 'bin', 'tsc']);
  if (!tscBin) {
    return {
      status: 'failed',
      duration_ms: Date.now() - started,
      error_count: 1,
      diagnostics: ['Binario TypeScript (tsc) nao encontrado. Rode "pnpm install --frozen-lockfile".'],
    };
  }

  const proc = spawnSync(
    process.execPath,
    [tscBin, '--noEmit', '--incremental', '--pretty', 'false'],
    {
      cwd: WEB_DIR,
      encoding: 'utf8',
      windowsHide: true,
    },
  );

  const combined = `${proc.stdout ?? ''}\n${proc.stderr ?? ''}`.trim();
  const errorLines = combined
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => /error TS\d+:/.test(line));

  const exitCode = proc.status ?? 1;
  const errorCount = exitCode === 0 ? 0 : Math.max(errorLines.length, 1);

  return {
    status: exitCode === 0 ? 'passed' : 'failed',
    duration_ms: Date.now() - started,
    incremental: true,
    error_count: errorCount,
    diagnostics:
      exitCode === 0
        ? []
        : errorLines.length > 0
          ? errorLines.slice(0, MAX_DIAGNOSTICS)
          : [combined.slice(0, 800) || `tsc falhou com exit code ${exitCode}.`],
  };
}

function isLintableWebFile(relFromWeb) {
  const norm = toPosix(relFromWeb).replace(/^\.\//, '');
  if (!norm || norm.startsWith('..')) return false;
  if (ESLINT_IGNORED_FILES.has(norm)) return false;
  if (isIgnoredWebArtifact(norm)) return false;
  const ext = path.posix.extname(norm).toLowerCase();
  if (!JS_TS_EXTENSIONS.has(ext)) return false;
  const abs = path.join(WEB_DIR, norm);
  return fs.existsSync(abs) && fs.statSync(abs).isFile();
}

function collectChangedWebState(baseRef) {
  const allChanged = new Set();
  const existingChanged = new Set();
  const deletedChanged = new Set();
  const lintableChanged = new Set();
  const configOrSetupChanged = new Set();

  const recordWebPath = (rel, { isDeleted = false } = {}) => {
    const norm = toPosix(rel).replace(/^\.\//, '');
    if (!norm || isIgnoredWebArtifact(norm)) return;
    allChanged.add(norm);
    if (isTestConfigOrSetupFile(norm)) {
      configOrSetupChanged.add(`apps/web/${norm}`);
    }
    const abs = path.join(WEB_DIR, norm);
    const existsOnDisk = !isDeleted && fs.existsSync(abs) && fs.statSync(abs).isFile();
    if (existsOnDisk) {
      existingChanged.add(norm);
      if (isLintableWebFile(norm)) {
        lintableChanged.add(norm);
      }
    } else {
      deletedChanged.add(norm);
    }
  };

  const statusProc = spawnSync(
    'git',
    ['status', '--porcelain=v1', '-z', '--untracked-files=all', '--', 'apps/web', 'package.json'],
    {
      cwd: REPO_ROOT,
      encoding: 'utf8',
      windowsHide: true,
    },
  );

  const gitOk = statusProc.status === 0;

  if (gitOk && typeof statusProc.stdout === 'string' && statusProc.stdout.length > 0) {
    const tokens = statusProc.stdout.split('\0');
    for (let i = 0; i < tokens.length; i += 1) {
      const entry = tokens[i];
      if (!entry || entry.length < 4) continue;
      const xy = entry.slice(0, 2);
      const filePath = entry.slice(3);
      if (xy.includes('R') || xy.includes('C')) {
        // No formato -z, o caminho novo vem primeiro e o antigo no proximo token
        const oldPath = tokens[++i] || '';
        const oldPosix = toPosix(oldPath);
        if (oldPosix.startsWith('apps/web/')) {
          const oldRel = oldPosix.slice('apps/web/'.length);
          if (isTestConfigOrSetupFile(oldRel)) {
            configOrSetupChanged.add(`apps/web/${oldRel}`);
          }
        }
      }
      const isDeleted = xy.includes('D') && !xy.includes('R');
      const posixPath = toPosix(filePath);
      if (posixPath === 'package.json') {
        configOrSetupChanged.add('package.json');
      } else if (posixPath.startsWith('apps/web/')) {
        const rel = posixPath.slice('apps/web/'.length);
        recordWebPath(rel, { isDeleted });
      }
    }
  }

  if (baseRef) {
    const diffProc = spawnSync(
      'git',
      ['diff', '--name-only', '-z', baseRef, '--', 'apps/web', 'package.json'],
      {
        cwd: REPO_ROOT,
        encoding: 'utf8',
        windowsHide: true,
      },
    );
    if (diffProc.status === 0 && typeof diffProc.stdout === 'string') {
      for (const filePath of diffProc.stdout.split('\0')) {
        if (!filePath) continue;
        const posixPath = toPosix(filePath);
        if (posixPath === 'package.json') {
          configOrSetupChanged.add('package.json');
        } else if (posixPath.startsWith('apps/web/')) {
          const rel = posixPath.slice('apps/web/'.length);
          recordWebPath(rel);
        }
      }
    }
  }

  return {
    gitOk,
    allChanged: [...allChanged].sort(),
    existingChanged: [...existingChanged].sort(),
    deletedChanged: [...deletedChanged].sort(),
    lintableChanged: [...lintableChanged].sort(),
    configOrSetupChanged: [...configOrSetupChanged].sort(),
  };
}

function runEslintIncremental({ eslintAll, baseRef, changedState }) {
  const started = Date.now();
  const eslintBin = resolveToolEntrypoint(['eslint', 'bin', 'eslint.js']);
  if (!eslintBin) {
    return {
      status: 'failed',
      mode: eslintAll ? 'full' : 'incremental',
      duration_ms: Date.now() - started,
      files_checked: [],
      error_count: 1,
      warning_count: 0,
      diagnostics: ['Binario ESLint nao encontrado. Rode "pnpm install --frozen-lockfile".'],
    };
  }

  const state = changedState ?? collectChangedWebState(baseRef);
  const targetFiles = eslintAll ? ['.'] : state.lintableChanged;

  if (!eslintAll && targetFiles.length === 0) {
    return {
      status: 'passed',
      mode: 'incremental',
      duration_ms: Date.now() - started,
      files_checked: [],
      error_count: 0,
      warning_count: 0,
      diagnostics: [],
      note: 'Nenhum arquivo JS/TS alterado em apps/web; lint incremental sem pendencias.',
    };
  }

  const args = [eslintBin, '--format', 'json', '--', ...targetFiles];
  const proc = spawnSync(process.execPath, args, {
    cwd: WEB_DIR,
    encoding: 'utf8',
    windowsHide: true,
    maxBuffer: 16 * 1024 * 1024,
  });

  const exitCode = proc.status ?? 1;
  let errorCount = 0;
  let warningCount = 0;
  const diagnostics = [];

  try {
    const report = JSON.parse(proc.stdout || '[]');
    if (Array.isArray(report)) {
      for (const fileResult of report) {
        errorCount += fileResult.errorCount ?? 0;
        warningCount += fileResult.warningCount ?? 0;
        const relFile = toPosix(path.relative(WEB_DIR, fileResult.filePath || ''));
        for (const msg of fileResult.messages || []) {
          if (msg.severity === 2 && diagnostics.length < MAX_DIAGNOSTICS) {
            diagnostics.push(
              `${relFile}:${msg.line ?? 0}:${msg.column ?? 0} [${msg.ruleId ?? 'eslint'}] ${msg.message}`,
            );
          }
        }
      }
    }
  } catch {
    if (exitCode !== 0) {
      errorCount = 1;
      diagnostics.push((proc.stderr || proc.stdout || `eslint falhou (exit ${exitCode})`).trim().slice(0, 800));
    }
  }

  if (exitCode !== 0 && errorCount === 0) {
    errorCount = 1;
    if (diagnostics.length === 0) {
      diagnostics.push((proc.stderr || `eslint falhou com exit code ${exitCode}`).trim().slice(0, 800));
    }
  }

  return {
    status: exitCode === 0 && errorCount === 0 ? 'passed' : 'failed',
    mode: eslintAll ? 'full' : 'incremental',
    duration_ms: Date.now() - started,
    files_checked: eslintAll ? ['apps/web/**'] : targetFiles.map((f) => `apps/web/${f}`),
    error_count: errorCount,
    warning_count: warningCount,
    diagnostics,
  };
}

function parseVitestJsonReport(reportPath, exitCode, fallbackStderr) {
  let numTotalTests = 0;
  let numPassedTests = 0;
  let numFailedTests = 0;
  let numPendingTests = 0;
  let numTotalTestSuites = 0;
  let numFailedTestSuites = 0;
  const executedSuites = [];
  const diagnostics = [];

  if (fs.existsSync(reportPath)) {
    try {
      const report = JSON.parse(fs.readFileSync(reportPath, 'utf8'));
      numTotalTests = report.numTotalTests ?? 0;
      numPassedTests = report.numPassedTests ?? 0;
      numFailedTests = report.numFailedTests ?? 0;
      numPendingTests = report.numPendingTests ?? 0;
      numTotalTestSuites = report.numTotalTestSuites ?? 0;
      numFailedTestSuites = report.numFailedTestSuites ?? 0;

      for (const suite of report.testResults || []) {
        const relSuite = toPosix(path.relative(WEB_DIR, suite.name || ''));
        if (relSuite) {
          executedSuites.push(`apps/web/${relSuite}`);
        }
        if (suite.status === 'failed') {
          const failedAssertions = (suite.assertionResults || []).filter((a) => a.status === 'failed');
          if (failedAssertions.length === 0 && diagnostics.length < MAX_DIAGNOSTICS) {
            diagnostics.push(`${relSuite}: ${(suite.message || 'falha na suite').split(/\r?\n/)[0]}`);
          }
          for (const assertion of failedAssertions) {
            if (diagnostics.length >= MAX_DIAGNOSTICS) break;
            const firstMsg = (assertion.failureMessages?.[0] || 'falha de assercao').split(/\r?\n/)[0];
            diagnostics.push(`${relSuite} > ${assertion.fullName || assertion.title}: ${firstMsg}`);
          }
        }
      }
    } catch (err) {
      if (exitCode !== 0) {
        diagnostics.push(`Falha ao ler relatorio JSON do Vitest: ${err.message}`);
      }
    }
  }

  const failedCount =
    exitCode === 0 ? 0 : Math.max(numFailedTests, numFailedTestSuites, 1);

  if (exitCode !== 0 && diagnostics.length === 0) {
    diagnostics.push((fallbackStderr || `vitest falhou com exit code ${exitCode}`).trim().slice(0, 800));
  }

  return {
    total_suites: numTotalTestSuites,
    failed_suites: numFailedTestSuites,
    executed_suites: executedSuites.sort(),
    total_tests: numTotalTests,
    passed_tests: numPassedTests,
    failed_tests: failedCount,
    pending_tests: numPendingTests,
    diagnostics,
  };
}

function runVitestSuite({ vitestMode = 'full', changedState } = {}) {
  const started = Date.now();
  const vitestBin = resolveToolEntrypoint(['vitest', 'vitest.mjs']);
  if (!vitestBin) {
    return {
      status: 'failed',
      mode: vitestMode,
      requested_mode: vitestMode,
      fallback_to_full: false,
      fallback_reason: null,
      related_files: [],
      executed_suites: [],
      duration_ms: Date.now() - started,
      total_suites: 0,
      failed_suites: 1,
      total_tests: 0,
      passed_tests: 0,
      failed_tests: 1,
      pending_tests: 0,
      diagnostics: ['Binario Vitest nao encontrado. Rode "pnpm install --frozen-lockfile".'],
      note: null,
    };
  }

  let effectiveMode = vitestMode === 'related' ? 'related' : 'full';
  let fallbackToFull = false;
  let fallbackReason = null;
  let relatedFiles = [];
  let note = null;

  if (effectiveMode === 'related') {
    const state = changedState ?? collectChangedWebState(null);
    if (!state.gitOk) {
      effectiveMode = 'full';
      fallbackToFull = true;
      fallbackReason = 'git_status_unavailable';
      note =
        'Fallback para todos os testes unitarios: nao foi possivel detectar arquivos alterados via git.';
    } else if (state.configOrSetupChanged.length > 0) {
      effectiveMode = 'full';
      fallbackToFull = true;
      fallbackReason = 'config_or_setup_changed';
      note = `Fallback para todos os testes unitarios: arquivo de configuracao/setup alterado (${state.configOrSetupChanged.join(', ')}).`;
    } else if (state.allChanged.length === 0) {
      effectiveMode = 'full';
      fallbackToFull = true;
      fallbackReason = 'no_changed_files';
      note =
        'Fallback para todos os testes unitarios: nenhum arquivo alterado detectavel em apps/web.';
    } else if (state.existingChanged.length === 0) {
      effectiveMode = 'full';
      fallbackToFull = true;
      fallbackReason = 'only_deleted_files';
      note = `Fallback para todos os testes unitarios: apenas arquivos removidos em apps/web (${state.deletedChanged.map((f) => `apps/web/${f}`).join(', ')}).`;
    } else {
      relatedFiles = state.existingChanged;
    }

    if (fallbackToFull && note) {
      process.stderr.write(`[verify:tarefa] ${note}\n`);
    }
  }

  const tmpReport = path.join(
    os.tmpdir(),
    `cadencia1-vitest-${process.pid}-${crypto.randomBytes(6).toString('hex')}.json`,
  );

  const vitestArgs =
    effectiveMode === 'related'
      ? [
          vitestBin,
          'related',
          ...relatedFiles,
          '--run',
          '--passWithNoTests',
          '--reporter=json',
          `--outputFile=${tmpReport}`,
        ]
      : [vitestBin, 'run', '--reporter=json', `--outputFile=${tmpReport}`];

  try {
    const proc = spawnSync(process.execPath, vitestArgs, {
      cwd: WEB_DIR,
      encoding: 'utf8',
      windowsHide: true,
      maxBuffer: 16 * 1024 * 1024,
      env: {
        ...process.env,
        VITE_CONFIG_NATIVE_IGNORE_WARNING: 'true',
      },
    });

    const exitCode = proc.status ?? 1;
    const parsed = parseVitestJsonReport(tmpReport, exitCode, proc.stderr || proc.stdout);

    if (effectiveMode === 'related') {
      if (parsed.total_tests === 0 && exitCode === 0) {
        note = `Nenhum teste unitario relacionado aos ${relatedFiles.length} arquivo(s) alterado(s) em apps/web.`;
      } else {
        note = `Executados apenas testes relacionados a ${relatedFiles.length} arquivo(s) alterado(s) em apps/web (${parsed.executed_suites.length} arquivo(s) de teste, ${parsed.total_tests} teste(s)).`;
      }
    }

    return {
      status: exitCode === 0 && parsed.failed_tests === 0 ? 'passed' : 'failed',
      mode: effectiveMode,
      requested_mode: vitestMode,
      fallback_to_full: fallbackToFull,
      fallback_reason: fallbackReason,
      related_files: relatedFiles.map((f) => `apps/web/${f}`),
      duration_ms: Date.now() - started,
      ...parsed,
      note,
    };
  } finally {
    try {
      fs.rmSync(tmpReport, { force: true });
    } catch {
      // ignora erro de limpeza temporaria
    }
  }
}

function discoverAgentProbes(dir, relPrefix = '', found = []) {
  if (!fs.existsSync(dir)) return found;
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  for (const entry of entries) {
    const rel = relPrefix ? `${relPrefix}/${entry.name}` : entry.name;
    if (entry.isDirectory()) {
      if (
        entry.name === 'node_modules' ||
        entry.name === '.next' ||
        entry.name === 'out' ||
        entry.name === 'build' ||
        entry.name === 'playwright-report' ||
        entry.name === 'test-results' ||
        rel === 'e2e/holdout' ||
        rel === 'e2e/__screenshots__'
      ) {
        continue;
      }
      discoverAgentProbes(path.join(dir, entry.name), rel, found);
    } else if (entry.isFile() && entry.name.endsWith('.agent.spec.ts')) {
      found.push(rel);
    }
  }
  return found.sort();
}

function runAgentProbes({ activeFeature, skipProbes }) {
  const started = Date.now();
  if (skipProbes) {
    return {
      status: 'skipped',
      duration_ms: Date.now() - started,
      discovered_files: [],
      missing_declared_files: [],
      failed_tests: 0,
      passed_tests: 0,
      total_tests: 0,
      diagnostics: [],
      note: 'Sondas *.agent.spec.ts ignoradas via --skip-probes.',
    };
  }

  const discovered = discoverAgentProbes(WEB_DIR);
  const declared = Array.isArray(activeFeature?.sondas) ? activeFeature.sondas : [];
  const missingDeclared = [];
  const probeSet = new Set(discovered);

  for (const item of declared) {
    const norm = toPosix(item);
    if (!norm.startsWith('apps/web/')) continue;
    const rel = norm.slice('apps/web/'.length);
    const abs = path.join(WEB_DIR, rel);
    if (!fs.existsSync(abs)) {
      missingDeclared.push(norm);
    } else {
      probeSet.add(rel);
    }
  }

  const probeFiles = [...probeSet].sort();

  if (missingDeclared.length > 0) {
    return {
      status: 'failed',
      duration_ms: Date.now() - started,
      discovered_files: probeFiles.map((f) => `apps/web/${f}`),
      missing_declared_files: missingDeclared,
      failed_tests: missingDeclared.length,
      passed_tests: 0,
      total_tests: 0,
      diagnostics: missingDeclared.map(
        (p) => `Sonda declarada em feature_list.json ausente no disco: ${p}`,
      ),
    };
  }

  if (probeFiles.length === 0) {
    return {
      status: 'skipped',
      duration_ms: Date.now() - started,
      discovered_files: [],
      missing_declared_files: [],
      failed_tests: 0,
      passed_tests: 0,
      total_tests: 0,
      diagnostics: [],
      note: 'Nenhuma sonda *.agent.spec.ts encontrada em apps/web.',
    };
  }

  const vitestBin = resolveToolEntrypoint(['vitest', 'vitest.mjs']);
  const reactPluginPath = resolveToolEntrypoint(['@vitejs', 'plugin-react', 'dist', 'index.js']);
  if (!vitestBin || !reactPluginPath) {
    return {
      status: 'failed',
      duration_ms: Date.now() - started,
      discovered_files: probeFiles.map((f) => `apps/web/${f}`),
      missing_declared_files: [],
      failed_tests: 1,
      passed_tests: 0,
      total_tests: 0,
      diagnostics: ['Dependencias do Vitest nao encontradas para executar sondas *.agent.spec.ts.'],
    };
  }

  const token = `${process.pid}-${crypto.randomBytes(6).toString('hex')}`;
  const tmpConfig = path.join(os.tmpdir(), `cadencia1-probes-config-${token}.mjs`);
  const tmpReport = path.join(os.tmpdir(), `cadencia1-probes-report-${token}.json`);

  const serverOnlyMock = path.join(WEB_DIR, '__tests__', 'mocks', 'server-only.ts');
  const setupFile = path.join(WEB_DIR, 'vitest.setup.ts');

  const configSource = `import react from ${JSON.stringify(pathToFileURL(reactPluginPath).href)};

export default {
  root: ${JSON.stringify(WEB_DIR)},
  plugins: [react()],
  resolve: {
    alias: {
      '@': ${JSON.stringify(WEB_DIR)},
      'server-only': ${JSON.stringify(serverOnlyMock)},
    },
  },
  test: {
    environment: 'jsdom',
    setupFiles: [${JSON.stringify(setupFile)}],
    include: ${JSON.stringify(probeFiles)},
    globals: true,
  },
};
`;

  try {
    fs.writeFileSync(tmpConfig, configSource, 'utf8');
    const proc = spawnSync(
      process.execPath,
      [vitestBin, 'run', '--config', tmpConfig, '--reporter=json', `--outputFile=${tmpReport}`],
      {
        cwd: WEB_DIR,
        encoding: 'utf8',
        windowsHide: true,
        maxBuffer: 16 * 1024 * 1024,
        env: {
          ...process.env,
          VITE_CONFIG_NATIVE_IGNORE_WARNING: 'true',
        },
      },
    );

    const exitCode = proc.status ?? 1;
    const parsed = parseVitestJsonReport(tmpReport, exitCode, proc.stderr || proc.stdout);

    return {
      status: exitCode === 0 && parsed.failed_tests === 0 ? 'passed' : 'failed',
      duration_ms: Date.now() - started,
      discovered_files: probeFiles.map((f) => `apps/web/${f}`),
      missing_declared_files: [],
      ...parsed,
    };
  } finally {
    try {
      fs.rmSync(tmpConfig, { force: true });
      fs.rmSync(tmpReport, { force: true });
    } catch {
      // ignora erro de limpeza temporaria
    }
  }
}

function loadLoopState(stateFilePath) {
  if (!stateFilePath || !fs.existsSync(stateFilePath)) return null;
  try {
    const parsed = JSON.parse(fs.readFileSync(stateFilePath, 'utf8'));
    if (parsed && typeof parsed === 'object') return parsed;
  } catch {
    return null;
  }
  return null;
}

function saveLoopState(stateFilePath, stateData) {
  if (!stateFilePath) return;
  fs.mkdirSync(path.dirname(stateFilePath), { recursive: true });
  fs.writeFileSync(stateFilePath, `${JSON.stringify(stateData, null, 2)}\n`, 'utf8');
}

function resolveMaxLoc(opts) {
  if (typeof opts.maxLoc === 'number') {
    return {
      maxLoc: opts.maxLoc,
      source: 'flag:--max-loc',
      featureId: null,
    };
  }

  if (fs.existsSync(WEB_FEATURE_LIST_PATH)) {
    const loaded = loadJsonFile(WEB_FEATURE_LIST_PATH, 'apps/web/feature_list.json');
    if (loaded.ok && Array.isArray(loaded.data?.features)) {
      const active = loaded.data.features.find((f) => f && f.status === 'in_progress');
      if (active && typeof active.max_loc === 'number' && Number.isInteger(active.max_loc) && active.max_loc > 0) {
        return {
          maxLoc: active.max_loc,
          source: 'apps/web/feature_list.json',
          featureId: typeof active.id === 'string' ? active.id : null,
        };
      }
    }
  }

  return {
    maxLoc: DEFAULT_MAX_LOC,
    source: 'default',
    featureId: null,
  };
}

function resolveLocBaseCommit(explicitBaseRef) {
  const candidates = [];
  if (explicitBaseRef) {
    candidates.push(explicitBaseRef);
  }
  candidates.push('integracao/marcos', 'origin/main');

  for (const ref of candidates) {
    const mergeBaseProc = spawnSync('git', ['merge-base', 'HEAD', ref], {
      cwd: REPO_ROOT,
      encoding: 'utf8',
      windowsHide: true,
    });
    if (mergeBaseProc.status === 0) {
      const commit = (mergeBaseProc.stdout || '').trim();
      if (commit) {
        return { ok: true, baseRef: ref, baseCommit: commit };
      }
    }
  }

  // Fallback defensivo se nem integracao/marcos nem origin/main existirem
  for (const fallbackRef of ['main', 'HEAD']) {
    const revProc = spawnSync('git', ['rev-parse', '--verify', fallbackRef], {
      cwd: REPO_ROOT,
      encoding: 'utf8',
      windowsHide: true,
    });
    if (revProc.status === 0) {
      const commit = (revProc.stdout || '').trim();
      if (commit) {
        return { ok: true, baseRef: fallbackRef, baseCommit: commit };
      }
    }
  }

  return { ok: false, baseRef: null, baseCommit: null };
}

function countBufferLines(buf) {
  if (!buf || buf.length === 0) return 0;
  // Ignora arquivos binarios (byte NUL nos primeiros 8 KiB)
  const probeLen = Math.min(buf.length, 8192);
  for (let i = 0; i < probeLen; i += 1) {
    if (buf[i] === 0) return 0;
  }
  let lines = 0;
  for (let i = 0; i < buf.length; i += 1) {
    if (buf[i] === 0x0a) lines += 1;
  }
  if (buf[buf.length - 1] !== 0x0a) {
    lines += 1;
  }
  return lines;
}

function measureTaskLoc({ baseRef, maxLocInfo }) {
  const base = resolveLocBaseCommit(baseRef);
  const maxLoc = maxLocInfo.maxLoc;

  let trackedAdditions = 0;
  let deletions = 0;
  let untrackedLines = 0;
  let untrackedFilesCount = 0;
  const seenInDiff = new Set();
  let gitOk = base.ok;

  if (base.ok && base.baseCommit) {
    // Compara o merge-base diretamente com a arvore de trabalho (inclui commits da branch + staged + unstaged)
    const diffProc = spawnSync(
      'git',
      ['diff', '--numstat', '-z', base.baseCommit, '--', 'apps/web'],
      {
        cwd: REPO_ROOT,
        encoding: 'utf8',
        windowsHide: true,
        maxBuffer: 16 * 1024 * 1024,
      },
    );

    if (diffProc.status === 0 && typeof diffProc.stdout === 'string') {
      const tokens = diffProc.stdout.split('\0');
      for (let i = 0; i < tokens.length; i += 1) {
        const entry = tokens[i];
        if (!entry) continue;
        const match = /^(\d+|-)\t(\d+|-)\t(.*)$/.exec(entry);
        if (!match) continue;
        const addRaw = match[1];
        const delRaw = match[2];
        let filePath = match[3];
        if (filePath === '') {
          // Rename/copy em --numstat -z: <add>\t<del>\t\0<old>\0<new>\0
          i += 1; // ignora oldPath
          filePath = tokens[++i] ?? '';
        }
        const posixPath = toPosix(filePath);
        if (!posixPath.startsWith('apps/web/')) continue;
        const rel = posixPath.slice('apps/web/'.length);
        if (isIgnoredWebArtifact(rel)) continue;
        seenInDiff.add(posixPath);
        if (addRaw === '-' || delRaw === '-') continue;
        trackedAdditions += Number(addRaw);
        deletions += Number(delRaw);
      }
    } else {
      gitOk = false;
    }
  }

  // Conta linhas de arquivos novos nao rastreados em apps/web (respeitando .gitignore)
  const untrackedProc = spawnSync(
    'git',
    ['ls-files', '--others', '--exclude-standard', '-z', '--', 'apps/web'],
    {
      cwd: REPO_ROOT,
      encoding: 'utf8',
      windowsHide: true,
      maxBuffer: 16 * 1024 * 1024,
    },
  );

  if (untrackedProc.status === 0 && typeof untrackedProc.stdout === 'string') {
    for (const filePath of untrackedProc.stdout.split('\0')) {
      if (!filePath) continue;
      const posixPath = toPosix(filePath);
      if (!posixPath.startsWith('apps/web/')) continue;
      if (seenInDiff.has(posixPath)) continue;
      const rel = posixPath.slice('apps/web/'.length);
      if (isIgnoredWebArtifact(rel)) continue;
      const abs = path.join(REPO_ROOT, filePath);
      try {
        if (!fs.existsSync(abs) || !fs.statSync(abs).isFile()) continue;
        const buf = fs.readFileSync(abs);
        untrackedLines += countBufferLines(buf);
        untrackedFilesCount += 1;
      } catch {
        // ignora arquivo temporario removido durante a leitura
      }
    }
  } else {
    gitOk = false;
  }

  const additions = trackedAdditions + untrackedLines;
  const total = additions + deletions;
  const exceeded = total > maxLoc;

  return {
    git_ok: gitOk,
    base_ref: base.baseRef,
    base_commit: base.baseCommit,
    total,
    additions,
    tracked_additions: trackedAdditions,
    untracked_lines: untrackedLines,
    untracked_files: untrackedFilesCount,
    deletions,
    max_loc: maxLoc,
    max_loc_source: maxLocInfo.source,
    max_loc_feature_id: maxLocInfo.featureId,
    exceeded,
    warning: exceeded
      ? `LOC da tarefa (${total}) acima do teto (${maxLoc}); ${deletions} linha(s) sao apenas remocoes.`
      : null,
  };
}

function writeLocSummary(loc) {
  if (!loc) return;
  const untrackedDetail =
    loc.untracked_lines > 0 ? `, sendo ${loc.untracked_lines} em nao rastreados` : '';
  process.stderr.write(
    `LOC da tarefa: ${loc.total} / teto ${loc.max_loc} (+${loc.additions} adicoes${untrackedDetail}, -${loc.deletions} remocoes; so remocoes: ${loc.deletions})\n`,
  );
  if (loc.exceeded) {
    const excesso = loc.total - loc.max_loc;
    process.stderr.write(
      [
        '========================================================================',
        `AVISO: LOC da tarefa acima do teto (${loc.total} / teto ${loc.max_loc}; +${excesso} acima do teto)!`,
        `       Composicao: +${loc.additions} adicoes (${loc.untracked_lines} nao rastreados) e -${loc.deletions} remocoes (so remocoes: ${loc.deletions}).`,
        '       O comando nao falha por LOC; se o excesso nao vier de remocoes de codigo legado, reduza o escopo antes do commit.',
        '========================================================================',
        '',
      ].join('\n'),
    );
  }
}

function emitResult(payload, exitCode, { locReport = null } = {}) {
  process.stdout.write(`${JSON.stringify(payload, null, 2)}\n`);
  if (locReport) {
    writeLocSummary(locReport);
  }
  process.exit(exitCode);
}

function main() {
  const startedAt = Date.now();
  let opts;
  try {
    opts = parseArgs(process.argv.slice(2));
  } catch (err) {
    emitResult(
      {
        schema_version: '1.0.0',
        cadencia: 'cadencia-1',
        status: 'failed',
        duration_ms: Date.now() - startedAt,
        remaining_delta: {
          total: 1,
          previous_total: null,
          delta: null,
          stagnant_rounds: 0,
          breakdown: {
            feature_list_errors: 1,
            typecheck_errors: 0,
            eslint_errors: 0,
            vitest_failed: 0,
            agent_probes_failed: 0,
          },
        },
        stop_decision: {
          should_stop: true,
          reason: 'invalid_arguments',
          action: 'corrigir_argumentos',
        },
        error: err.message,
        executed_at: new Date().toISOString(),
      },
      2,
    );
  }

  if (opts.help) {
    printUsage();
    process.exit(0);
  }

  const defaultList = fs.existsSync(DEFAULT_FEATURE_LIST_PATH)
    ? DEFAULT_FEATURE_LIST_PATH
    : EXAMPLE_FEATURE_LIST_PATH;
  const featureListPath = resolveInputPath(opts.featureListPath, defaultList);
  const schemaPath = resolveInputPath(opts.schemaPath, DEFAULT_SCHEMA_PATH);
  const stateFilePath = opts.stateFile ? resolveInputPath(opts.stateFile, opts.stateFile) : null;

  const featureValidation = validateFeatureList(featureListPath, schemaPath);
  const limitsFromFile = featureValidation.session_limits || {};

  const maxRounds = Math.min(
    opts.maxRounds ?? limitsFromFile.max_rounds ?? HARD_MAX_ROUNDS,
    HARD_MAX_ROUNDS,
  );
  const maxTurns = Math.min(
    opts.maxTurns ?? limitsFromFile.max_turns ?? HARD_MAX_TURNS,
    HARD_MAX_TURNS,
  );
  const maxBudgetUsd = Math.min(
    opts.maxBudgetUsd ?? limitsFromFile.max_budget_usd ?? HARD_MAX_BUDGET_USD,
    HARD_MAX_BUDGET_USD,
  );
  const maxStagnantRounds =
    opts.maxStagnantRounds ?? limitsFromFile.max_stagnant_rounds ?? DEFAULT_MAX_STAGNANT_ROUNDS;

  const prevState = loadLoopState(stateFilePath);
  const round = opts.round ?? (typeof prevState?.last_round === 'number' ? prevState.last_round + 1 : 1);
  const previousTotal =
    opts.previousIssues ??
    (typeof prevState?.last_total_issues === 'number' ? prevState.last_total_issues : null);
  const priorStagnantRounds =
    opts.stagnantRounds ??
    (typeof prevState?.stagnant_rounds === 'number' ? prevState.stagnant_rounds : 0);

  const publicFeatureSummary = {
    path: featureValidation.path,
    schema_path: featureValidation.schema_path,
    valid: featureValidation.valid,
    active_feature_id: featureValidation.active_feature_id,
    counts: featureValidation.counts,
    errors: featureValidation.errors,
  };

  const baseLimitsSummary = {
    round,
    max_rounds: maxRounds,
    turns_used: opts.turnsUsed,
    max_turns: maxTurns,
    budget_used_usd: opts.budgetUsedUsd,
    max_budget_usd: maxBudgetUsd,
    stagnant_rounds: priorStagnantRounds,
    max_stagnant_rounds: maxStagnantRounds,
  };

  if (!featureValidation.valid) {
    const errCount = featureValidation.errors.length;
    emitResult(
      {
        schema_version: '1.0.0',
        cadencia: 'cadencia-1',
        status: 'failed',
        duration_ms: Date.now() - startedAt,
        remaining_delta: {
          total: errCount,
          previous_total: previousTotal,
          delta: previousTotal === null ? null : errCount - previousTotal,
          stagnant_rounds: priorStagnantRounds,
          breakdown: {
            feature_list_errors: errCount,
            typecheck_errors: 0,
            eslint_errors: 0,
            vitest_failed: 0,
            agent_probes_failed: 0,
          },
        },
        stop_decision: {
          should_stop: true,
          reason: 'feature_list_invalid',
          action: 'corrigir_feature_list',
          limits: baseLimitsSummary,
        },
        feature_list: publicFeatureSummary,
        checks: null,
        executed_at: new Date().toISOString(),
      },
      2,
    );
  }

  if (opts.validateOnly) {
    emitResult(
      {
        schema_version: '1.0.0',
        cadencia: 'cadencia-1',
        status: 'passed',
        duration_ms: Date.now() - startedAt,
        remaining_delta: {
          total: 0,
          previous_total: previousTotal,
          delta: previousTotal === null ? null : 0 - previousTotal,
          stagnant_rounds: 0,
          breakdown: {
            feature_list_errors: 0,
            typecheck_errors: 0,
            eslint_errors: 0,
            vitest_failed: 0,
            agent_probes_failed: 0,
          },
        },
        stop_decision: {
          should_stop: false,
          reason: null,
          action: 'feature_list_valido',
          limits: baseLimitsSummary,
        },
        feature_list: publicFeatureSummary,
        checks: null,
        executed_at: new Date().toISOString(),
      },
      0,
    );
  }

  // Checagem preventiva de limites antes de gastar CPU/tokens na volta
  let precheckStopReason = null;
  if (opts.budgetUsedUsd >= maxBudgetUsd) {
    precheckStopReason = 'budget_exceeded';
  } else if (opts.turnsUsed >= maxTurns) {
    precheckStopReason = 'max_turns_reached';
  } else if (round > maxRounds) {
    precheckStopReason = 'max_rounds_reached';
  }

  if (precheckStopReason) {
    const totalCarry = previousTotal ?? 1;
    emitResult(
      {
        schema_version: '1.0.0',
        cadencia: 'cadencia-1',
        status: 'stopped',
        duration_ms: Date.now() - startedAt,
        remaining_delta: {
          total: totalCarry,
          previous_total: previousTotal,
          delta: previousTotal === null ? null : 0,
          stagnant_rounds: priorStagnantRounds,
          breakdown: {
            feature_list_errors: 0,
            typecheck_errors: 0,
            eslint_errors: 0,
            vitest_failed: 0,
            agent_probes_failed: 0,
          },
        },
        stop_decision: {
          should_stop: true,
          reason: precheckStopReason,
          action: 'escalar_revisao_humana',
          limits: baseLimitsSummary,
        },
        feature_list: publicFeatureSummary,
        checks: null,
        executed_at: new Date().toISOString(),
      },
      3,
    );
  }

  const changedState = collectChangedWebState(opts.baseRef);
  const typecheck = runTypecheck();
  const eslint = runEslintIncremental({
    eslintAll: opts.eslintAll,
    baseRef: opts.baseRef,
    changedState,
  });
  const vitest = runVitestSuite({
    vitestMode: opts.vitestMode,
    changedState,
  });
  const agentProbes = runAgentProbes({
    activeFeature: featureValidation.active_feature,
    skipProbes: opts.skipProbes,
  });

  const breakdown = {
    feature_list_errors: 0,
    typecheck_errors: typecheck.error_count,
    eslint_errors: eslint.error_count,
    vitest_failed: vitest.failed_tests,
    agent_probes_failed: agentProbes.failed_tests,
  };

  const totalIssues =
    breakdown.feature_list_errors +
    breakdown.typecheck_errors +
    breakdown.eslint_errors +
    breakdown.vitest_failed +
    breakdown.agent_probes_failed;

  const delta = previousTotal === null ? null : totalIssues - previousTotal;

  let stagnantRounds = 0;
  if (totalIssues > 0) {
    if (previousTotal !== null && totalIssues >= previousTotal) {
      stagnantRounds = priorStagnantRounds + 1;
    } else {
      stagnantRounds = 0;
    }
  }

  let status = 'retry';
  let shouldStop = false;
  let stopReason = null;
  let action = 'continuar_cadencia_1';
  let exitCode = 1;

  if (totalIssues === 0) {
    status = 'passed';
    shouldStop = true;
    stopReason = 'green';
    action = 'avancar_cadencia_2';
    exitCode = 0;
  } else if (round >= maxRounds) {
    status = 'stopped';
    shouldStop = true;
    stopReason = 'max_rounds_reached';
    action = 'escalar_revisao_humana';
    exitCode = 3;
  } else if (stagnantRounds >= maxStagnantRounds) {
    status = 'stopped';
    shouldStop = true;
    stopReason = 'stagnated';
    action = 'escalar_revisao_humana';
    exitCode = 3;
  }

  const executedAt = new Date().toISOString();
  const durationMs = Date.now() - startedAt;

  if (stateFilePath) {
    const history = Array.isArray(prevState?.history) ? [...prevState.history] : [];
    history.push({
      round,
      status,
      total_issues: totalIssues,
      delta,
      stagnant_rounds: stagnantRounds,
      duration_ms: durationMs,
      executed_at: executedAt,
    });
    saveLoopState(stateFilePath, {
      active_feature_id: featureValidation.active_feature_id,
      last_round: round,
      last_total_issues: totalIssues,
      stagnant_rounds: stagnantRounds,
      updated_at: executedAt,
      history: history.slice(-20),
    });
  }

  const maxLocInfo = resolveMaxLoc(opts);
  const locReport = measureTaskLoc({
    baseRef: opts.baseRef,
    maxLocInfo,
  });

  emitResult(
    {
      schema_version: '1.0.0',
      cadencia: 'cadencia-1',
      status,
      duration_ms: durationMs,
      remaining_delta: {
        total: totalIssues,
        previous_total: previousTotal,
        delta,
        stagnant_rounds: stagnantRounds,
        breakdown,
      },
      stop_decision: {
        should_stop: shouldStop,
        reason: stopReason,
        action,
        limits: {
          ...baseLimitsSummary,
          stagnant_rounds: stagnantRounds,
        },
      },
      loc: locReport,
      feature_list: publicFeatureSummary,
      checks: {
        typecheck,
        eslint,
        vitest,
        agent_probes: agentProbes,
      },
      executed_at: executedAt,
    },
    exitCode,
    { locReport },
  );
}

main();
