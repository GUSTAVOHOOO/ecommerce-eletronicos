TAREFA ES1 (Marco 4, M4-BE-02) — Movimentacoes de Estoque e Notificacao de Estoque Minimo

Branch base: feat/backend-marco4. Use --base-branch dela.

Operacoes: adminListarMovimentacoesEstoque, adminRegistrarMovimentacaoEstoque.

Vinculos: UC-ADM-03 (fluxo, 2a, 3a, 3b, 4a, *a), RN-EST-01, RN-EST-02, RN-EST-05, RN-EST-06, RN-NOT-03, ADR-0005, RNF-CON-03; modelo de dados 3.6 (`movimentacoes_estoque`, ck_movimentacoes_*) e 4.2. Leia a decisao 8 do plano-m4.md.

Ja existe: a reserva da criacao de Pedido (src/modules/pedidos/criacao-pedido.service.ts) e devolverReservas; a regra de Notificacao ESTOQUE_MINIMO_ATINGIDO em src/modules/notificacoes/regras-notificacao.ts:75 (mas nenhum servico grava esse evento no outbox).

Comportamento:
1. Registrar ENTRADA (quantidade > 0) ou AJUSTE (positivo ou negativo, != 0), sempre com motivo e autor. Na mesma transacao: trava o Produto, grava a Movimentacao e atualiza `produtos.estoque` (estoque = soma das Movimentacoes). Ajuste que deixaria o Estoque negativo: recusa com o Estoque atual (codigo e status do contrato), sem gravar nada. O ajuste vale sobre o valor atual travado (UC-ADM-03 3b).
2. Helper unico (ex.: src/modules/pedidos/estoque-minimo.ts): dado produtoId, estoque antes, estoque depois e estoque_minimo, grava `ESTOQUE_MINIMO_ATINGIDO` no outbox SO quando antes > minimo e depois <= minimo. Chame-o na Movimentacao do admin E na reserva da criacao de Pedido (lacuna herdada do Marco 2), sem mudar mais nada na criacao.
3. Listagem paginada do historico com autor, tipo, quantidade, motivo e Pedido quando houver.
4. Auditoria: CRIACAO em `movimentacoes_estoque`.

Testes unitarios: entrada, ajuste +/-, quantidade 0 e sem motivo (400), negativo recusado, cruzamento unico (8->5 notifica, 5->4 nao, 4->9->5 notifica de novo), helper chamado na reserva, auditoria.

NAO rode test:e2e, migration:run nem seed.

Criterio de pronto: typecheck, lint e test verdes; no worker_done diga o arquivo:linha onde a reserva passou a chamar o helper.

Teto de LOC: 220 linhas de producao. Modelo: dificil.
