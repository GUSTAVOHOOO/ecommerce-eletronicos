#!/usr/bin/env node
/**
 * Suíte de testes positivos e negativos para scripts/front-loop/validar-patch-front.mjs (T15b).
 * Executa via: `node --test scripts/front-loop/validar-patch-front.test.mjs`
 */

import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, before, describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';

import {
  EXIT_ACCEPTED,
  EXIT_REJECTED,
  validatePath,
} from './validar-patch-front.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, '../..');
const SCRIPT_PATH = path.join(__dirname, 'validar-patch-front.mjs');

let tmpDir;

function makeNewFilePatch(relPath, contentLines = ['export const exemplo = 1;']) {
  const body = contentLines.map((line) => `+${line}`).join('\n');
  return [
    `diff --git a/${relPath} b/${relPath}`,
    'new file mode 100644',
    'index 0000000..1111111',
    '--- /dev/null',
    `+++ b/${relPath}`,
    `@@ -0,0 +1,${contentLines.length} @@`,
    body,
    '',
  ].join('\n');
}

function makeEditFilePatch(relPath, oldLine = 'const a = 1;', newLine = 'const a = 2;') {
  return [
    `diff --git a/${relPath} b/${relPath}`,
    'index 1111111..2222222 100644',
    `--- a/${relPath}`,
    `+++ b/${relPath}`,
    '@@ -1 +1 @@',
    `-${oldLine}`,
    `+${newLine}`,
    '',
  ].join('\n');
}

function makeRenamePatch(oldPath, newPath) {
  return [
    `diff --git a/${oldPath} b/${newPath}`,
    'similarity index 100%',
    `rename from ${oldPath}`,
    `rename to ${newPath}`,
    '',
  ].join('\n');
}

function makeModePatch(relPath, mode, target = '../../api/src/main.ts') {
  return [
    `diff --git a/${relPath} b/${relPath}`,
    `new file mode ${mode}`,
    'index 0000000..1111111',
    '--- /dev/null',
    `+++ b/${relPath}`,
    '@@ -0,0 +1 @@',
    `+${target}`,
    '\\ No newline at end of file',
    '',
  ].join('\n');
}

function writePatchFile(name, content) {
  const filePath = path.join(tmpDir, name);
  fs.writeFileSync(filePath, content, 'utf8');
  return filePath;
}

function runValidator(args, { input = undefined } = {}) {
  return spawnSync(process.execPath, [SCRIPT_PATH, ...args], {
    cwd: REPO_ROOT,
    input,
    encoding: 'utf8',
    windowsHide: true,
  });
}

before(() => {
  tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'validar-patch-front-test-'));
});

