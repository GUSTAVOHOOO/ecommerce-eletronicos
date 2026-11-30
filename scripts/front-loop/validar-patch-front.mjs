#!/usr/bin/env node
/**
 * Validador fail-closed de patches do front-end (Camada 4 — CI two-job, T15b).
 *
 * Responsabilidades:
 * 1. Inspecionar o patch com `git apply --numstat -z` e `git apply --summary`
 *    (mesmo parser que o `git apply` usará ao aplicar o patch no Job 2).
 * 2. Aceitar mudanças SOMENTE nas pastas de front-end permitidas dentro de `apps/web/`:
 *    - `apps/web/app/`
 *    - `apps/web/components/`
 *    - `apps/web/lib/`
 *    - `apps/web/__tests__/`
 *    - `apps/web/e2e/` (exceto `holdout/` e `__screenshots__/`)
 *    - `apps/web/public/`
 * 3. Recusar explicitamente (fail-closed, exit 2):
 *    - `holdout/` e `__screenshots__/` (oráculos e baselines visuais imutáveis)
 *    - `apps/api/` (back-end do Caio)
 *    - `packages/contrato/` e `docs/contrato/` (contrato OpenAPI compartilhado)
 *    - `.github/` (workflows, CODEOWNERS e templates)
 *    - `infra/`, `docker-compose*`, `Dockerfile*`
 *    - Lockfiles (`pnpm-lock.yaml`, `package-lock.json`, `yarn.lock`, `bun.lock*`)
 *      e manifestos de dependências (`package.json`, `pnpm-workspace.yaml`, `apps/web/package.json`)
 *    - Configs e memória de agentes (`.claude/`, `.codex/`, `.agents/`, `.gemini/`,
 *      `.cursor/`, `.hyperresearch/`, `AGENTS.md`, `CLAUDE.md`, `GEMINI.md`, `.mcp.json`)
 *    - Configs de guardrails/oráculos/build de `apps/web/` (`eslint.config.*`,
 *      `playwright.config.*`, `next.config.*`, `tsconfig.json`, `vitest.config.*`, etc.)
 *    - `apps/web/src/` (proibido pela decisão STACK-01)
 *    - Arquivos `.env*`
 *    - Symlinks (`mode 120000`), submódulos (`mode 160000`), travessia (`..`),
 *      caminhos absolutos, barras invertidas (`\`), patches vazios ou malformados.
 * 4. Opcionalmente validar aplicação limpa (`--check-apply`) e teto de LOC (`--max-loc <n>`).
 *
 * Códigos de saída:
 *   0 = patch aceito
 *   2 = patch recusado (violação de escopo, segurança, formato, argumentos ou erro — fail-closed)
 */

import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, '../..');

export const EXIT_ACCEPTED = 0;
export const EXIT_REJECTED = 2;

export const ALLOWED_WEB_PREFIXES = [
  'apps/web/app/',
  'apps/web/components/',
  'apps/web/lib/',
  'apps/web/__tests__/',
  'apps/web/e2e/',
  'apps/web/public/',
];

const LOCKFILE_BASENAMES = new Set([
  'pnpm-lock.yaml',
  'package-lock.json',
  'yarn.lock',
  'bun.lock',
  'bun.lockb',
  'npm-shrinkwrap.json',
]);

const MANIFEST_PATHS = new Set([
  'package.json',
  'pnpm-workspace.yaml',
  'apps/web/package.json',
  'apps/api/package.json',
  'packages/contrato/package.json',
]);

const AGENT_DIR_NAMES = new Set([
  '.claude',
  '.codex',
  '.agents',
  '.gemini',
  '.cursor',
  '.hyperresearch',
  '.windsurf',
  '.opencode',
]);

const AGENT_FILE_BASENAMES = new Set([
  'agents.md',
  'claude.md',
  'gemini.md',
  '.mcp.json',
  'mcp.json',
  '.cursorrules',
  '.clinerules',
]);

