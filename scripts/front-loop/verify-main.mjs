#!/usr/bin/env node
/**
 * Verificacao completa (nivel `verify:main`) para `apps/web`.
 *
 * Executa em sequencia (falha imediatamente se qualquer etapa falhar):
 *   1. lint (ESLint em todo apps/web)
 *   2. limpeza de apps/web/.next/types (preservando o restante de .next) + typecheck (tsc --noEmit)
 *   3. test (todos os testes unitarios Vitest)
 *   4. build (next build de producao)
 *   5. test:e2e (Playwright mobile e desktop)
 *   6. lhci:autorun (Lighthouse CI sobre o build ja gerado, porta 3100)
 *   7. test:e2e:holdout (SOMENTE se existirem baselines PNG em apps/web/e2e/__screenshots__/;
 *      caso contrario, emite aviso explicito e segue)
 *
 * Exibe o tempo de cada etapa e o tempo total ao final.
 */

import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const REPO_ROOT = path.resolve(__dirname, '../..');
const WEB_DIR = path.join(REPO_ROOT, 'apps', 'web');
const NEXT_TYPES_DIR = path.join(WEB_DIR, '.next', 'types');
const SCREENSHOTS_DIR = path.join(WEB_DIR, 'e2e', '__screenshots__');

function cleanNextTypes() {
  if (fs.existsSync(NEXT_TYPES_DIR)) {
    fs.rmSync(NEXT_TYPES_DIR, { recursive: true, force: true });
    process.stdout.write(
      '\n[verify:main] Limpeza pre-typecheck: apps/web/.next/types removido (restante de .next preservado).\n',
    );
  } else {
    process.stdout.write(
      '\n[verify:main] Limpeza pre-typecheck: apps/web/.next/types ausente (nada a remover).\n',
    );
  }
}

function formatDuration(ms) {
  if (ms < 1000) return `${ms}ms`;
  const totalSeconds = ms / 1000;
  if (totalSeconds < 60) return `${totalSeconds.toFixed(2)}s`;
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = (totalSeconds - minutes * 60).toFixed(1);
  return `${minutes}m ${seconds}s`;
}

function findBaselinePngs(dir, found = []) {
  if (!fs.existsSync(dir)) return found;
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  for (const entry of entries) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      findBaselinePngs(fullPath, found);
    } else if (entry.isFile() && entry.name.toLowerCase().endsWith('.png')) {
      found.push(path.relative(REPO_ROOT, fullPath).replace(/\\/g, '/'));
    }
  }
  return found.sort();
}

function runPnpmWebScript(scriptName) {
  const npmExecPath = process.env.npm_execpath;
  if (npmExecPath && /\.(c?m?js)$/i.test(npmExecPath) && fs.existsSync(npmExecPath)) {
    return spawnSync(process.execPath, [npmExecPath, 'run', scriptName], {
      cwd: WEB_DIR,
      stdio: 'inherit',
      env: process.env,
    });
  }

  const isWin = process.platform === 'win32';
  return spawnSync(isWin ? 'pnpm.cmd' : 'pnpm', ['run', scriptName], {
    cwd: WEB_DIR,
    stdio: 'inherit',
    shell: isWin,
    env: process.env,
  });
}

function printSummary(results, totalMs) {
  process.stdout.write('\n=== Resumo verify:main (apps/web) ===\n');
  for (const item of results) {
    const tag =
      item.status === 'passed'
        ? 'PASS'
        : item.status === 'skipped'
          ? 'SKIP'
          : 'FAIL';
    const note = item.note ? ` — ${item.note}` : '';
    process.stdout.write(
      `  [${tag}] ${item.label.padEnd(20, ' ')} ${formatDuration(item.durationMs).padStart(10, ' ')}${note}\n`,
    );
  }
  process.stdout.write(`  Total: ${formatDuration(totalMs)}\n`);
}

