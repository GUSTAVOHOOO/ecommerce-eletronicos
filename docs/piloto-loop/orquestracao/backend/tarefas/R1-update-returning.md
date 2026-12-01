TAREFA R1 (correcao M2-BE-05/06) — UPDATE/DELETE ... RETURNING via EntityManager.query devolve [linhas, contagem]

Branch base: feat/eventos-sse-marco2.

Bug confirmado (achado da Q1): no TypeORM instalado (node_modules/.pnpm/typeorm@1.1.3.../driver/postgres/PostgresQueryRunner.js, linhas ~214-221), `m.query()` devolve `[raw.rows, raw.rowCount]` quando o comando e UPDATE ou DELETE, mesmo com RETURNING. Para SELECT/INSERT/WITH devolve `raw.rows`. O codigo que ja rodou em PostgreSQL (src/modules/pedidos/criacao-pedido.service.ts linha ~161, src/modules/carrinho/carrinho.service.ts linha ~319) contorna com CTE: `WITH x AS (UPDATE ... RETURNING ...) SELECT ... FROM x`. Os testes unitarios nao pegaram porque os fakes devolvem so as linhas.

Pontos quebrados:
1. src/modules/pagamentos/expiracao-prazo.job.ts ~103: `const [produto] = await m.query('UPDATE produtos ... RETURNING estoque')` — produto vira o array de linhas, produto.estoque e undefined e o INSERT da movimentacao DEVOLUCAO quebra. Toda expiracao com itens falha. CRITICO.
2. src/modules/pagamentos/expiracao-prazo.job.ts ~113: `const [uso] = await m.query('UPDATE usos_cupom ... RETURNING cupom_id')` — uso e sempre truthy e uso.cupom_id e undefined; o cupom nao e devolvido certo.
3. src/modules/pagamentos/criacao-pagamento.service.ts ~127: `pagos.length` e sempre 2, a guarda "Pedido mudou de Status durante o pagamento" nunca dispara.

Correcao:
- Reescreva os 3 pontos no padrao CTE ja usado no repositorio. Revise TODOS os outros `m.query(`/`.query(` de apps/api/src com UPDATE ou DELETE que usem o retorno (o relay e o webhook nao leem o retorno; confirme).
- Corrija os fakes dos specs afetados para refletirem o comportamento real (UPDATE/DELETE sem CTE devolvem [linhas, contagem]) e acrescente um teste que falharia com o codigo antigo em cada ponto.
- TRAVA PERMANENTE (Camada 0 do loop): em apps/api/eslint.config.mjs, uma regra `no-restricted-syntax` que acusa string literal ou template cujo texto COMECA (apos espacos) por UPDATE ou DELETE e contem RETURNING, com a mensagem: "UPDATE/DELETE ... RETURNING em query() devolve [linhas, contagem] no TypeORM; use WITH x AS (...) SELECT ... FROM x". Prove que ela acusa o padrao antigo (rode o lint num caso de teste ou mostre a saida antes da correcao) e que o repositorio inteiro passa depois.

Commits (2, nesta ordem, para o coordenador separar por PR):
- A: `fix(api): ler RETURNING de UPDATE via CTE em criarPagamento e travar o padrao no ESLint` — criacao-pagamento.service.ts (+ spec) e eslint.config.mjs.
- B: `fix(api): devolver estoque e cupom via CTE no job de expiracao` — expiracao-prazo.job.ts (+ spec).

Escopo extra permitido nesta tarefa: apps/api/eslint.config.mjs.

Criterio de pronto: typecheck, lint e test verdes; worker_done com os 2 hashes.

Teto de LOC: 60 linhas de producao. Modelo: dificil.