const FORBIDDEN_WEB_CONFIG_PATTERNS = [
  /^apps\/web\/eslint\.config\./,
  /^apps\/web\/playwright\.config\./,
  /^apps\/web\/next\.config\./,
  /^apps\/web\/tsconfig(?:\..+)?\.json$/,
  /^apps\/web\/vitest\.config\./,
  /^apps\/web\/vitest\.setup\./,
  /^apps\/web\/lighthouserc\./,
  /^apps\/web\/stryker\.config\./,
  /^apps\/web\/postcss\.config\./,
  /^apps\/web\/tailwind\.config\./,
  /^apps\/web\/components\.json$/,
];

function printUsage() {
  const usage = `Uso:
  node scripts/front-loop/validar-patch-front.mjs <caminho-patch.diff | -> [opcoes]

Opcoes:
  --stdin           Le o patch da entrada padrao (equivalente a passar "-")
  --check-apply     Verifica tambem se o patch aplica sem conflitos (git apply --check)
  --max-loc <n>     Recusa patches cuja soma (adicoes + remocoes) exceda <n> linhas
  --json            Imprime relatorio estruturado em JSON
  -h, --help        Exibe esta ajuda

Codigos de saida:
  0  Patch aceito (somente pastas permitidas de apps/web/)
  2  Patch recusado (fail-closed)
`;
  process.stderr.write(usage);
}

export function parseArgs(argv) {
  const opts = {
    patchPath: null,
    fromStdin: false,
    checkApply: false,
    maxLoc: null,
    json: false,
    help: false,
  };

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--') {
      if (i + 1 < argv.length && !opts.patchPath) {
        opts.patchPath = argv[++i];
      }
      continue;
    }
    switch (arg) {
      case '-h':
      case '--help':
        opts.help = true;
        break;
      case '--stdin':
        opts.fromStdin = true;
        break;
      case '--check-apply':
        opts.checkApply = true;
        break;
      case '--json':
        opts.json = true;
        break;
      case '--max-loc': {
        if (i + 1 >= argv.length) {
          throw new Error('Opcao --max-loc exige um numero inteiro positivo.');
        }
        const raw = argv[++i];
        const parsed = Number(raw);
        if (!Number.isInteger(parsed) || parsed < 1) {
          throw new Error(`Valor invalido para --max-loc: "${raw}" (esperado inteiro >= 1).`);
        }
        opts.maxLoc = parsed;
        break;
      }
      case '-':
        opts.fromStdin = true;
        break;
      default:
        if (arg.startsWith('-')) {
          throw new Error(`Opcao desconhecida: "${arg}". Use --help para ver a sintaxe.`);
        }
        if (opts.patchPath) {
          throw new Error(`Apenas um arquivo de patch pode ser informado por execucao (extra: "${arg}").`);
        }
        opts.patchPath = arg;
        break;
    }
  }

  return opts;
}

/**
 * Valida um único caminho extraído de um patch git.
 * Retorna `{ allowed: true }` ou `{ allowed: false, code, reason }`.
 */