function main() {
  const totalStarted = Date.now();
  const results = [];

  const steps = [
    { script: 'lint', label: 'lint' },
    { script: 'typecheck', label: 'typecheck' },
    { script: 'test', label: 'test (unitarios)' },
    { script: 'build', label: 'build' },
    { script: 'test:e2e', label: 'test:e2e' },
    { script: 'lhci:autorun', label: 'lhci:autorun' },
  ];

  process.stdout.write('=== Iniciando verify:main (verificacao completa de apps/web) ===\n');

  for (const step of steps) {
    if (step.script === 'typecheck') {
      cleanNextTypes();
    }
    process.stdout.write(`\n[verify:main] Executando: pnpm --filter web run ${step.script}\n`);
    const started = Date.now();
    const proc = runPnpmWebScript(step.script);
    const durationMs = Date.now() - started;

    if (proc.error) {
      results.push({
        label: step.label,
        status: 'failed',
        durationMs,
        note: proc.error.message,
      });
      printSummary(results, Date.now() - totalStarted);
      process.stderr.write(
        `\n[verify:main] FALHA ao executar "${step.script}": ${proc.error.message}\n`,
      );
      process.exit(1);
    }

    const exitCode = proc.status ?? 1;
    if (exitCode !== 0) {
      results.push({
        label: step.label,
        status: 'failed',
        durationMs,
        note: `exit code ${exitCode}`,
      });
      printSummary(results, Date.now() - totalStarted);
      process.stderr.write(
        `\n[verify:main] FALHA na etapa "${step.label}" (exit code ${exitCode}).\n`,
      );
      process.exit(exitCode);
    }

    results.push({
      label: step.label,
      status: 'passed',
      durationMs,
    });
    process.stdout.write(
      `[verify:main] OK: ${step.label} (${formatDuration(durationMs)})\n`,
    );
  }

  // Etapa condicional: test:e2e:holdout somente se existirem baselines PNG em apps/web/e2e/__screenshots__/
  const holdoutStarted = Date.now();
  const baselines = findBaselinePngs(SCREENSHOTS_DIR);

  if (baselines.length === 0) {
    const durationMs = Date.now() - holdoutStarted;
    const warning =
      'AVISO: nenhum baseline PNG encontrado em apps/web/e2e/__screenshots__/ — pulando test:e2e:holdout.';
    process.stdout.write(`\n[verify:main] ${warning}\n`);
    results.push({
      label: 'test:e2e:holdout',
      status: 'skipped',
      durationMs,
      note: 'sem baselines em apps/web/e2e/__screenshots__/',
    });
  } else {
    process.stdout.write(
      `\n[verify:main] ${baselines.length} baseline(s) encontrado(s) em apps/web/e2e/__screenshots__/. Executando: pnpm --filter web run test:e2e:holdout\n`,
    );
    const proc = runPnpmWebScript('test:e2e:holdout');
    const durationMs = Date.now() - holdoutStarted;

    if (proc.error) {
      results.push({
        label: 'test:e2e:holdout',
        status: 'failed',
        durationMs,
        note: proc.error.message,
      });
      printSummary(results, Date.now() - totalStarted);
      process.stderr.write(
        `\n[verify:main] FALHA ao executar "test:e2e:holdout": ${proc.error.message}\n`,
      );
      process.exit(1);
    }

    const exitCode = proc.status ?? 1;
    if (exitCode !== 0) {
      results.push({
        label: 'test:e2e:holdout',
        status: 'failed',
        durationMs,
        note: `exit code ${exitCode}`,
      });
      printSummary(results, Date.now() - totalStarted);
      process.stderr.write(
        `\n[verify:main] FALHA na etapa "test:e2e:holdout" (exit code ${exitCode}).\n`,
      );
      process.exit(exitCode);
    }

    results.push({
      label: 'test:e2e:holdout',
      status: 'passed',
      durationMs,
      note: `${baselines.length} baseline(s)`,
    });
    process.stdout.write(
      `[verify:main] OK: test:e2e:holdout (${formatDuration(durationMs)})\n`,
    );
  }

  printSummary(results, Date.now() - totalStarted);
  process.exit(0);
}

main();