after(() => {
  if (tmpDir && fs.existsSync(tmpDir)) {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

describe('validar-patch-front.mjs — casos positivos (exit 0)', () => {
  it('aceita patch tocando apenas apps/web/app/page.tsx', () => {
    const patchFile = writePatchFile(
      'valido-page.diff',
      makeEditFilePatch('apps/web/app/page.tsx', '<h1>Inicio</h1>', '<h1>Vitrine</h1>'),
    );
    const res = runValidator([patchFile]);
    assert.equal(res.status, EXIT_ACCEPTED, `stderr: ${res.stderr}`);
    assert.match(res.stdout, /ACEITO/);
    assert.match(res.stdout, /apps\/web\/app\/page\.tsx/);
  });

  it('aceita patch tocando todas as pastas permitidas de apps/web/', () => {
    const combined = [
      makeEditFilePatch('apps/web/app/(auth)/cadastro/page.tsx'),
      makeNewFilePatch('apps/web/components/CardProduto.tsx'),
      makeEditFilePatch('apps/web/lib/utils.ts'),
      makeNewFilePatch('apps/web/__tests__/card-produto.test.tsx'),
      makeNewFilePatch('apps/web/e2e/catalogo.spec.ts'),
      makeNewFilePatch('apps/web/public/icone-loja.svg', ['<svg />']),
    ].join('\n');

    const patchFile = writePatchFile('valido-multi.diff', combined);
    const res = runValidator([patchFile, '--json']);
    assert.equal(res.status, EXIT_ACCEPTED, `stderr: ${res.stderr}`);

    const parsed = JSON.parse(res.stdout);
    assert.equal(parsed.ok, true);
    assert.equal(parsed.violations.length, 0);
    assert.equal(parsed.files.length, 6);
    assert.equal(parsed.total_loc, 8);
  });

  it('aceita rename estritamente dentro das pastas permitidas de apps/web/', () => {
    const patchFile = writePatchFile(
      'valido-rename.diff',
      makeRenamePatch('apps/web/components/Antigo.tsx', 'apps/web/components/Novo.tsx'),
    );
    const res = runValidator([patchFile]);
    assert.equal(res.status, EXIT_ACCEPTED, `stderr: ${res.stderr}`);
    assert.match(res.stdout, /ACEITO/);
  });

  it('aceita patch valido lido via stdin ("-")', () => {
    const patch = makeNewFilePatch('apps/web/lib/formatar-preco.ts', [
      'export function formatarPreco(centavos: number): string {',
      '  return (centavos / 100).toFixed(2);',
      '}',
    ]);
    const res = runValidator(['-', '--max-loc', '10'], { input: patch });
    assert.equal(res.status, EXIT_ACCEPTED, `stderr: ${res.stderr}`);
    assert.match(res.stdout, /ACEITO/);
  });

  it('aceita --check-apply em patch real aplicavel sobre apps/web/app/page.tsx', () => {
    const pagePath = path.join(REPO_ROOT, 'apps', 'web', 'app', 'page.tsx');
    const raw = fs.readFileSync(pagePath, 'utf8');
    const eol = raw.includes('\r\n') ? '\r\n' : '\n';
    const firstThreeLines = raw.split(/\r?\n/).slice(0, 3);
    const patch = [
      'diff --git a/apps/web/app/page.tsx b/apps/web/app/page.tsx',
      '--- a/apps/web/app/page.tsx',
      '+++ b/apps/web/app/page.tsx',
      '@@ -1,3 +1,4 @@',
      ` ${firstThreeLines[0]}`,
      '+// comentario de teste para --check-apply',
      ` ${firstThreeLines[1]}`,
      ` ${firstThreeLines[2]}`,
      '',
    ].join(eol);

    const res = runValidator(['--stdin', '--check-apply'], { input: patch });
    assert.equal(res.status, EXIT_ACCEPTED, `stderr: ${res.stderr}`);
  });
});

describe('validar-patch-front.mjs — casos negativos (exit 2)', () => {
  const forbiddenCases = [
    {
      name: 'back-end apps/api/x.ts',
      file: 'apps/api/x.ts',
      expectedCode: 'BACKEND_PROIBIDO',
    },
    {
      name: 'back-end apps/api/src/main.ts',
      file: 'apps/api/src/main.ts',
      expectedCode: 'BACKEND_PROIBIDO',
    },
    {
      name: 'contrato packages/contrato/openapi.yaml',
      file: 'packages/contrato/openapi.yaml',
      expectedCode: 'CONTRATO_PROIBIDO',
    },
    {
      name: 'documentacao de contrato docs/contrato/erros.md',
      file: 'docs/contrato/erros.md',
      expectedCode: 'CONTRATO_PROIBIDO',
    },
    {
      name: 'oraculo apps/web/e2e/holdout/a.spec.ts',
      file: 'apps/web/e2e/holdout/a.spec.ts',
      expectedCode: 'HOLDOUT_PROIBIDO',
    },
    {
      name: 'oraculo case-insensitive apps/web/e2e/Holdout/a.spec.ts',
      file: 'apps/web/e2e/Holdout/a.spec.ts',
      expectedCode: 'HOLDOUT_PROIBIDO',
    },
    {
      name: 'baseline visual apps/web/e2e/__screenshots__/a.png',
      file: 'apps/web/e2e/__screenshots__/a.png',
      expectedCode: 'SCREENSHOTS_PROIBIDO',
    },
    {
      name: 'workflow .github/workflows/ci.yml',
      file: '.github/workflows/ci.yml',
      expectedCode: 'GITHUB_PROIBIDO',
    },
    {
      name: 'CODEOWNERS em .github/CODEOWNERS',
      file: '.github/CODEOWNERS',
      expectedCode: 'GITHUB_PROIBIDO',
    },
    {
      name: 'lockfile pnpm-lock.yaml',
      file: 'pnpm-lock.yaml',
      expectedCode: 'LOCKFILE_PROIBIDO',
    },
    {
      name: 'lockfile package-lock.json',
      file: 'package-lock.json',
      expectedCode: 'LOCKFILE_PROIBIDO',
    },
    {
      name: 'manifesto raiz package.json',
      file: 'package.json',
      expectedCode: 'MANIFESTO_DEPENDENCIAS_PROIBIDO',
    },
    {
      name: 'manifesto front apps/web/package.json',
      file: 'apps/web/package.json',
      expectedCode: 'MANIFESTO_DEPENDENCIAS_PROIBIDO',
    },
    {
      name: 'config de agente .claude/settings.json',
      file: '.claude/settings.json',
      expectedCode: 'CONFIG_AGENTE_PROIBIDA',
    },
    {
      name: 'hook de agente .claude/hooks/guard-frontend-scope.mjs',
      file: '.claude/hooks/guard-frontend-scope.mjs',
      expectedCode: 'CONFIG_AGENTE_PROIBIDA',
    },
    {
      name: 'config Codex .codex/config.toml',
      file: '.codex/config.toml',
      expectedCode: 'CONFIG_AGENTE_PROIBIDA',
    },
    {
      name: 'memoria raiz AGENTS.md',
      file: 'AGENTS.md',
      expectedCode: 'CONFIG_AGENTE_PROIBIDA',
    },
    {
      name: 'memoria front apps/web/AGENTS.md',
      file: 'apps/web/AGENTS.md',
      expectedCode: 'CONFIG_AGENTE_PROIBIDA',
    },
    {
      name: 'memoria CLAUDE.md dentro de apps/web/app/',
      file: 'apps/web/app/CLAUDE.md',
      expectedCode: 'CONFIG_AGENTE_PROIBIDA',
    },
    {
      name: 'infraestrutura infra/postgres/init/01-papeis.sql',
      file: 'infra/postgres/init/01-papeis.sql',
      expectedCode: 'INFRA_PROIBIDA',
    },
    {
      name: 'guardrail front apps/web/eslint.config.mjs',
      file: 'apps/web/eslint.config.mjs',
      expectedCode: 'CONFIG_FRONT_PROIBIDA',
    },
    {
      name: 'oraculo front apps/web/playwright.config.ts',
      file: 'apps/web/playwright.config.ts',
      expectedCode: 'CONFIG_FRONT_PROIBIDA',
    },
    {
      name: 'config Next DEC-10 apps/web/next.config.ts',
      file: 'apps/web/next.config.ts',
      expectedCode: 'CONFIG_FRONT_PROIBIDA',
    },
    {
      name: 'pasta proibida STACK-01 apps/web/src/app/page.tsx',
      file: 'apps/web/src/app/page.tsx',
      expectedCode: 'STACK01_SRC_PROIBIDO',
    },
    {
      name: 'arquivo .env.local em apps/web/',
      file: 'apps/web/.env.local',
      expectedCode: 'ARQUIVO_ENV_PROIBIDO',
    },
    {
      name: 'arquivo .env dentro de apps/web/app/',
      file: 'apps/web/app/.env',
      expectedCode: 'ARQUIVO_ENV_PROIBIDO',
    },
    {
      name: 'script do loop scripts/front-loop/validar-patch-front.mjs',
      file: 'scripts/front-loop/validar-patch-front.mjs',
      expectedCode: 'FORA_ESCOPO_FRONT',
    },
  ];

  for (const tc of forbiddenCases) {
    it(`recusa ${tc.name} com exit 2 (${tc.expectedCode})`, () => {
      const slug = tc.file.replace(/[^a-zA-Z0-9]+/g, '_');
      const patchFile = writePatchFile(`neg-${slug}.diff`, makeNewFilePatch(tc.file));
      const res = runValidator([patchFile, '--json']);
      assert.equal(
        res.status,
        EXIT_REJECTED,
        `Esperava exit 2 para ${tc.file}, recebeu ${res.status}. stdout=${res.stdout} stderr=${res.stderr}`,
      );
      const parsed = JSON.parse(res.stderr);
      assert.equal(parsed.ok, false);
      assert.ok(
        parsed.violations.some((v) => v.code === tc.expectedCode),
        `Esperava codigo ${tc.expectedCode} em ${JSON.stringify(parsed.violations)}`,
      );
    });
  }

  it('recusa patch misto contendo arquivo valido + arquivo proibido', () => {
    const mixed = [
      makeEditFilePatch('apps/web/app/page.tsx'),
      makeNewFilePatch('apps/api/src/bypass.ts'),
    ].join('\n');
    const patchFile = writePatchFile('neg-misto.diff', mixed);
    const res = runValidator([patchFile]);
    assert.equal(res.status, EXIT_REJECTED);
    assert.match(res.stderr, /RECUSADO/);
    assert.match(res.stderr, /BACKEND_PROIBIDO/);
  });

  it('recusa rename tirando arquivo de apps/web/e2e/holdout/ para pasta comum', () => {
    const patchFile = writePatchFile(
      'neg-rename-holdout.diff',
      makeRenamePatch('apps/web/e2e/holdout/visual-design-system.spec.ts', 'apps/web/e2e/movido.spec.ts'),
    );
    const res = runValidator([patchFile, '--json']);
    assert.equal(res.status, EXIT_REJECTED);
    const parsed = JSON.parse(res.stderr);
    assert.ok(parsed.violations.some((v) => v.code === 'HOLDOUT_PROIBIDO'));
  });

  it('recusa rename de apps/web/ para apps/api/', () => {
    const patchFile = writePatchFile(
      'neg-rename-api.diff',
      makeRenamePatch('apps/web/lib/util.ts', 'apps/api/src/util.ts'),
    );
    const res = runValidator([patchFile, '--json']);
    assert.equal(res.status, EXIT_REJECTED);
    const parsed = JSON.parse(res.stderr);
    assert.ok(parsed.violations.some((v) => v.code === 'BACKEND_PROIBIDO'));
  });

  it('recusa rename tirando arquivo de apps/api/ para apps/web/ (tentativa de apagar back-end)', () => {
    const patchFile = writePatchFile(
      'neg-rename-from-api.diff',
      makeRenamePatch('apps/api/src/main.ts', 'apps/web/app/roubado.ts'),
    );
    const res = runValidator([patchFile, '--json']);
    assert.equal(res.status, EXIT_REJECTED);
    const parsed = JSON.parse(res.stderr);
    assert.ok(parsed.violations.some((v) => v.code === 'BACKEND_PROIBIDO'));
  });

  it('recusa --check-apply quando patch valido de escopo nao aplica na arvore', () => {
    const patch = makeEditFilePatch(
      'apps/web/app/page.tsx',
      'linha inexistente no arquivo real',
      'substituicao',
    );
    const res = runValidator(['--stdin', '--check-apply', '--json'], { input: patch });
    assert.equal(res.status, EXIT_REJECTED);
    const parsed = JSON.parse(res.stderr);
    assert.ok(parsed.violations.some((v) => v.code === 'CONFLITO_APLICACAO'));
  });

  it('recusa criacao de symlink (mode 120000) mesmo dentro de apps/web/app/', () => {
    const patchFile = writePatchFile(
      'neg-symlink.diff',
      makeModePatch('apps/web/app/escape-link', '120000', '../../api/src/main.ts'),
    );
    const res = runValidator([patchFile, '--json']);
    assert.equal(res.status, EXIT_REJECTED);
    const parsed = JSON.parse(res.stderr);
    assert.ok(parsed.violations.some((v) => v.code === 'SYMLINK_PROIBIDO'));
  });

  it('recusa criacao de submodulo/gitlink (mode 160000) dentro de apps/web/lib/', () => {
    const patchFile = writePatchFile(
      'neg-submodule.diff',
      makeModePatch('apps/web/lib/submodulo', '160000', 'Subproject commit 1111111111111111111111111111111111111111'),
    );
    const res = runValidator([patchFile, '--json']);
    assert.equal(res.status, EXIT_REJECTED);
    const parsed = JSON.parse(res.stderr);
    assert.ok(parsed.violations.some((v) => v.code === 'SUBMODULO_PROIBIDO'));
  });

  it('recusa patch vazio, arquivo inexistente, patch malformado e falta de argumentos', () => {
    const emptyFile = writePatchFile('neg-vazio.diff', '   \n\n');
    assert.equal(runValidator([emptyFile]).status, EXIT_REJECTED);

    const missingFile = path.join(tmpDir, 'nao-existe.diff');
    assert.equal(runValidator([missingFile]).status, EXIT_REJECTED);

    const brokenFile = writePatchFile(
      'neg-malformado.diff',
      'diff --git a/apps/web/app/x.ts b/apps/web/app/x.ts\n@@ -1,99 +1,99 @@\n+quebrado\n',
    );
    assert.equal(runValidator([brokenFile]).status, EXIT_REJECTED);

    assert.equal(runValidator([]).status, EXIT_REJECTED);
  });

  it('recusa patch que excede --max-loc configurado', () => {
    const lines = Array.from({ length: 12 }, (_, i) => `export const linha${i} = ${i};`);
    const patchFile = writePatchFile('neg-max-loc.diff', makeNewFilePatch('apps/web/lib/grande.ts', lines));
    const res = runValidator([patchFile, '--max-loc', '5', '--json']);
    assert.equal(res.status, EXIT_REJECTED);
    const parsed = JSON.parse(res.stderr);
    assert.ok(parsed.violations.some((v) => v.code === 'EXCEDE_MAX_LOC'));
  });

  it('recusa travessia de caminho, barra invertida e caminho absoluto em validatePath()', () => {
    assert.equal(validatePath('apps/web/app/../../../apps/api/x.ts').code, 'TRAVESSIA_CAMINHO');
    assert.equal(validatePath('apps\\web\\app\\page.tsx').code, 'BARRA_INVERTIDA');
    assert.equal(validatePath('/etc/passwd').code, 'CAMINHO_ABSOLUTO');
    assert.equal(validatePath('C:/Windows/win.ini').code, 'CAMINHO_ABSOLUTO');
    assert.equal(validatePath('Apps/Web/app/page.tsx').code, 'FORA_ESCOPO_FRONT');
  });
});