export function validatePath(rawPath) {
  if (typeof rawPath !== 'string' || rawPath.length === 0) {
    return {
      allowed: false,
      code: 'CAMINHO_INVALIDO',
      reason: 'Caminho vazio encontrado no patch.',
    };
  }

  if (/[\x00-\x1f\x7f]/.test(rawPath)) {
    return {
      allowed: false,
      code: 'CAMINHO_INVALIDO',
      reason: `Caminho contem caracteres de controle proibidos: "${rawPath}".`,
    };
  }

  if (rawPath.includes('\\')) {
    return {
      allowed: false,
      code: 'BARRA_INVERTIDA',
      reason: `Caminho com barra invertida ("\\") nao permitido em patch POSIX: "${rawPath}".`,
    };
  }

  if (rawPath.startsWith('/') || /^[a-zA-Z]:/.test(rawPath)) {
    return {
      allowed: false,
      code: 'CAMINHO_ABSOLUTO',
      reason: `Caminho absoluto proibido no patch: "${rawPath}".`,
    };
  }

  const rawSegments = rawPath.split('/');
  if (rawSegments.some((seg) => seg === '' || seg === '.' || seg === '..')) {
    return {
      allowed: false,
      code: 'TRAVESSIA_CAMINHO',
      reason: `Caminho com travessia (".." / ".") ou separador vazio proibido: "${rawPath}".`,
    };
  }

  const lower = rawPath.toLowerCase();
  const segments = lower.split('/');
  const basename = segments[segments.length - 1];

  // 1. Arquivos .env* em qualquer nível
  if (basename === '.env' || basename.startsWith('.env.')) {
    return {
      allowed: false,
      code: 'ARQUIVO_ENV_PROIBIDO',
      reason: `Arquivo de ambiente "${rawPath}" e proibido em patches de agente.`,
    };
  }

  // 2. Lockfiles e manifestos de dependências
  if (LOCKFILE_BASENAMES.has(basename)) {
    return {
      allowed: false,
      code: 'LOCKFILE_PROIBIDO',
      reason: `Alteracao em lockfile ("${rawPath}") recusada — exige revisao humana e decisao STACK-06.`,
    };
  }

  if (MANIFEST_PATHS.has(lower)) {
    return {
      allowed: false,
      code: 'MANIFESTO_DEPENDENCIAS_PROIBIDO',
      reason: `Alteracao em manifesto de dependencias ("${rawPath}") recusada — exige revisao humana (STACK-06).`,
    };
  }

  // 3. Configurações e memória de agentes (quarentena / anti-tampering)
  if (
    segments.some((seg) => AGENT_DIR_NAMES.has(seg)) ||
    AGENT_FILE_BASENAMES.has(basename)
  ) {
    return {
      allowed: false,
      code: 'CONFIG_AGENTE_PROIBIDA',
      reason: `Alteracao em configuracao/memoria de agente ("${rawPath}") recusada (quarentena e anti-tampering).`,
    };
  }

  // 4. Workflows e governança em .github/
  if (segments[0] === '.github') {
    return {
      allowed: false,
      code: 'GITHUB_PROIBIDO',
      reason: `Alteracao em ".github/" ("${rawPath}") recusada — area compartilhada (PRECISA DO CAIO).`,
    };
  }

  // 5. Back-end (apps/api/)
  if (lower === 'apps/api' || lower.startsWith('apps/api/')) {
    return {
      allowed: false,
      code: 'BACKEND_PROIBIDO',
      reason: `Alteracao em "apps/api/" ("${rawPath}") recusada — propriedade exclusiva do back-end (@maiocacedo).`,
    };
  }

  // 6. Contrato compartilhado (packages/contrato/ e docs/contrato/)
  if (
    lower === 'packages/contrato' ||
    lower.startsWith('packages/contrato/') ||
    lower === 'docs/contrato' ||
    lower.startsWith('docs/contrato/')
  ) {
    return {
      allowed: false,
      code: 'CONTRATO_PROIBIDO',
      reason: `Alteracao em contrato compartilhado ("${rawPath}") recusada — exige PR dedicado com aprovacao dupla (ADR-0004).`,
    };
  }

  // 7. Infraestrutura (infra/, docker-compose*, Dockerfile*)
  if (
    segments[0] === 'infra' ||
    basename.startsWith('docker-compose') ||
    basename === 'dockerfile' ||
    basename.startsWith('dockerfile.')
  ) {
    return {
      allowed: false,
      code: 'INFRA_PROIBIDA',
      reason: `Alteracao em infraestrutura ("${rawPath}") recusada — exige revisao compartilhada.`,
    };
  }

  // 8. Oráculos de holdout e baselines visuais (__screenshots__) em qualquer pasta
  if (segments.includes('holdout')) {
    return {
      allowed: false,
      code: 'HOLDOUT_PROIBIDO',
      reason: `Alteracao em oraculo de holdout ("${rawPath}") recusada — holdout/ e imutavel para agentes.`,
    };
  }

  if (segments.includes('__screenshots__')) {
    return {
      allowed: false,
      code: 'SCREENSHOTS_PROIBIDO',
      reason: `Alteracao em baseline visual ("${rawPath}") recusada — __screenshots__/ e imutavel para agentes.`,
    };
  }

  // 9. Proibição STACK-01 (sem apps/web/src/)
  if (lower === 'apps/web/src' || lower.startsWith('apps/web/src/')) {
    return {
      allowed: false,
      code: 'STACK01_SRC_PROIBIDO',
      reason: `Caminho "${rawPath}" recusado — STACK-01 proibe apps/web/src/ (use app/, components/, lib/, __tests__/ ou e2e/).`,
    };
  }

  // 10. Configurações de guardrails/oráculos/build de apps/web/
  if (FORBIDDEN_WEB_CONFIG_PATTERNS.some((re) => re.test(lower))) {
    return {
      allowed: false,
      code: 'CONFIG_FRONT_PROIBIDA',
      reason: `Alteracao em configuracao de guardrail/oraculo/build de apps/web/ ("${rawPath}") recusada para patches de agente.`,
    };
  }

  // 11. Allowlist estrita (case-sensitive no prefixo para evitar contorno em sistemas case-insensitive)
  const inAllowedDir = ALLOWED_WEB_PREFIXES.some((prefix) => rawPath.startsWith(prefix));
  if (!inAllowedDir) {
    return {
      allowed: false,
      code: 'FORA_ESCOPO_FRONT',
      reason: `Caminho "${rawPath}" esta fora das pastas de front-end permitidas (${ALLOWED_WEB_PREFIXES.join(', ')}).`,
    };
  }

  return { allowed: true };
}

