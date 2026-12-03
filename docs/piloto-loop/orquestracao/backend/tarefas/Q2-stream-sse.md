TAREFA Q2 (M2-BE-06) — GET /v1/notificacoes/stream (operationId assinarFluxoNotificacoes)

Branch base: feat/eventos-sse-marco2.

Objetivo: o Usuario autenticado (cliente, administrador ou operador logistico) recebe em tempo real, por Server-Sent Events, os eventos do outbox que o relay (Q1) publicou para ele, com reconexao por Last-Event-ID.

Vinculos: UC-COM-02, UC-COM-05, UC-COM-08, UC-SIS-04; RN-NOT-01 a RN-NOT-04; D-43, D-45, D-52, D-59; ADR-0006, ADR-0008; RNF-DES-04, RNF-SEG-14. Casos (e2e ficam para a Q4): TC-SIS-08 e a parte de API do TC-PED-10 (PIX aprovado aparece na tela em <= 2 s).

Ja existe (leia antes):
- src/modules/notificacoes/barramento-eventos.ts (BarramentoEventos, EventoPublicado, DestinatarioEvento) e relay-outbox.job.ts (Q1): o barramento so emite depois do COMMIT, com os destinatarios e os dados de EventoSseSaida.
- Tabelas outbox_eventos (sequencia, retida 24 h) e notificacoes (evento_id, usuario_id) — a reproducao por Last-Event-ID sai delas: eventos com sequencia > Last-Event-ID que tenham Notificacao para o Usuario.
- Contrato: operacao assinarFluxoNotificacoes (formato `id`/`event`/`data`, exemplo pedidoPago), EventoSseSaida, 401 e 429 LIMITE_CONEXOES_SSE.
- Autenticacao/papeis: siga como os outros controllers obtem a sessao (src/common/auth/acesso.ts, @Papeis, @SessaoAtual). Veja tambem docs/frontend.md secao 6 (o Route Handler do BFF que consome este stream) para os cabecalhos esperados.

Comportamento exigido:
1. Resposta 200 `text/event-stream` com `Cache-Control: no-cache, no-transform`, `X-Accel-Buffering: no` e `Connection: keep-alive`; flush imediato dos cabecalhos. Cada evento: `id: <sequencia>`, `event: <tipo>`, `data: <JSON de EventoSseSaida>` e linha em branco.
2. Last-Event-ID (so digitos; invalido = ignorar): antes de assinar o vivo, reenviar em ordem os eventos do Usuario com sequencia maior (janela de 24 h). Sem duplicar nem perder evento na emenda replay -> vivo: assine o barramento ANTES de ler o replay, guarde o maior id enviado e descarte do vivo o que for <= a ele.
3. Vivo: so eventos cujo destinatario e o Usuario da conexao (usuarioId), com titulo/texto/notificacaoId dele.
4. Heartbeat: comentario SSE (`: ping`) a cada 15 s para manter proxies abertos.
5. Limite de 5 conexoes simultaneas por Usuario na instancia (D-52): a 6a recebe 429 LIMITE_CONEXOES_SSE em Problem Details, antes de abrir o stream. O contador decrementa quando o cliente fecha (evento close da requisicao) — sem vazar assinatura, timer ou contador.
6. Nada de dados de outros Usuarios; nada de payload bruto do outbox alem do que EventoSseSaida define.

Arquivos: src/modules/notificacoes/ (ex.: fluxo-notificacoes.controller.ts, fluxo-notificacoes.service.ts, specs) e notificacoes.module.ts. Nao toque em src/modules/pagamentos/** nem em apps/api/eslint.config.mjs (a R1 roda em paralelo la).

Criterio de pronto: unitarios para formato do evento, filtro por usuario, emenda replay->vivo sem duplicar, limite 5 + decremento no close, heartbeat (timers falsos); typecheck, lint e test verdes.

Teto de LOC: 200 linhas de producao. Modelo: dificil.
