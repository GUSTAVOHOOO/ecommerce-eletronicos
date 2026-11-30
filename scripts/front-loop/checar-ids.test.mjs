#!/usr/bin/env node
/**
 * Suite de testes para scripts/front-loop/checar-ids.mjs.
 * Executa via: `node --test scripts/front-loop/checar-ids.test.mjs`
 */

import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, before, describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';

import {
  checkFiles,
  extractIdsFromLine,
  loadCatalog,
} from './checar-ids.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, '../..');
const SCRIPT_PATH = path.join(__dirname, 'checar-ids.mjs');

let tmpDir;
let catalog;

function writeTempDoc(name, content) {
  const filePath = path.join(tmpDir, name);
  fs.writeFileSync(filePath, content, 'utf8');
  return filePath;
}

function runChecker(args, { cwd = REPO_ROOT } = {}) {
  return spawnSync(process.execPath, [SCRIPT_PATH, ...args], {
    cwd,
    encoding: 'utf8',
    windowsHide: true,
  });
}

before(() => {
  tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'checar-ids-test-'));
  catalog = loadCatalog(REPO_ROOT);
});

after(() => {
  if (tmpDir && fs.existsSync(tmpDir)) {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

describe('extractIdsFromLine — extracao e expansao de intervalos', () => {
  it('expande intervalos simples e com crases', () => {
    assert.deepEqual(extractIdsFromLine('RN-CON-01..04'), [
      'RN-CON-01',
      'RN-CON-02',
      'RN-CON-03',
      'RN-CON-04',
    ]);
    assert.deepEqual(extractIdsFromLine('`FORM-01`..`03`'), [
      'FORM-01',
      'FORM-02',
      'FORM-03',
    ]);
    assert.deepEqual(extractIdsFromLine('`MT-01` .. `MT-03`'), [
      'MT-01',
      'MT-02',
      'MT-03',
    ]);
  });

  it('expande intervalos com lacuna e listas separadas por virgula', () => {
    assert.deepEqual(extractIdsFromLine('AUTH-01..02, 04..10'), [
      'AUTH-01',
      'AUTH-02',
      'AUTH-04',
      'AUTH-05',
      'AUTH-06',
      'AUTH-07',
      'AUTH-08',
      'AUTH-09',
      'AUTH-10',
    ]);
    assert.deepEqual(extractIdsFromLine('`AUTH-01,04,06..08`'), [
      'AUTH-01',
      'AUTH-04',
      'AUTH-06',
      'AUTH-07',
      'AUTH-08',
    ]);
  });

  it('expande intervalos com conector "a" entre IDs da mesma familia', () => {
    assert.deepEqual(extractIdsFromLine('`STACK-01` a `STACK-06`'), [
      'STACK-01',
      'STACK-02',
      'STACK-03',
      'STACK-04',
      'STACK-05',
      'STACK-06',
    ]);
  });

  it('nao gera falsos positivos em prosa ou normas externas', () => {
    assert.deepEqual(
      extractIdsFromLine('Use SHA-256, UTF-8, ISO-25010 e D-01, 10 vezes.'),
      ['D-01'],
    );
  });
});

describe('checar-ids.mjs — validacao contra catalogo do repositorio', () => {
  it('aceita IDs validos de todas as familias (exit 0)', () => {
    const file = writeTempDoc(
      'validos.md',
      [
        '# Spec de teste',
        '- Negocio e requisitos: UC-CON-06, RN-CAT-10, RF-CAT-01, RNF-SEG-11, TC-PED-01',
        '- Decisoes e plano: D-41, P-01, ADR-0007, M2-FE-01, MT-01, T05, T09a, TR-01',
        '- Skill: AUTH-06, FORM-16, API-14, ROTA-14, COMP-01, CSS-01, DEC-01, JS-01, PROD-01, STACK-01',
      ].join('\n'),
    );

    const res = runChecker([file]);
    assert.equal(res.status, 0, `stdout: ${res.stdout}\nstderr: ${res.stderr}`);
    assert.match(res.stdout, /Resumo: 23 IDs checados em 1 arquivo\(s\), 0 problema\(s\)\./);
  });

  it('acusa ID inexistente com "sem definicao" (exit 1)', () => {
    const file = writeTempDoc(
      'inexistente.md',
      [
        'Linha com valido D-41',
        'Linha com inexistentes RN-CAT-99, UC-CLI-05, AUTH-99, ADR-0099, M2-FE-99, T99',
      ].join('\n'),
    );

    const res = runChecker([file]);
    assert.equal(res.status, 1);
    assert.match(res.stdout, /RN-CAT-99 \| .*inexistente\.md:2 \| sem definicao/);
    assert.match(res.stdout, /UC-CLI-05 \| .*inexistente\.md:2 \| sem definicao/);
    assert.match(res.stdout, /AUTH-99 \| .*inexistente\.md:2 \| sem definicao/);
    assert.match(res.stdout, /ADR-0099 \| .*inexistente\.md:2 \| sem definicao/);
    assert.match(res.stdout, /M2-FE-99 \| .*inexistente\.md:2 \| sem definicao/);
    assert.match(res.stdout, /T99 \| .*inexistente\.md:2 \| sem definicao/);
    assert.match(res.stdout, /6 problema\(s\)\./);
  });

  it('acusa ID removido em removidas.md com "removido" (exit 1)', () => {
    const file = writeTempDoc(
      'removido.md',
      'Referencias obsoletas: AUTH-03, AUTH-11, STACK-04 e DEC-09.',
    );

    const res = runChecker([file]);
    assert.equal(res.status, 1);
    assert.match(res.stdout, /AUTH-03 \| .*removido\.md:1 \| removido/);
    assert.match(res.stdout, /AUTH-11 \| .*removido\.md:1 \| removido/);
    assert.match(res.stdout, /STACK-04 \| .*removido\.md:1 \| removido/);
    assert.match(res.stdout, /DEC-09 \| .*removido\.md:1 \| removido/);
    assert.match(res.stdout, /4 problema\(s\)\./);
  });

  it('valida expansao de intervalo com lacuna (AUTH-01..02, 04..10) e detecta lacuna invadida', () => {
    const okFile = writeTempDoc(
      'lacuna-ok.md',
      [
        'Intervalos corretos: AUTH-01..02, 04..10',
        'Outros validos: RN-CON-01..04 e FORM-01..19',
      ].join('\n'),
    );
    const okRes = runChecker([okFile]);
    assert.equal(okRes.status, 0, `stdout: ${okRes.stdout}`);
    assert.match(okRes.stdout, /Resumo: 32 IDs checados em 1 arquivo\(s\), 0 problema\(s\)\./);

    const badFile = writeTempDoc(
      'lacuna-erro.md',
      [
        'Intervalo continuo invadindo removidos: AUTH-01..14',
        'Intervalo com limite excedido: RN-CON-01..15',
      ].join('\n'),
    );
    const badRes = runChecker([badFile, '--json']);
    assert.equal(badRes.status, 1);
    const parsed = JSON.parse(badRes.stdout);
    assert.equal(parsed.ok, false);
    assert.equal(parsed.total_checados, 29);
    assert.equal(parsed.total_problemas, 4);
    assert.deepEqual(
      parsed.problemas.map((p) => [p.id, p.linha, p.problema]),
      [
        ['AUTH-03', 1, 'removido'],
        ['AUTH-11', 1, 'removido'],
        ['RN-CON-14', 2, 'sem definicao'],
        ['RN-CON-15', 2, 'sem definicao'],
      ],
    );
  });

  it('resolve caminhos relativos a raiz do repo mesmo executando a partir de apps/web', () => {
    const report = checkFiles(['docs/adr/0007-idempotency-key-nos-posts-criticos.md'], {
      cwd: path.join(REPO_ROOT, 'apps', 'web'),
      catalog,
    });
    assert.equal(report.ok, true);
    assert.deepEqual(report.arquivos, [
      'docs/adr/0007-idempotency-key-nos-posts-criticos.md',
    ]);
  });

  it('ignora linhas entre <!-- check-ids:ignorar-inicio --> e <!-- check-ids:ignorar-fim -->', () => {
    const file = writeTempDoc(
      'ignorar-historico.md',
      [
        'Antes do bloco: D-41 e AUTH-01.',
        '<!-- check-ids:ignorar-inicio -->',
        '| MT-01 | AUTH-03, AUTH-11, RN-CAT-99 | AUTH-01 | Historico |',
        '<!-- check-ids:ignorar-fim -->',
        'Depois do bloco: STACK-01 e DEC-01.',
      ].join('\n'),
    );

    const res = runChecker([file, '--json']);
    assert.equal(res.status, 0, `stdout: ${res.stdout}\nstderr: ${res.stderr}`);
    const parsed = JSON.parse(res.stdout);
    assert.equal(parsed.ok, true);
    assert.equal(parsed.total_checados, 4);
    assert.equal(parsed.total_problemas, 0);
  });

  it('retorna exit 1 quando o arquivo informado nao existe', () => {
    const res = runChecker(['arquivo-que-nao-existe-123.md']);
    assert.equal(res.status, 1);
    assert.match(res.stderr, /Arquivo nao encontrado/);
  });
});