/**
 * Faz o parse da saída de `git apply --numstat -z`.
 * Formato git:
 *   Normal:  `<added>\t<deleted>\t<path>\0`
 *   Rename:  `<added>\t<deleted>\t\0<oldPath>\0<newPath>\0`
 */
export function parseNumstatZ(stdout) {
  if (!stdout) return [];
  const tokens = stdout.split('\0');
  if (tokens.length > 0 && tokens[tokens.length - 1] === '') {
    tokens.pop();
  }

  const entries = [];
  let i = 0;
  while (i < tokens.length) {
    const token = tokens[i];
    const match = /^(-|\d+)\t(-|\d+)\t(.*)$/.exec(token);
    if (!match) {
      throw new Error(`Saida inesperada de "git apply --numstat -z" no token #${i}: ${JSON.stringify(token)}`);
    }

    const addedRaw = match[1];
    const deletedRaw = match[2];
    const pathField = match[3];
    const binary = addedRaw === '-' || deletedRaw === '-';
    const added = binary ? 0 : Number.parseInt(addedRaw, 10);
    const deleted = binary ? 0 : Number.parseInt(deletedRaw, 10);

    if (pathField === '') {
      if (i + 2 >= tokens.length) {
        throw new Error(`Entrada de rename/copy truncada na saida de "git apply --numstat -z" (token #${i}).`);
      }
      const oldPath = tokens[i + 1];
      const newPath = tokens[i + 2];
      entries.push({
        paths: [oldPath, newPath],
        oldPath,
        newPath,
        added,
        deleted,
        binary,
      });
      i += 3;
    } else {
      entries.push({
        paths: [pathField],
        oldPath: null,
        newPath: null,
        added,
        deleted,
        binary,
      });
      i += 1;
    }
  }

  return entries;
}

/**
 * Desfaz C-quoting usado pelo git em caminhos com espaços/UTF-8 (`"caminho"`).
 */
