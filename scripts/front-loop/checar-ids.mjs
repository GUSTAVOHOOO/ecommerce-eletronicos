#!/usr/bin/env node
/**
 * Checador deterministico de IDs citados em especificacoes e documentos.
 *
 * Verifica se todo ID citado (incluindo intervalos expandidos como `RN-CON-01..04`,
 * `FORM-01..19`, `AUTH-01..02, 04..10` e `STACK-01 a STACK-06`):
 *   (a) esta DEFINIDO no(s) arquivo(s)-casa da familia em `docs/indice-de-ids.md`
 *   (b) NAO esta em `.claude/skills/frontend-web/references/removidas.md`
 *
 * Uso:
 *   node scripts/front-loop/checar-ids.mjs [opcoes] [arquivos...]
 *
 * Marcador para ignorar trechos historicos (em linhas proprias):
 *   <!-- check-ids:ignorar-inicio -->
 *   ... linhas ignoradas ...
 *   <!-- check-ids:ignorar-fim -->
 *
 * Sem arquivos, checa:
 *   - docs/piloto-loop/baseline-marco1.md
 *   - docs/plano-de-implementacao.md
 *
 * Codigos de saida:
 *   0 = nenhum problema encontrado
 *   1 = ID sem definicao, ID removido ou erro de uso/arquivo
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseReference } from '../../.claude/skills/frontend-web/scripts/consultar.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
export const REPO_ROOT = path.resolve(__dirname, '../..');

export const DEFAULT_TARGET_FILES = [
  'docs/piloto-loop/baseline-marco1.md',
  'docs/plano-de-implementacao.md',
];

const SKILL_REFERENCES_DIR = '.claude/skills/frontend-web/references';
const REMOVIDAS_FILE = `${SKILL_REFERENCES_DIR}/removidas.md`;
const IGNORE_START_MARKER = '<!-- check-ids:ignorar-inicio -->';
const IGNORE_END_MARKER = '<!-- check-ids:ignorar-fim -->';

const ID_CORE =
  '(?:(?:RN|UC|RF|RNF|TC)-[A-Z]{3}-\\d{2}|M\\d+-(?:BE|FE)-\\d{2}|ADR-\\d{4}|(?:API|AUTH|COMP|CSS|DEC|FORM|JS|PROD|ROTA|STACK|MT|TR|D|P)-\\d{2}|T\\d{2}[ab]?)';

const ID_RE = new RegExp(`(?<![A-Za-z0-9-])${ID_CORE}(?![A-Za-z0-9-])`, 'g');
const ID_START_RE = new RegExp(`^${ID_CORE}(?![A-Za-z0-9-])`);

/**
 * Mapa familia -> arquivo(s)-casa e extrator de definicoes.
 * Fonte canonica: `docs/indice-de-ids.md`.
 */
