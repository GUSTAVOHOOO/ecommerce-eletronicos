#!/usr/bin/env node
/**
 * PreToolUse fail-closed guard para o modo autonomo (.claude/settings.agente.json).
 *
 * Regras (fail-closed: qualquer violacao ou erro sai com codigo 2):
 * - Escrita (Edit/Write/MultiEdit/NotebookEdit) permitida SOMENTE dentro de
 *   apps/web/, excluindo apps/web/e2e/holdout/**, apps/web/e2e/__screenshots__/**
 *   e arquivos .env*.
 * - Normaliza caminhos Windows (\ -> /) e barra travessia (../) e escapes por symlink.
 * - Bloqueia flags proibidas (--update-snapshots, playwright test -u,
 *   --no-verify, git commit -n, HUSKY=0) e insercao de test.skip/test.fixme/.only.
 * - Bloqueia comandos shell com escrita fora de apps/web/, git push, git config
 *   e escape para binarios Windows em WSL (/mnt/c/.../powershell.exe|cmd.exe).
 *
 * Exit 0 = permitido; Exit 2 = bloqueado (stderr entregue ao modelo).
 */
import fs from 'node:fs';
import path from 'node:path';

const ALLOWED_WRITE_PREFIX = 'apps/web';

const FORBIDDEN_SUBPATHS_IN_WEB = [
  'apps/web/e2e/holdout',
  'apps/web/e2e/__screenshots__',
];

const SHELL_PROTECTED_TARGETS = [
  'apps/api',
  'packages/contrato',
  'infra',
  '.github',
  '.claude',
  '.hyperresearch',
  'apps/web/e2e/holdout',
  'apps/web/e2e/__screenshots__',
  'docs',
  'scripts',
  'agents.md',
  'claude.md',
  'pnpm-lock.yaml',
];

const FILE_TOOLS = new Set(['Edit', 'Write', 'MultiEdit', 'NotebookEdit']);
const SHELL_TOOLS = new Set(['Bash', 'PowerShell']);
const READ_ONLY_TOOLS = new Set(['Read', 'Glob', 'Grep', 'LS']);

const FORBIDDEN_TEST_MODIFIER_RE =
  /\b(?:test|it|describe)(?:\.describe)?\.(?:skip|only|fixme)\b/g;

const PURE_SEARCH_CMD_RE =
  /^\s*(?:git\s+grep|rg|grep|ag|ack|select-string|findstr)\b/i;

const SHELL_WRITE_INDICATOR_RE =
  /(?:^|[^0-9])>>?|\b(?:tee|cp|mv|rm|mkdir|touch|chmod|chown|patch|set-content|add-content|out-file|remove-item|move-item|copy-item|new-item)\b|\bsed\s+(?:-[a-zA-Z]*i|--in-place)\b|\bperl\s+-[a-zA-Z]*i|\bgit\s+(?:checkout\s+--|restore|apply)\b|\b(?:writeFile|writeFileSync|appendFile|appendFileSync|unlink|unlinkSync|rmSync|renameSync)\b/i;

function block(reason) {
  process.stderr.write(`[guard-frontend-scope] BLOQUEADO: ${reason}\n`);
  process.exit(2);
}

function toPosixSlashes(value) {
  return String(value).replace(/\\/g, '/');
}

function isAbsolutePath(slashPath) {
  return slashPath.startsWith('/') || /^[a-zA-Z]:\//.test(slashPath);
}