export function unquoteGitPath(raw) {
  const trimmed = raw.trim();
  if (trimmed.length >= 2 && trimmed.startsWith('"') && trimmed.endsWith('"')) {
    const inner = trimmed.slice(1, -1);
    const bytes = [];
    for (let i = 0; i < inner.length; i += 1) {
      const ch = inner[i];
      if (ch === '\\' && i + 1 < inner.length) {
        const next = inner[i + 1];
        if (/[0-7]/.test(next) && i + 3 < inner.length && /^[0-7]{3}$/.test(inner.slice(i + 1, i + 4))) {
          bytes.push(Number.parseInt(inner.slice(i + 1, i + 4), 8));
          i += 3;
          continue;
        }
        const escapes = { '\\': 0x5c, '"': 0x22, t: 0x09, n: 0x0a, r: 0x0d, b: 0x08, f: 0x0c };
        if (Object.prototype.hasOwnProperty.call(escapes, next)) {
          bytes.push(escapes[next]);
          i += 1;
          continue;
        }
      }
      const utf8 = Buffer.from(ch, 'utf8');
      for (const b of utf8) bytes.push(b);
    }
    return Buffer.from(bytes).toString('utf8');
  }
  return trimmed;
}

function stripDiffPrefix(rawHeaderPath, prefix) {
  // Remove timestamp opcional após tab (formato unified diff `--- a/foo\t2026-...`)
  const withoutTab = rawHeaderPath.split('\t')[0].trim();
  if (withoutTab === '/dev/null') return null;
  const unquoted = unquoteGitPath(withoutTab);
  if (unquoted === '/dev/null') return null;
  if (unquoted.startsWith(`${prefix}/`)) {
    return unquoted.slice(prefix.length + 1);
  }
  return unquoted;
}

/**
 * Inspeciona cabeçalhos de diff git (fora do corpo dos hunks `@@` e blocos binários)
 * para detectar:
 * - modos proibidos (symlinks `120000`, submódulos `160000`);
 * - todos os caminhos referenciados em `rename from/to`, `copy from/to`, `---` e `+++`
 *   (fechando a lacuna do `git apply --numstat`, que omite o caminho de origem em renames).
 */
export function inspectRawPatchHeaders(patchText) {
  const violations = [];
  const headerPaths = [];
  const lines = patchText.split(/\r?\n/);

  let inHunk = false;
  let oldRem = 0;
  let newRem = 0;
  let inBinary = false;
  let currentHeaderLabel = '(inicio do patch)';

  for (const line of lines) {
    if (inBinary) {
      if (line.startsWith('diff --git ')) {
        inBinary = false;
      } else {
        continue;
      }
    }

    if (inHunk) {
      if (oldRem === 0 && newRem === 0) {
        inHunk = false;
      } else if (line.startsWith(' ') || line === '') {
        oldRem = Math.max(0, oldRem - 1);
        newRem = Math.max(0, newRem - 1);
        continue;
      } else if (line.startsWith('-')) {
        oldRem = Math.max(0, oldRem - 1);
        continue;
      } else if (line.startsWith('+')) {
        newRem = Math.max(0, newRem - 1);
        continue;
      } else if (line.startsWith('\\')) {
        continue;
      } else {
        inHunk = false;
      }
    }

    if (line.startsWith('diff --git ')) {
      currentHeaderLabel = line;
      continue;
    }

    const hunkMatch = /^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@/.exec(line);
    if (hunkMatch) {
      inHunk = true;
      oldRem = hunkMatch[2] === undefined ? 1 : Number.parseInt(hunkMatch[2], 10);
      newRem = hunkMatch[4] === undefined ? 1 : Number.parseInt(hunkMatch[4], 10);
      continue;
    }

    if (line === 'GIT binary patch') {
      inBinary = true;
      continue;
    }

    const modeMatch = /^(?:new file mode|deleted file mode|old mode|new mode)\s+([0-7]{6})\b/.exec(line);
    if (modeMatch) {
      const mode = modeMatch[1];
      if (mode.startsWith('120')) {
        violations.push({
          code: 'SYMLINK_PROIBIDO',
          path: currentHeaderLabel,
          reason: `Symlink (mode ${mode}) proibido no patch (${currentHeaderLabel}).`,
        });
      } else if (mode.startsWith('160')) {
        violations.push({
          code: 'SUBMODULO_PROIBIDO',
          path: currentHeaderLabel,
          reason: `Submodulo/gitlink (mode ${mode}) proibido no patch (${currentHeaderLabel}).`,
        });
      }
      continue;
    }

    const renameCopyMatch = /^(?:rename|copy) (?:from|to) (.+)$/.exec(line);
    if (renameCopyMatch) {
      headerPaths.push(unquoteGitPath(renameCopyMatch[1]));
      continue;
    }

    if (line.startsWith('--- ')) {
      const p = stripDiffPrefix(line.slice(4), 'a');
      if (p !== null) headerPaths.push(p);
      continue;
    }

    if (line.startsWith('+++ ')) {
      const p = stripDiffPrefix(line.slice(4), 'b');
      if (p !== null) headerPaths.push(p);
      continue;
    }
  }

  return { violations, headerPaths };
}

