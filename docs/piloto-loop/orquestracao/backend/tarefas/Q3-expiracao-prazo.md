TAREFA Q3 (M2-BE-06) — Job de expiracao do Prazo de Pagamento

Branch base: feat/eventos-sse-marco2 (empilhada sobre feat/pagamentos-marco2). Use --base-branch dela; o "feat/pagamentos-marco2" da spec comum vale como exemplo.

Objetivo: a cada 1 minuto, cancelar os Pedidos cujo Prazo de Pagamento venceu sem Pagamento aprovado, devolvendo Estoque e Cupom na mesma transacao.

Vinculos: UC-SIS-02 (com extensoes); RN-PAG-03, RN-EST-04, RN-PRC-14; D-56; ADR-0005, ADR-0009; RNF-CON-08, RNF-FLX-05. Casos (e2e ficam para a Q4): TC-SIS-07 (2 instancias, 100 Pedidos vencidos processados em ate 1 min, sem duplicar devolucao).

Ja existe (leia antes):
- src/modules/pedidos/criacao-pedido.service.ts: como a Reserva de Estoque e feita (UPDATE produtos ... e INSERT em movimentacoes_estoque, ordem crescente de produto_id) e como o uso de Cupom e gravado (usos_cupom). A devolucao e o espelho disso: movimentacao tipo DEVOLUCAO e usos_cupom.devolvido_em.
- Migracoes de Carrinhos/Pedidos e de Pagamentos: colunas de pedidos (status, prazo_pagamento_em, cancelado_em/motivo se houver), historico_pedido (ck_historico_transicao), pagamentos (gatilho tg_pagamentos_transicao: PENDENTE -> EXPIRADO e permitido), movimentacoes_estoque, usos_cupom, outbox_eventos (ck_outbox_tipo).
- Padrao de job: src/modules/carrinho/limpeza-carrinhos.job.ts. Flag JOBS_HABILITADOS em src/config/env.ts (commit 5520494): com false o job nao agenda o setInterval.
- Decisao do coordenador: o cancelamento grava outbox PEDIDO_STATUS_ALTERADO (AGUARDANDO_PAGAMENTO -> CANCELADO). NAO crie migracao nem tipo novo de outbox.

Comportamento exigido:
1. Metodo publico `processarLote()` (chamado pelo setInterval e pelo e2e) que seleciona Pedidos `status = 'AGUARDANDO_PAGAMENTO' AND prazo_pagamento_em <= now()` com `FOR UPDATE SKIP LOCKED` e processa cada um numa transacao propria (falha de um nao impede os outros). Dimensione o lote para 100 Pedidos caberem em menos de 1 min com 2 instancias.
2. Por Pedido, na MESMA transacao: Pedido -> CANCELADO (preencha as colunas de cancelamento que o esquema tiver, ator SISTEMA); Pagamentos PENDENTE -> EXPIRADO; devolucao de Estoque de cada item em ordem crescente de produto_id (UPDATE produtos + movimentacao DEVOLUCAO), mantendo o invariante produtos.estoque = SUM(movimentacoes_estoque) (RNF-CON-03); Cupom devolvido (usos_cupom.devolvido_em = now()) se houver; historico_pedido (AGUARDANDO_PAGAMENTO -> CANCELADO, autor SISTEMA); outbox PEDIDO_STATUS_ALTERADO.
3. Revalide dentro da transacao (status ainda AGUARDANDO_PAGAMENTO e prazo vencido) antes de agir: um webhook de aprovacao pode ter chegado entre a selecao e o lock.
4. Agendamento a cada 60 s respeitando JOBS_HABILITADOS e trava de reentrada. Log info com a contagem de cancelados por lote; erro por Pedido com o pedidoId (sem dados pessoais).

Arquivos: apps/api/src/modules/pagamentos/expiracao-prazo.job.ts (+ spec) e o registro no pagamentos.module.ts. Nao toque em src/modules/notificacoes/**, app.module.ts nem app-core.module.ts (a Q1 mexe neles em paralelo).

Criterio de pronto: unitarios cobrindo itens 1–4 (inclusive revalidacao que desiste quando o Pedido ja foi pago e ordem crescente de produto_id na devolucao); typecheck, lint e test verdes.

Teto de LOC: 200 linhas de producao. Modelo: dificil.
