TAREFA DS1 (Marco 4, gate de desempenho) — JIT do PostgreSQL desligado na conexão da API

Branch base: feat/backend-marco4. Use --base-branch dela.

Vínculos: RNF-DES-02 (p95 <= 300 ms nas leituras de catálogo), D-69; teste de carga de tests/carga/README.md.

Por que: no gate do M4, o k6 contra o banco de carga (postgres:18-alpine, a mesma imagem do docker-compose.yml do projeto) deu p95 de 2,2 s na busca, com mínimo de 921 ms. O auto_explain mostrou a consulta de `ProdutosService.buscar` executando em ~28 ms e o JIT do PostgreSQL gastando 615 ms (115 funções; Inlining 53, Optimization 315, Emission 242), porque o custo estimado passa de `jit_above_cost` (100000). Com `jit = off` no papel ecommerce_app a mesma busca caiu de 720-810 ms para 90-126 ms ponta a ponta. O PostgreSQL nativo dos e2e (Windows) não tem JIT (`pg_jit_available() = false`), por isso os e2e nunca viram o problema. A API é OLTP: o JIT não compensa em nenhuma consulta dela.

Exigências:
1. Em `apps/api/src/database/typeorm-options.ts`, `criarOpcoesTypeOrmRuntime` passa a desligar o JIT em toda conexão do pool da API, por parâmetro de conexão do node-postgres (`extra: { options: '-c jit=off' }`), com um comentário curto citando o motivo (custo de compilação maior que a consulta). Não mude `criarOpcoesTypeOrmMigracoes`.
2. Sem variável de ambiente nova, sem mudança em infra/, packages/contrato/ ou docker-compose.yml, e sem `SET LOCAL jit` espalhado pelos serviços.
3. Unit test em `typeorm-options.spec.ts`: as opções de runtime levam o parâmetro, e as de migração não.
4. Um e2e curto (arquivo novo `test/conexao-banco.e2e-spec.ts`, com a linha de gate igual à de `test/pedidos.e2e-spec.ts:11`): sobe a app e confere `SHOW jit` = `off` por uma consulta do DataSource da app. Funciona mesmo sem JIT disponível no servidor.

NÃO rode test:e2e, migration:run, db:seed nem o k6 (são do coordenador).

Critério de pronto: typecheck, lint e test verdes; um commit só; worker_done com o hash.

Teto de LOC: 15 linhas de produção. Modelo: simples.