/**
 * Inspeciona a saída de `git apply --summary` para modos de symlink/submódulo.
 */
export function inspectSummaryModes(summaryOutput) {
  const violations = [];
  if (!summaryOutput) return violations;

  for (const rawLine of summaryOutput.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line) continue;

    if (/\b120[0-7]{3}\b/.test(line)) {
      violations.push({
        code: 'SYMLINK_PROIBIDO',
        path: line,
        reason: `Symlink detectado por "git apply --summary": ${line}`,
      });
    } else if (/\b160[0-7]{3}\b/.test(line)) {
      violations.push({
        code: 'SUBMODULO_PROIBIDO',
        path: line,
        reason: `Submodulo/gitlink detectado por "git apply --summary": ${line}`,
      });
    }
  }

  return violations;
}

function runGitApply(args, { input = undefined, cwd = REPO_ROOT } = {}) {
  return spawnSync('git', ['apply', ...args], {
    cwd,
    input,
    encoding: 'utf8',
    windowsHide: true,
    maxBuffer: 32 * 1024 * 1024,
  });
}

/**
 * Valida o conteúdo de um patch (string) usando `git apply --numstat -z` e `--summary`.
 */
export function validatePatchContent(
  patchContent,
  { checkApply = false, maxLoc = null, cwd = REPO_ROOT } = {},
) {
  const report = {
    ok: false,
    files: [],
    total_added: 0,
    total_deleted: 0,
    total_loc: 0,
    violations: [],
  };

  if (typeof patchContent !== 'string' || patchContent.trim().length === 0) {
    report.violations.push({
      code: 'PATCH_VAZIO',
      path: null,
      reason: 'Patch vazio: nenhuma alteracao encontrada.',
    });
    return report;
  }

  // 1. Parser oficial do git: `git apply --numstat -z`
  const numstatProc = runGitApply(['--numstat', '-z'], { input: patchContent, cwd });
  if (numstatProc.error) {
    report.violations.push({
      code: 'ERRO_GIT',
      path: null,
      reason: `Falha ao executar "git apply --numstat": ${numstatProc.error.message}`,
    });
    return report;
  }

  if (numstatProc.status !== 0) {
    const detail = (numstatProc.stderr || numstatProc.stdout || '').trim();
    report.violations.push({
      code: 'PATCH_MALFORMADO',
      path: null,
      reason: `Patch invalido segundo "git apply --numstat" (exit ${numstatProc.status})${detail ? `: ${detail}` : '.'}`,
    });
    return report;
  }

  let entries;
  try {
    entries = parseNumstatZ(numstatProc.stdout || '');
  } catch (err) {
    report.violations.push({
      code: 'ERRO_PARSE_NUMSTAT',
      path: null,
      reason: err.message,
    });
    return report;
  }

  if (entries.length === 0) {
    report.violations.push({
      code: 'PATCH_SEM_ARQUIVOS',
      path: null,
      reason: 'Nenhum arquivo alterado detectado por "git apply --numstat" (patch vazio ou formato nao reconhecido).',
    });
    return report;
  }

  // 2. Resumo oficial do git para detectar symlinks (120000) e submódulos (160000)
  const summaryProc = runGitApply(['--summary'], { input: patchContent, cwd });
  if (summaryProc.error || summaryProc.status !== 0) {
    const detail = (summaryProc.stderr || summaryProc.error?.message || '').trim();
    report.violations.push({
      code: 'ERRO_SUMMARY',
      path: null,
      reason: `Falha ao inspecionar patch com "git apply --summary"${detail ? `: ${detail}` : '.'}`,
    });
    return report;
  }

  report.violations.push(...inspectSummaryModes(summaryProc.stdout || ''));
  const rawAudit = inspectRawPatchHeaders(patchContent);
  report.violations.push(...rawAudit.violations);

  // 3. Validar todos os caminhos (numstat + cabeçalhos rename/copy/---/+++)
  const seenFiles = new Set();
  for (const entry of entries) {
    report.total_added += entry.added;
    report.total_deleted += entry.deleted;

    for (const filePath of entry.paths) {
      seenFiles.add(filePath);
    }
  }
  for (const headerPath of rawAudit.headerPaths) {
    seenFiles.add(headerPath);
  }

  for (const filePath of seenFiles) {
    const check = validatePath(filePath);
    if (!check.allowed) {
      report.violations.push({
        code: check.code,
        path: filePath,
        reason: check.reason,
      });
    }
  }

  report.files = [...seenFiles];
  report.total_loc = report.total_added + report.total_deleted;

  // 4. Teto opcional de LOC
  if (typeof maxLoc === 'number' && report.total_loc > maxLoc) {
    report.violations.push({
      code: 'EXCEDE_MAX_LOC',
      path: null,
      reason: `Patch altera ${report.total_loc} linhas (+${report.total_added}/-${report.total_deleted}), excedendo o limite configurado --max-loc ${maxLoc}.`,
    });
  }

  // 5. Checagem opcional de aplicação limpa na árvore atual
  if (checkApply && report.violations.length === 0) {
    const checkProc = runGitApply(['--check'], { input: patchContent, cwd });
    if (checkProc.error || checkProc.status !== 0) {
      const detail = (checkProc.stderr || checkProc.error?.message || '').trim();
      report.violations.push({
        code: 'CONFLITO_APLICACAO',
        path: null,
        reason: `Patch nao aplica de forma limpa ("git apply --check" falhou)${detail ? `: ${detail}` : '.'}`,
      });
    }
  }

  // Deduplica violações idênticas mantendo a ordem
  const seenViolations = new Set();
  report.violations = report.violations.filter((v) => {
    const key = `${v.code}|${v.path ?? ''}|${v.reason}`;
    if (seenViolations.has(key)) return false;
    seenViolations.add(key);
    return true;
  });

  report.ok = report.violations.length === 0;
  return report;
}