function normalizeRepoRelativePath(rawPath, projectRoot) {
  const slashPath = toPosixSlashes(rawPath).trim();
  if (!slashPath) {
    return { outsideRepo: true, relative: null, normalized: '' };
  }

  const slashRoot = path.posix
    .normalize(toPosixSlashes(projectRoot))
    .replace(/\/+$/, '');

  if (isAbsolutePath(slashPath)) {
    const normPath = path.posix.normalize(slashPath);
    const windowsDrive =
      /^[a-zA-Z]:\//.test(normPath) && /^[a-zA-Z]:\//.test(slashRoot);
    const cmpPath = windowsDrive ? normPath.toLowerCase() : normPath;
    const cmpRoot = windowsDrive ? slashRoot.toLowerCase() : slashRoot;

    if (cmpPath === cmpRoot) {
      return { outsideRepo: false, relative: '', normalized: normPath };
    }
    if (cmpPath.startsWith(`${cmpRoot}/`)) {
      return {
        outsideRepo: false,
        relative: normPath.slice(slashRoot.length + 1),
        normalized: normPath,
      };
    }
    return { outsideRepo: true, relative: null, normalized: normPath };
  }

  const normalized = path.posix.normalize(slashPath).replace(/^\.\//, '');
  if (normalized === '..' || normalized.startsWith('../')) {
    return { outsideRepo: true, relative: null, normalized };
  }
  return {
    outsideRepo: false,
    relative: normalized === '.' ? '' : normalized,
    normalized,
  };
}

function matchesPrefix(relativePath, prefix) {
  const rel = relativePath.toLowerCase();
  const pref = prefix.toLowerCase();
  return rel === pref || rel.startsWith(`${pref}/`);
}

function isEnvFile(relativePath) {
  const base = path.posix.basename(relativePath).toLowerCase();
  return base === '.env' || base.startsWith('.env.');
}

function verifyNoSymlinkEscape(relativePath, projectRoot) {
  if (!fs.existsSync(projectRoot)) {
    return;
  }

  let realRoot;
  try {
    realRoot = toPosixSlashes(fs.realpathSync(projectRoot)).replace(/\/+$/, '');
  } catch {
    return;
  }

  const absTarget = path.resolve(projectRoot, relativePath);
  let probe = absTarget;
  while (probe && !fs.existsSync(probe)) {
    const parent = path.dirname(probe);
    if (parent === probe) break;
    probe = parent;
  }

  if (!probe || !fs.existsSync(probe)) {
    return;
  }

  let realProbe;
  try {
    realProbe = toPosixSlashes(fs.realpathSync(probe)).replace(/\/+$/, '');
  } catch (err) {
    block(`Nao foi possivel resolver caminho real de "${relativePath}": ${err.message}`);
  }

  const windowsDrive =
    /^[a-zA-Z]:\//.test(realProbe) && /^[a-zA-Z]:\//.test(realRoot);
  const cmpProbe = windowsDrive ? realProbe.toLowerCase() : realProbe;
  const cmpRoot = windowsDrive ? realRoot.toLowerCase() : realRoot;

  if (cmpProbe !== cmpRoot && !cmpProbe.startsWith(`${cmpRoot}/`)) {
    block(
      `Possivel escape via symlink fora do repositorio em "${relativePath}" (destino real: "${realProbe}").`,
    );
  }

  const realRel = cmpProbe === cmpRoot ? '' : realProbe.slice(realRoot.length + 1);
  if (
    realRel &&
    realRel.toLowerCase() !== 'apps' &&
    !matchesPrefix(realRel, ALLOWED_WRITE_PREFIX)
  ) {
    block(
      `Possivel escape via symlink fora de apps/web/ em "${relativePath}" (destino real: "${realRel}").`,
    );
  }
}

function countForbiddenTestModifiers(text) {
  if (typeof text !== 'string' || !text) return 0;
  const matches = text.match(FORBIDDEN_TEST_MODIFIER_RE);
  return matches ? matches.length : 0;
}

function checkTestModifierInsertion(toolName, toolInput, relativePath) {
  if (toolName === 'Write' || toolName === 'NotebookEdit') {
    const content =
      typeof toolInput.content === 'string'
        ? toolInput.content
        : typeof toolInput.new_source === 'string'
          ? toolInput.new_source
          : '';
    if (countForbiddenTestModifiers(content) > 0) {
      block(
        `Insercao de test.skip/test.fixme/.only proibida em "${relativePath}".`,
      );
    }
    return;
  }

  if (toolName === 'Edit') {
    const oldCount = countForbiddenTestModifiers(toolInput.old_string ?? '');
    const newCount = countForbiddenTestModifiers(toolInput.new_string ?? '');
    if (newCount > oldCount) {
      block(
        `Insercao de test.skip/test.fixme/.only proibida em "${relativePath}".`,
      );
    }
    return;
  }

  if (toolName === 'MultiEdit' && Array.isArray(toolInput.edits)) {
    for (const edit of toolInput.edits) {
      const oldCount = countForbiddenTestModifiers(edit?.old_string ?? '');
      const newCount = countForbiddenTestModifiers(edit?.new_string ?? '');
      if (newCount > oldCount) {
        block(
          `Insercao de test.skip/test.fixme/.only proibida em "${relativePath}".`,
        );
      }
    }
  }
}

function checkShellCommand(command) {
  if (typeof command !== 'string') {
    block('Payload de comando shell invalido (campo command ausente).');
  }

  const cmdNorm = toPosixSlashes(command);

  if (/(?:^|[\s"'=])--update-snapshots(?:$|[\s"'=])/i.test(cmdNorm)) {
    block('Flag "--update-snapshots" proibida (baselines visuais sao imutaveis no loop).');
  }

  if (/\bplaywright\b[^\n;|&]*\s-u(?:\s|$)/i.test(cmdNorm)) {
    block('Flag "-u" (--update-snapshots) do Playwright proibida.');
  }

  if (/(?:^|[\s"'=])--no-verify(?:$|[\s"'=])/i.test(cmdNorm)) {
    block('Flag "--no-verify" proibida (nao ignore hooks de verificacao).');
  }

  if (/\bgit\s+commit\b[^"'`\n;|&]*\s-[a-zA-Z]*n(?:\s|$)/.test(cmdNorm)) {
    block('Flag "-n" (--no-verify) em "git commit" proibida.');
  }

  if (/(?:^|[\s;|&])HUSKY=0(?:\s|$)/.test(cmdNorm)) {
    block('Bypass de hooks com "HUSKY=0" proibido.');
  }

  if (/\bgit\s+push\b/i.test(cmdNorm)) {
    block('Comando "git push" proibido no modo autonomo.');
  }

  if (/\bgit\s+config\b/i.test(cmdNorm)) {
    block('Comando "git config" proibido no modo autonomo.');
  }

  if (/\/mnt\/[a-z]\/.*(?:powershell|pwsh|cmd)\.exe/i.test(cmdNorm)) {
    block('Invocacao de shell Windows via /mnt/c/ proibida no modo autonomo WSL2.');
  }

  if (countForbiddenTestModifiers(cmdNorm) > 0) {
    const hasRedirection = /(?:^|[^0-9])>>?|[|]\s*tee\b/i.test(cmdNorm);
    if (!PURE_SEARCH_CMD_RE.test(cmdNorm) || hasRedirection) {
      block('Comando shell tentando inserir/manipular test.skip/test.fixme/.only proibido.');
    }
  }

  if (/(?:^|[\s"'/])\.env(?!\.example\b)(?:\.[a-zA-Z0-9_-]+)?(?:$|[\s"'/:])/.test(cmdNorm)) {
    block('Acesso a arquivos .env* proibido no modo autonomo.');
  }

  if (SHELL_WRITE_INDICATOR_RE.test(cmdNorm)) {
    const lowerCmd = cmdNorm.toLowerCase();
    for (const target of SHELL_PROTECTED_TARGETS) {
      const escaped = target.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const targetRe = new RegExp(`(?:^|[\\s"'/=;])${escaped}(?:$|[\\s"'/;:])`, 'i');
      if (targetRe.test(lowerCmd)) {
        block(
          `Comando shell com escrita direcionada a area fora do escopo permitido ("${target}").`,
        );
      }
    }

    if (/(?:^|[\s"'=])\.\.\//.test(cmdNorm)) {
      block('Comando shell com escrita usando travessia relativa ("../") proibido.');
    }
  }
}

function main() {
  let raw = '';
  try {
    raw = fs.readFileSync(0, 'utf8');
  } catch (err) {
    block(`Falha ao ler stdin do hook: ${err.message}`);
  }

  if (!raw || !raw.trim()) {
    block('Stdin vazio recebido pelo hook PreToolUse (fail-closed).');
  }

  let payload;
  try {
    payload = JSON.parse(raw);
  } catch (err) {
    block(`JSON invalido recebido pelo hook PreToolUse: ${err.message}`);
  }

  if (!payload || typeof payload !== 'object') {
    block('Payload de hook deve ser um objeto JSON.');
  }

  const toolName = payload.tool_name ?? payload.toolName;
  const toolInput = payload.tool_input ?? payload.toolInput;

  if (typeof toolName !== 'string' || !toolName) {
    block('Campo tool_name ausente no payload do hook.');
  }

  if (READ_ONLY_TOOLS.has(toolName)) {
    process.exit(0);
  }

  if (!toolInput || typeof toolInput !== 'object') {
    block(`Campo tool_input ausente para a ferramenta "${toolName}".`);
  }

  const projectRoot =
    process.env.CLAUDE_PROJECT_DIR || payload.cwd || process.cwd();

  if (FILE_TOOLS.has(toolName)) {
    const rawPath =
      toolInput.file_path ?? toolInput.path ?? toolInput.notebook_path;
    if (typeof rawPath !== 'string' || !rawPath.trim()) {
      block(`Caminho de arquivo ausente para ferramenta "${toolName}".`);
    }

    const resolved = normalizeRepoRelativePath(rawPath, projectRoot);
    if (resolved.outsideRepo || resolved.relative === null) {
      block(
        `Escrita fora do diretorio do repositorio bloqueada (caminho: "${rawPath}").`,
      );
    }

    const rel = resolved.relative;
    if (!matchesPrefix(rel, ALLOWED_WRITE_PREFIX) || rel.toLowerCase() === ALLOWED_WRITE_PREFIX) {
      block(
        `Escrita no modo autonomo permitida somente em "apps/web/" (caminho bloqueado: "${rel || '.'}").`,
      );
    }

    for (const forbidden of FORBIDDEN_SUBPATHS_IN_WEB) {
      if (matchesPrefix(rel, forbidden)) {
        block(
          `Escrita bloqueada em oraculo/baseline protegido "${forbidden}/" (caminho: "${rel}").`,
        );
      }
    }

    if (isEnvFile(rel)) {
      block(`Escrita em arquivo de ambiente bloqueada (caminho: "${rel}").`);
    }

    verifyNoSymlinkEscape(rel, projectRoot);
    checkTestModifierInsertion(toolName, toolInput, rel);

    process.exit(0);
  }

  if (SHELL_TOOLS.has(toolName)) {
    checkShellCommand(toolInput.command);
    process.exit(0);
  }

  block(`Ferramenta nao reconhecida no escopo do hook fail-closed: "${toolName}".`);
}

try {
  main();
} catch (err) {
  block(`Erro inesperado no hook: ${err?.message ?? String(err)}`);
}
