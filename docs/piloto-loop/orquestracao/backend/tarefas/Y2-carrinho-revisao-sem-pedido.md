TAREFA Y2 (conserto do gate do Marco 3) — Teste da revisao no carrinho.e2e sem assumir zero Pedidos do Cliente

Branch base: feat/backend-marco3. Use --base-branch dela.

Problema (observado pelo coordenador no PostgreSQL): test/carrinho.e2e-spec.ts, it "revisa em uma fotografia consistente sem reservar Estoque ou consumir Cupom", linha ~468:
- o teste afirma `SELECT id FROM pedidos WHERE cliente_id = $1` igual a [];
- desde a Y1 (commit 71fbaae) a suite nao apaga mais os Pedidos de outro it() do mesmo Cliente, entao sobra 1 Pedido e o teste falha.
A intencao do teste e "a revisao nao cria Pedido nem Movimentacao nem uso de Cupom".

Objetivo: so testes. Faca o teste medir antes e depois da revisao: conte (ou liste ids de) Pedidos do Cliente, Movimentacoes do Produto e usos do Cupom antes de revisar, e afirme que nada novo apareceu depois. Nao volte a apagar Pedidos. Confira os demais asserts absolutos desse it() (movimentacoes_estoque do produto, usos_cupom) pelo mesmo motivo e torne-os relativos se dependerem de outros it().

Arquivos: so apps/api/test/carrinho.e2e-spec.ts. Nao rode e2e. Rode typecheck e lint.

Criterio de pronto: typecheck e lint verdes; no worker_done, o diff resumido do it().

Teto: sem teto de producao. Modelo: simples.
