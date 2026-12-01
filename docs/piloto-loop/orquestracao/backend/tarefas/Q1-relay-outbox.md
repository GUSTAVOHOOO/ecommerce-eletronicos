TAREFA Q1 (M2-BE-06) — Relay do outbox e geracao de Notificacoes

Branch base: feat/eventos-sse-marco2 (empilhada sobre feat/pagamentos-marco2). Use --base-branch dela; o "feat/pagamentos-marco2" da spec comum vale como exemplo.

Objetivo: um job a cada 1 s le os eventos pendentes de outbox_eventos, gera as Notificacoes de cada papel e marca o evento como publicado, entregando-o tambem a um barramento em memoria que o SSE (fatia Q2) vai assinar.

Vinculos: UC-SIS-04; RN-NOT-01, RN-NOT-02, RN-NOT-03; D-43, D-45, D-59, D-60; ADR-0006, ADR-0008; RNF-CON-06, RNF-CON-08, RNF-DES-04, RNF-DES-05. Casos (e2e ficam para a Q4): TC-SIS-08.

Ja existe (leia antes):
- Tabelas outbox_eventos (sequencia, publicado_em, tentativas, ultimo_erro, ck_outbox_tipo) e notificacoes (uq_notificacoes_evento (evento_id, usuario_id), ck_notificacoes_tipo, fk evento ON DELETE SET NULL) na migracao 1764374404000-PagamentosEEventos.ts.
- Quem grava outbox hoje: src/modules/pagamentos/criacao-pagamento.service.ts e webhook-pagamentos.service.ts (formato do payload: pedidoId, numeroPedido, pagamentoId, statusAnterior/statusNovo ou motivoRecusa). Leia tambem src/modules/pedidos/criacao-pedido.service.ts para ver se ele grava outbox.
- Padrao de job: src/modules/carrinho/limpeza-carrinhos.job.ts (setInterval no onModuleInit, unref, trava de reentrada `executando`, clearInterval no onModuleDestroy).
- Flag de ambiente JOBS_HABILITADOS (src/config/env.ts, commit 5520494): com false o job NAO agenda o setInterval (os e2e desligam e chamam o lote direto).
- Contrato: TipoEventoOutbox, TipoNotificacao, EventoSseSaida e NotificacaoSaida (para o formato que o barramento vai carregar).
- ATENCAO: src/app-core.module.ts (nucleo SEM banco, usado por e2e leves) importa NotificacoesModule. Como o modulo passa a usar DataSource, tire-o do AppCoreModule e registre em src/app.module.ts (a mesma armadilha ja aconteceu com PagamentosModule).

Comportamento exigido:
1. Metodo publico `processarLote()` (o e2e e o setInterval chamam o mesmo): numa transacao, `SELECT ... FROM outbox_eventos WHERE publicado_em IS NULL ORDER BY sequencia LIMIT 50 FOR UPDATE SKIP LOCKED`. Duas instancias rodando ao mesmo tempo nunca processam o mesmo evento.
2. Para cada evento, decidir os destinatarios e o TipoNotificacao conforme RN-NOT-01..03 e D-59 (Cliente do Pedido para mudanca de status, recusa e estorno; Operadores Logisticos para Pedido pago; etc.). Leia as RN inteiras; tipos sem regra no Marco 2 sao marcados publicados sem Notificacao, com log debug.
3. Inserir Notificacoes com titulo/texto em portugues (limites 120/500 do esquema) e `ON CONFLICT (evento_id, usuario_id) DO NOTHING` (entrega at-least-once sem duplicar). Marcar `publicado_em = now()` na mesma transacao.
4. Falha num evento: nao derruba o lote; incrementa `tentativas`, grava `ultimo_erro` (sem dados sensiveis) e segue (use SAVEPOINT por evento ou equivalente).
5. Depois do COMMIT, publicar cada evento num barramento em memoria (provider exportado pelo NotificacoesModule, ex.: BarramentoEventos com Subject/EventEmitter) carregando sequencia, tipo, usuarios destinatarios e os dados que EventoSseSaida precisa. Nada e publicado se a transacao falhar.
6. Retencao (D-45, D-60): eventos publicados ha mais de 24 h podem ser apagados (Last-Event-ID so precisa de 24 h). Faca isso no maximo uma vez por minuto, com SKIP LOCKED, sem segurar o lote principal.
7. Agendamento a cada 1 s respeitando JOBS_HABILITADOS e a trava de reentrada; nunca dois lotes simultaneos na mesma instancia.

Arquivos: apps/api/src/modules/notificacoes/** (ex.: relay-outbox.job.ts, regras-notificacao.ts, barramento-eventos.ts, specs), notificacoes.module.ts, app.module.ts e app-core.module.ts (so a troca do modulo). Nao toque em src/modules/pagamentos/** (a fatia Q3 roda em paralelo la) nem crie o endpoint SSE (Q2).

Criterio de pronto: unitarios para a escolha de destinatarios por tipo, idempotencia (ON CONFLICT), falha isolada por evento e publicacao so apos commit; typecheck, lint e test verdes.

Teto de LOC: 250 linhas de producao. Modelo: dificil.