export const FAMILY_HOME_MAP = [
  {
    family: 'RN-',
    match: (id) => /^RN-[A-Z]{3}-\d{2}$/.test(id),
    files: ['docs/regras-de-negocio.md'],
    definitionRegex: /^\|\s*(RN-[A-Z]{3}-\d{2})\s*\|/,
  },
  {
    family: 'UC-',
    match: (id) => /^UC-[A-Z]{3}-\d{2}$/.test(id),
    dir: 'docs/casos-de-uso',
    fileFilter: (name) => /^\d{2}-.*\.md$/.test(name),
    definitionRegex: /^#{1,6}\s+(UC-[A-Z]{3}-\d{2})\b/,
  },
  {
    family: 'RF-',
    match: (id) => /^RF-[A-Z]{3}-\d{2}$/.test(id),
    files: ['docs/requisitos/funcionais.md'],
    definitionRegex: /^\|\s*(RF-[A-Z]{3}-\d{2})\s*\|/,
  },
  {
    family: 'RNF-',
    match: (id) => /^RNF-[A-Z]{3}-\d{2}$/.test(id),
    files: ['docs/requisitos/nao-funcionais.md'],
    definitionRegex: /^\|\s*(RNF-[A-Z]{3}-\d{2})\s*\|/,
  },
  {
    family: 'TC-',
    match: (id) => /^TC-[A-Z]{3}-\d{2}$/.test(id),
    files: ['docs/requisitos/casos-de-teste.md'],
    definitionRegex: /^#{1,6}\s+(TC-[A-Z]{3}-\d{2})\b/,
  },
  {
    family: 'M0..M4-{BE|FE}-',
    match: (id) => /^M\d+-(?:BE|FE)-\d{2}$/.test(id),
    files: ['docs/plano-de-implementacao.md'],
    definitionRegex: /^\|\s*`?(M[0-4]-(?:BE|FE)-\d{2})`?\s*\|/,
  },
  {
    family: 'ADR-',
    match: (id) => /^ADR-\d{4}$/.test(id),
    dir: 'docs/adr',
    fileFilter: (name) => /^\d{4}-.*\.md$/.test(name),
    filenameIdRegex: /^(\d{4})-.*\.md$/,
    filenameIdPrefix: 'ADR-',
    definitionRegex: /^#{1,6}\s+.*?\b(ADR-\d{4})\b/,
  },
  {
    family: 'MT-',
    match: (id) => /^MT-\d{2}$/.test(id),
    files: ['docs/piloto-loop/baseline-marco1.md'],
    definitionRegex: /^\s*(?:\d+\.|[-*])\s+\*\*`?(MT-\d{2})`?\b/,
  },
  {
    family: 'TR-',
    match: (id) => /^TR-\d{2}$/.test(id),
    files: ['docs/piloto-loop/registro-tracos.template.md'],
    definitionRegex: /^\|\s*`?(TR-\d{2})`?\s*\|/,
  },
  {
    family: 'D-',
    match: (id) => /^D-\d{2}$/.test(id),
    files: ['docs/decisoes.md'],
    definitionRegex: /^\|\s*(D-\d{2})\s*\|/,
  },
  {
    family: 'P-',
    match: (id) => /^P-\d{2}$/.test(id),
    files: ['docs/pendencias.md'],
    definitionRegex: /^\|\s*(P-\d{2})\s*\|/,
  },
  {
    family: 'T01..T20',
    match: (id) => /^T\d{2}[ab]?$/.test(id),
    files: ['docs/plano-self-improving-loop.md'],
    definitionRegex: /^(?:\|\s*|#{1,6}\s+)(T\d{2}[ab]?)\b/,
  },
  {
    family: 'API-',
    match: (id) => /^API-\d{2}$/.test(id),
    skillFiles: [
      'dados-api/camada-servico.md',
      'dados-api/cliente-http.md',
      'dados-api/erros.md',
      'dados-api/estados-da-tela.md',
      'dados-api/leitura-e-cache.md',
    ],
  },
  {
    family: 'AUTH-',
    match: (id) => /^AUTH-\d{2}$/.test(id),
    skillFiles: [
      'auth-sessao/permissoes.md',
      'auth-sessao/sessao-e-login.md',
      'auth-sessao/verificacao.md',
    ],
  },
  {
    family: 'COMP-',
    match: (id) => /^COMP-\d{2}$/.test(id),
    skillFiles: [
      'componentes/estado-listas-jsx.md',
      'componentes/estrutura.md',
      'componentes/props-e-tipos.md',
    ],
  },
  {
    family: 'CSS-',
    match: (id) => /^CSS-\d{2}$/.test(id),
    skillFiles: [
      'estilo/layout-semantica.md',
      'estilo/tailwind.md',
      'estilo/tema-e-tokens.md',
    ],
  },
  {
    family: 'DEC-',
    match: (id) => /^DEC-\d{2}$/.test(id),
    skillFiles: [
      'stack/bibliotecas.md',
      'stack/decisoes-de-produto.md',
      'stack/next-e-estrutura.md',
      'testes/unitarios-vitest.md',
    ],
  },
  {
    family: 'FORM-',
    match: (id) => /^FORM-\d{2}$/.test(id),
    skillFiles: [
      'formularios/campos-acessiveis.md',
      'formularios/rhf-basico.md',
      'formularios/schemas-zod.md',
      'formularios/servidor.md',
    ],
  },
  {
    family: 'JS-',
    match: (id) => /^JS-\d{2}$/.test(id),
    skillFiles: ['componentes/javascript-base.md'],
  },
  {
    family: 'PROD-',
    match: (id) => /^PROD-\d{2}$/.test(id),
    skillFiles: [
      'producao/acessibilidade.md',
      'producao/ambiente-e-erros.md',
      'producao/listas-e-mutacoes.md',
      'producao/performance.md',
      'producao/seguranca-http.md',
      'producao/seo.md',
      'producao/tema-escuro.md',
      'testes/e2e-playwright.md',
    ],
  },
  {
    family: 'ROTA-',
    match: (id) => /^ROTA-\d{2}$/.test(id),
    skillFiles: [
      'rotas/estrutura.md',
      'rotas/layouts-e-componentes.md',
      'rotas/loading-erro-404.md',
      'rotas/navegacao.md',
      'rotas/parametros.md',
      'rotas/url-e-filtros.md',
    ],
  },
  {
    family: 'STACK-',
    match: (id) => /^STACK-\d{2}$/.test(id),
    skillFiles: [
      'stack/bibliotecas.md',
      'stack/next-e-estrutura.md',
    ],
  },
];

function toPosix(p) {
  return p.replace(/\\/g, '/');
}

function escapeRegExp(text) {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function splitId(id) {
  const match = id.match(/^(.+?)(\d+)([ab]?)$/);
  if (!match) return null;
  return {
    prefix: match[1],
    numStr: match[2],
    suffix: match[3],
    num: Number.parseInt(match[2], 10),
    width: match[2].length,
  };
}

function expandRange(prefix, width, startNum, endNum) {
  if (endNum < startNum || endNum - startNum > 200) {
    return [
      `${prefix}${String(startNum).padStart(width, '0')}`,
      `${prefix}${String(endNum).padStart(width, '0')}`,
    ];
  }
  const expanded = [];
  for (let n = startNum; n <= endNum; n += 1) {
    expanded.push(`${prefix}${String(n).padStart(width, '0')}`);
  }
  return expanded;
}

/**
 * Extrai IDs de uma linha, expandindo intervalos (`RN-CON-01..04`,
 * `AUTH-01..02, 04..10`, `` `API-01`..`19` ``, `STACK-01 a STACK-06`).
 */
export function extractIdsFromLine(line) {
  const results = [];
  let searchFrom = 0;

  while (searchFrom < line.length) {
    ID_RE.lastIndex = searchFrom;
    const match = ID_RE.exec(line);
    if (!match) break;

    const fullId = match[0];
    const parts = splitId(fullId);
    if (!parts) {
      results.push(fullId);
      searchFrom = match.index + fullId.length;
      continue;
    }

    const { prefix, suffix, num, width } = parts;
    let cursor = match.index + fullId.length;
    if (suffix) {
      results.push(fullId);
      searchFrom = cursor;
      continue;
    }

    let backticksBefore = 0;
    for (let i = 0; i < match.index; i += 1) {
      if (line[i] === '`') backticksBefore += 1;
    }
    let inBacktick = backticksBefore % 2 === 1;

    const pEsc = escapeRegExp(prefix);
    const tailDotRe = new RegExp(
      `^(\`?)\\s*\\.\\.\\s*(\`?)(?:${pEsc}(\\d{2,4})|(\\d{2,4}))(?![A-Za-z0-9-])`,
    );
    const tailARe = new RegExp(
      `^(\`?)\\s+a\\s+(\`?)${pEsc}(\\d{2,4})(?![A-Za-z0-9-])`,
    );

    const restAfterId = line.slice(cursor);
    const dotMatch = restAfterId.match(tailDotRe);
    if (dotMatch) {
      if (dotMatch[1]) inBacktick = !inBacktick;
      if (dotMatch[2]) inBacktick = !inBacktick;
      const endNum = Number.parseInt(dotMatch[3] ?? dotMatch[4], 10);
      results.push(...expandRange(prefix, width, num, endNum));
      cursor += dotMatch[0].length;
    } else {
      const aMatch = restAfterId.match(tailARe);
      if (aMatch) {
        if (aMatch[1]) inBacktick = !inBacktick;
        if (aMatch[2]) inBacktick = !inBacktick;
        const endNum = Number.parseInt(aMatch[3], 10);
        results.push(...expandRange(prefix, width, num, endNum));
        cursor += aMatch[0].length;
      } else {
        results.push(fullId);
      }
    }

    while (cursor < line.length) {
      const rest = line.slice(cursor);
      const commaMatch = rest.match(/^(`?)\s*,\s*(`?)/);
      if (!commaMatch) break;

      let nextInBacktick = inBacktick;
      if (commaMatch[1]) nextInBacktick = !nextInBacktick;
      if (commaMatch[2]) nextInBacktick = !nextInBacktick;

      const afterComma = rest.slice(commaMatch[0].length);
      if (ID_START_RE.test(afterComma)) break;

      const contRange = afterComma.match(
        /^(\d{2,4})(`?)\s*\.\.\s*(`?)(\d{2,4})(?![A-Za-z0-9-])/,
      );
      if (contRange) {
        inBacktick = nextInBacktick;
        if (contRange[2]) inBacktick = !inBacktick;
        if (contRange[3]) inBacktick = !inBacktick;
        results.push(
          ...expandRange(
            prefix,
            width,
            Number.parseInt(contRange[1], 10),
            Number.parseInt(contRange[4], 10),
          ),
        );
        cursor += commaMatch[0].length + contRange[0].length;
        continue;
      }

      if (nextInBacktick) {
        const contSingle = afterComma.match(/^(\d{2,4})(?![A-Za-z0-9-])/);
        if (contSingle) {
          inBacktick = nextInBacktick;
          results.push(`${prefix}${contSingle[1].padStart(width, '0')}`);
          cursor += commaMatch[0].length + contSingle[0].length;
          continue;
        }
      }

      break;
    }

    searchFrom = cursor;
  }

  return results;
}

function collectMarkdownDefinitions(filePath, definitionRegex, targetSet) {
  if (!fs.existsSync(filePath)) return;
  const lines = fs.readFileSync(filePath, 'utf8').split(/\r?\n/);
  let fence = null;

  for (const line of lines) {
    const delimiter = line.match(/^ {0,3}(`{3,}|~{3,})/);
    if (delimiter) {
      const marker = delimiter[1];
      if (!fence) fence = marker;
      else if (
        marker[0] === fence[0] &&
        marker.length >= fence.length &&
        line.trim() === marker
      ) {
        fence = null;
      }
      continue;
    }
    if (fence) continue;

    const match = line.match(definitionRegex);
    if (match) targetSet.add(match[1]);
  }
}

/**
 * Carrega definicoes canonicas por familia e IDs removidos em `removidas.md`.
 */
export function loadCatalog(repoRoot = REPO_ROOT) {
  const definedByFamily = new Map();

  for (const def of FAMILY_HOME_MAP) {
    const ids = new Set();

    if (def.files) {
      for (const relFile of def.files) {
        collectMarkdownDefinitions(
          path.join(repoRoot, relFile),
          def.definitionRegex,
          ids,
        );
      }
    }

    if (def.dir) {
      const absDir = path.join(repoRoot, def.dir);
      if (fs.existsSync(absDir)) {
        for (const name of fs.readdirSync(absDir).sort()) {
          if (def.fileFilter && !def.fileFilter(name)) continue;
          if (def.filenameIdRegex) {
            const nameMatch = name.match(def.filenameIdRegex);
            if (nameMatch) ids.add(`${def.filenameIdPrefix}${nameMatch[1]}`);
          }
          collectMarkdownDefinitions(
            path.join(absDir, name),
            def.definitionRegex,
            ids,
          );
        }
      }
    }

    if (def.skillFiles) {
      for (const relSkillFile of def.skillFiles) {
        const absFile = path.join(repoRoot, SKILL_REFERENCES_DIR, relSkillFile);
        if (!fs.existsSync(absFile)) continue;
        const text = fs.readFileSync(absFile, 'utf8');
        for (const rule of parseReference(text, relSkillFile)) {
          if (def.match(rule.id)) ids.add(rule.id);
        }
      }
    }

    definedByFamily.set(def.family, ids);
  }

  const removedIds = new Set();
  const removidasAbs = path.join(repoRoot, REMOVIDAS_FILE);
  if (fs.existsSync(removidasAbs)) {
    const text = fs.readFileSync(removidasAbs, 'utf8');
    for (const rule of parseReference(text, 'removidas.md')) {
      removedIds.add(rule.id);
    }
  }

  return { definedByFamily, removedIds };
}

export function findFamilyDef(id) {
  return FAMILY_HOME_MAP.find((def) => def.match(id)) ?? null;
}

function formatDisplayPath(absPath, repoRoot, cwd) {
  const relFromRoot = path.relative(repoRoot, absPath);
  if (
    relFromRoot &&
    !relFromRoot.startsWith('..') &&
    !path.isAbsolute(relFromRoot)
  ) {
    return toPosix(relFromRoot);
  }
  const relFromCwd = path.relative(cwd, absPath);
  if (relFromCwd && !relFromCwd.startsWith('..')) {
    return toPosix(relFromCwd);
  }
  return toPosix(absPath);
}

/**
 * Verifica uma lista de arquivos (caminhos absolutos ou relativos).
 */
export function checkFiles(
  fileInputs,
  { repoRoot = REPO_ROOT, cwd = process.cwd(), catalog = null } = {},
) {
  const resolvedCatalog = catalog ?? loadCatalog(repoRoot);
  const problemas = [];
  const checkedFiles = [];
  let totalChecados = 0;

  for (const input of fileInputs) {
    const cwdCandidate = path.resolve(cwd, input);
    const rootCandidate = path.resolve(repoRoot, input);
    const absPath = fs.existsSync(cwdCandidate)
      ? cwdCandidate
      : fs.existsSync(rootCandidate)
        ? rootCandidate
        : null;

    if (!absPath || !fs.statSync(absPath).isFile()) {
      return {
        ok: false,
        error: `Arquivo nao encontrado: ${input}`,
        arquivos: checkedFiles,
        total_checados: totalChecados,
        total_problemas: problemas.length,
        problemas,
      };
    }

    const displayPath = formatDisplayPath(absPath, repoRoot, cwd);
    checkedFiles.push(displayPath);

    const lines = fs.readFileSync(absPath, 'utf8').split(/\r?\n/);
    let ignoring = false;
    for (let idx = 0; idx < lines.length; idx += 1) {
      const trimmed = lines[idx].trim();
      if (trimmed === IGNORE_START_MARKER) {
        ignoring = true;
        continue;
      }
      if (trimmed === IGNORE_END_MARKER) {
        ignoring = false;
        continue;
      }
      if (ignoring) continue;

      const lineNum = idx + 1;
      const ids = extractIdsFromLine(lines[idx]);
      const seenOnLine = new Set();

      for (const id of ids) {
        totalChecados += 1;
        if (seenOnLine.has(id)) continue;
        seenOnLine.add(id);

        if (resolvedCatalog.removedIds.has(id)) {
          const fam = findFamilyDef(id);
          problemas.push({
            id,
            arquivo: displayPath,
            linha: lineNum,
            problema: 'removido',
            familia: fam ? fam.family : null,
          });
          continue;
        }

        const fam = findFamilyDef(id);
        const famSet = fam
          ? resolvedCatalog.definedByFamily.get(fam.family)
          : null;
        if (!famSet || !famSet.has(id)) {
          problemas.push({
            id,
            arquivo: displayPath,
            linha: lineNum,
            problema: 'sem definicao',
            familia: fam ? fam.family : null,
          });
        }
      }
    }
  }

  return {
    ok: problemas.length === 0,
    arquivos: checkedFiles,
    total_checados: totalChecados,
    total_problemas: problemas.length,
    problemas,
  };
}

function printUsage() {
  process.stdout.write(`Uso:
  node scripts/front-loop/checar-ids.mjs [opcoes] [arquivos...]

Opcoes:
  --json       Imprime saida estruturada em JSON
  -h, --help   Exibe esta ajuda

Padrao sem arquivos:
  ${DEFAULT_TARGET_FILES.join('\n  ')}
`);
}

function parseCliArgs(argv) {
  const files = [];
  let json = false;
  let help = false;

  for (const arg of argv) {
    if (arg === '--') continue;
    if (arg === '--json') {
      json = true;
      continue;
    }
    if (arg === '-h' || arg === '--help') {
      help = true;
      continue;
    }
    if (arg.startsWith('-')) {
      return { error: `Opcao desconhecida: ${arg}`, files, json, help };
    }
    files.push(arg);
  }

  return { error: null, files, json, help };
}

function formatTextReport(report) {
  const lines = [];
  for (const item of report.problemas) {
    lines.push(
      `${item.id} | ${item.arquivo}:${item.linha} | ${item.problema}`,
    );
  }
  lines.push(
    `Resumo: ${report.total_checados} IDs checados em ${report.arquivos.length} arquivo(s), ${report.total_problemas} problema(s).`,
  );
  return `${lines.join('\n')}\n`;
}

function main(argv) {
  const parsed = parseCliArgs(argv);
  if (parsed.help) {
    printUsage();
    return 0;
  }
  if (parsed.error) {
    if (parsed.json) {
      process.stdout.write(
        `${JSON.stringify({ ok: false, error: parsed.error }, null, 2)}\n`,
      );
    } else {
      process.stderr.write(`${parsed.error}\n`);
    }
    return 1;
  }

  const targets =
    parsed.files.length > 0 ? parsed.files : DEFAULT_TARGET_FILES;
  const report = checkFiles(targets);

  if (report.error) {
    if (parsed.json) {
      process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
    } else {
      process.stderr.write(`${report.error}\n`);
    }
    return 1;
  }

  if (parsed.json) {
    process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
  } else {
    process.stdout.write(formatTextReport(report));
  }

  return report.ok ? 0 : 1;
}

if (
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  process.exitCode = main(process.argv.slice(2));
}
