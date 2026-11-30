/**
 * Configuração do teste de mutação incremental com StrykerJS em `apps/web/lib/`.
 *
 * Executado apenas sob demanda via `pnpm --filter web run test:mutation`
 * (revisão quinzenal ou ao alterar lógica pura em `apps/web/lib/`).
 * Não participa de `verify:tarefa` nem de `verify:main`.
 *
 * Relatórios gravados somente localmente em `apps/web/reports/mutation/`
 * (ignorado no git; nenhum reporter envia dados para serviços externos).
 *
 * @type {import('@stryker-mutator/api/core').PartialStrykerOptions}
 */
const config = {
  packageManager: 'pnpm',
  // Resolve o plugin a partir de apps/web (necessário no isolamento estrito do pnpm).
  plugins: [import.meta.resolve('@stryker-mutator/vitest-runner')],
  testRunner: 'vitest',
  vitest: {
    configFile: 'vitest.config.ts',
  },
  coverageAnalysis: 'perTest',
  // Evita recarregar o grafo Vitest para mutantes estáticos de topo de módulo
  // (~270 mutantes em schemas/tabelas constantes que consumiriam ~95% do tempo total).
  ignoreStatic: true,
  mutate: [
    'lib/**/*.ts',
    '!lib/**/*.test.ts',
    '!lib/**/*.spec.ts',
    '!lib/**/*.d.ts',
    '!lib/**/*.tsx',
    '!lib/**/__snapshots__/**',
    '!lib/**/*.snap',
  ],
  incremental: true,
  incrementalFile: 'reports/mutation/stryker-incremental.json',
  tempDirName: '.stryker-tmp',
  reporters: ['clear-text', 'progress', 'html'],
  htmlReporter: {
    fileName: 'reports/mutation/mutation.html',
  },
  thresholds: {
    high: 85,
    low: 75,
    break: 75,
  },
};

export default config;
