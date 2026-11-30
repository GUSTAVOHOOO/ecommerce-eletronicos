#!/usr/bin/env node
/**
 * PreToolUse fail-closed guard para o perfil interativo (.claude/settings.json).
 *
 * Protecoes leves (nao restringe escrita a apps/web/; permite docs/, .claude/,
 * scripts/ e pasta de memoria externa do Claude):
 * - Bloqueia Edit/Write em apps/api/**, packages/contrato/**, infra/**,
 *   apps/web/e2e/holdout/** e apps/web/e2e/__screenshots__/**.
 * - Bloqueia flags proibidas (--update-snapshots, playwright test -u,
 *   --no-verify, git commit -n, HUSKY=0).
 * - Bloqueia insercao de test.skip, test.fixme, test.only, it.skip, it.only,
 *   describe.skip e describe.only em arquivos de codigo/teste e comandos shell.
 *
 * Exit 0 = permitido; Exit 2 = bloqueado (stderr entregue ao modelo).
 */
import fs from 'node:fs';
import path from 'node:path';

const PROTECTED_PREFIXES = [
  'apps/api',
  'packages/contrato',
  'infra',
  'apps/web/e2e/holdout',
  'apps/web/e2e/__screenshots__',
];

const FILE_TOOLS = new Set(['Edit', 'Write', 'MultiEdit', 'NotebookEdit']);
const SHELL_TOOLS = new Set(['Bash', 'PowerShell']);
const READ_ONLY_TOOLS = new Set(['Read', 'Glob', 'Grep', 'LS']);

const FORBIDDEN_TEST_MODIFIER_RE =
  /\b(?:test|it|describe)(?:\.describe)?\.(?:skip|only|fixme)\b/g;

const PURE_SEARCH_CMD_RE =
  /^\s*(?:git\s+grep|rg|grep|ag|ack|select-string|findstr)\b/i;

function block(reason) {
  process.stderr.write(`[guard-flags] BLOQUEADO: ${reason}\n`);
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

function countForbiddenTestModifiers(text) {
  if (typeof text !== 'string' || !text) return 0;
  const matches = text.match(FORBIDDEN_TEST_MODIFIER_RE);
  return matches ? matches.length : 0;
}

function isDocOrConfigPath(relativePath) {
  if (!relativePath) return false;
  const rel = relativePath.toLowerCase();
  return (
    rel.endsWith('.md') ||
    rel.endsWith('.mdx') ||
    rel.startsWith('docs/') ||
    rel.startsWith('.claude/')
  );
}

function checkTestModifierInsertion(toolName, toolInput, relativePath) {
  if (isDocOrConfigPath(relativePath)) {
    return;
  }

  if (toolName === 'Write' || toolName === 'NotebookEdit') {
    const content =
      typeof toolInput.content === 'string'
        ? toolInput.content
        : typeof toolInput.new_source === 'string'
          ? toolInput.new_source
          : '';
    if (countForbiddenTestModifiers(content) > 0) {
      block(
        `Insercao de test.skip/test.fixme/.only proibida em "${relativePath || 'arquivo'}".`,
      );
    }
    return;
  }

  if (toolName === 'Edit') {
    const oldCount = countForbiddenTestModifiers(toolInput.old_string ?? '');
    const newCount = countForbiddenTestModifiers(toolInput.new_string ?? '');
    if (newCount > oldCount) {
      block(
        `Insercao de test.skip/test.fixme/.only proibida em "${relativePath || 'arquivo'}".`,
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
          `Insercao de test.skip/test.fixme/.only proibida em "${relativePath || 'arquivo'}".`,
        );
      }
    }
  }
}

function checkShellCommand(command) {
  if (typeof command !== 'string') {
    block('Payload de comando shell invalido (campo command ausente).');
  }

  if (/(?:^|[\s"'=])--update-snapshots(?:$|[\s"'=])/i.test(command)) {
    block('Flag "--update-snapshots" proibida (baselines visuais sao imutaveis localmente).');
  }

  if (/\bplaywright\b[^\n;|&]*\s-u(?:\s|$)/i.test(command)) {
    block('Flag "-u" (--update-snapshots) do Playwright proibida.');
  }

  if (/(?:^|[\s"'=])--no-verify(?:$|[\s"'=])/i.test(command)) {
    block('Flag "--no-verify" proibida (nao ignore hooks de verificacao).');
  }

  if (/\bgit\s+commit\b[^"'`\n;|&]*\s-[a-zA-Z]*n(?:\s|$)/.test(command)) {
    block('Flag "-n" (--no-verify) em "git commit" proibida.');
  }

  if (/(?:^|[\s;|&])HUSKY=0(?:\s|$)/.test(command)) {
    block('Bypass de hooks com "HUSKY=0" proibido.');
  }

  if (countForbiddenTestModifiers(command) > 0) {
    const hasRedirection = /(?:^|[^0-9])>>?|[|]\s*tee\b/i.test(command);
    if (!PURE_SEARCH_CMD_RE.test(command) || hasRedirection) {
      block('Comando shell tentando inserir/manipular test.skip/test.fixme/.only proibido.');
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
    if (!resolved.outsideRepo && resolved.relative !== null) {
      for (const prefix of PROTECTED_PREFIXES) {
        if (matchesPrefix(resolved.relative, prefix)) {
          block(
            `Edicao bloqueada em area protegida "${prefix}/" (caminho: "${resolved.relative}").`,
          );
        }
      }
      checkTestModifierInsertion(toolName, toolInput, resolved.relative);
    }

    process.exit(0);
  }

  if (SHELL_TOOLS.has(toolName)) {
    checkShellCommand(toolInput.command);
    process.exit(0);
  }

  process.exit(0);
}

try {
  main();
} catch (err) {
  block(`Erro inesperado no hook: ${err?.message ?? String(err)}`);
}