export function validatePatchFile(patchPath, options = {}) {
  const resolvedPath = path.isAbsolute(patchPath)
    ? patchPath
    : path.resolve(process.cwd(), patchPath);

  if (!fs.existsSync(resolvedPath)) {
    return {
      ok: false,
      files: [],
      total_added: 0,
      total_deleted: 0,
      total_loc: 0,
      violations: [
        {
          code: 'ARQUIVO_NAO_ENCONTRADO',
          path: patchPath,
          reason: `Arquivo de patch nao encontrado: "${patchPath}".`,
        },
      ],
    };
  }

  let stat;
  try {
    stat = fs.statSync(resolvedPath);
  } catch (err) {
    return {
      ok: false,
      files: [],
      total_added: 0,
      total_deleted: 0,
      total_loc: 0,
      violations: [
        {
          code: 'ERRO_LEITURA',
          path: patchPath,
          reason: `Nao foi possivel inspecionar o arquivo de patch "${patchPath}": ${err.message}`,
        },
      ],
    };
  }

  if (!stat.isFile()) {
    return {
      ok: false,
      files: [],
      total_added: 0,
      total_deleted: 0,
      total_loc: 0,
      violations: [
        {
          code: 'NAO_E_ARQUIVO',
          path: patchPath,
          reason: `Caminho informado nao e um arquivo regular: "${patchPath}".`,
        },
      ],
    };
  }

  let content;
  try {
    content = fs.readFileSync(resolvedPath, 'utf8');
  } catch (err) {
    return {
      ok: false,
      files: [],
      total_added: 0,
      total_deleted: 0,
      total_loc: 0,
      violations: [
        {
          code: 'ERRO_LEITURA',
          path: patchPath,
          reason: `Falha ao ler arquivo de patch "${patchPath}": ${err.message}`,
        },
      ],
    };
  }

  return validatePatchContent(content, options);
}

function formatHumanReport(report, sourceLabel) {
  if (report.ok) {
    const lines = [
      `[validar-patch-front] ACEITO (${sourceLabel}): ${report.files.length} arquivo(s) permitido(s) em apps/web/ (+${report.total_added}/-${report.total_deleted}, total ${report.total_loc} LOC).`,
    ];
    for (const file of report.files) {
      lines.push(`  - OK: ${file}`);
    }
    return `${lines.join('\n')}\n`;
  }

  const lines = [
    `[validar-patch-front] RECUSADO (${sourceLabel}): ${report.violations.length} violacao(oes) encontrada(s).`,
  ];
  for (const v of report.violations) {
    const loc = v.path ? ` [${v.path}]` : '';
    lines.push(`  - [${v.code}]${loc} ${v.reason}`);
  }
  return `${lines.join('\n')}\n`;
}

function main() {
  let opts;
  try {
    opts = parseArgs(process.argv.slice(2));
  } catch (err) {
    process.stderr.write(`[validar-patch-front] RECUSADO: ${err.message}\n`);
    process.exit(EXIT_REJECTED);
  }

  if (opts.help) {
    printUsage();
    process.exit(EXIT_ACCEPTED);
  }

  if (!opts.fromStdin && !opts.patchPath) {
    process.stderr.write(
      '[validar-patch-front] RECUSADO: informe o caminho do arquivo de patch ou "--stdin" / "-".\n',
    );
    printUsage();
    process.exit(EXIT_REJECTED);
  }

  let report;
  let sourceLabel;

  if (opts.fromStdin) {
    sourceLabel = 'stdin';
    let stdinContent;
    try {
      stdinContent = fs.readFileSync(0, 'utf8');
    } catch (err) {
      process.stderr.write(`[validar-patch-front] RECUSADO: falha ao ler stdin: ${err.message}\n`);
      process.exit(EXIT_REJECTED);
    }
    report = validatePatchContent(stdinContent, {
      checkApply: opts.checkApply,
      maxLoc: opts.maxLoc,
    });
  } else {
    sourceLabel = opts.patchPath;
    report = validatePatchFile(opts.patchPath, {
      checkApply: opts.checkApply,
      maxLoc: opts.maxLoc,
    });
  }

  if (opts.json) {
    const out = `${JSON.stringify(report, null, 2)}\n`;
    if (report.ok) {
      process.stdout.write(out);
    } else {
      process.stderr.write(out);
    }
  } else if (report.ok) {
    process.stdout.write(formatHumanReport(report, sourceLabel));
  } else {
    process.stderr.write(formatHumanReport(report, sourceLabel));
  }

  process.exit(report.ok ? EXIT_ACCEPTED : EXIT_REJECTED);
}

if (process.argv[1] && path.resolve(process.argv[1]) === __filename) {
  try {
    main();
  } catch (err) {
    process.stderr.write(
      `[validar-patch-front] RECUSADO (erro inesperado fail-closed): ${err?.message ?? String(err)}\n`,
    );
    process.exit(EXIT_REJECTED);
  }
}
