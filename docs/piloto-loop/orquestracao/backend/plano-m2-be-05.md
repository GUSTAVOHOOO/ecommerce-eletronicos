# M2-BE-05 — Pagamentos, Gateway Simulado e webhook (fatias)

Branch da entrega: `feat/pagamentos-marco2` (a partir de `feat/criacao-pedido-marco2`). Linha do plano: `docs/plano-de-implementacao.md` §7.3.

Já existe na stack e deve ser reaproveitado: `common/idempotencia/idempotencia.ts` (`executarIdempotente`, operação `CRIAR_PAGAMENTO`), `common/webhook/hmac-webhook.ts` (`assinarWebhook`, `validarWebhook`, janela de 300 s), `cli/simular-webhook.ts`, `rawBody: true` em `main.ts`, migração `1764374404000-PagamentosEEventos.ts` (tabelas `pagamentos`, `estornos`, `outbox_eventos`, `webhook_eventos_processados`, `idempotency_keys` e o gatilho `tg_pagamentos_transicao`).

| # | Fatia | Modelo | Teto LOC (produção) | Depende de | Estado |
|---|---|---|---|---|---|
| P1 | Interface `GatewayPagamento` + Gateway Simulado | — (coordenador) | — | — | feito `18dc844` |
| P2 | `POST /v1/pedidos/{pedidoId}/pagamentos` (`criarPagamento`) | Opus | 300 | P1 | feito `db59daf` (+ contrato 503 `e16e86c`) |
| P4 | `POST /v1/webhooks/pagamentos`: eventos `PAGAMENTO_*` | Opus | 250 | P1 | feito `d29c854` |
| P3 | `GET` lista e detalhe de Pagamentos | Sonnet | 150 | P2 (reusa o mapeamento de saída) | feito `abd5fca` |
| P5 | CLI `dev:simular-webhook` enviando de verdade (hoje é stub do Marco 0) e chave `motivoRecusa` | Sonnet | 120 | P4 | feito `88ef3d7` |
| P6 | E2E da API: TC-PAG-02, 04, 05 e TC-SIS-01 a 05 | Opus | 0 (só `apps/api/test`) | P2–P5 | feito `cf692fc`; e2e verde em 01/12 |
| P7 | Correção: filtro não pode mascarar 503 de domínio em produção (achado da P6) | Sonnet | 30 | — | feito `96a518a` |

- Leva 1 roda em paralelo (arquivos disjuntos; só `pagamentos.module.ts` é comum e se resolve no cherry-pick).
- O e2e (P6) só roda depois que o PostgreSQL local aceitar as credenciais de `apps/api/.env` (ver README §3).
- Confirmação tardia (RN-PAG-08, D-54, D-55, Estorno automático) e eventos `ESTORNO_*` são do `M3-BE-02` (plano §8.3). O webhook já grava o evento, responde 200 e deixa os pontos de extensão `tratarAprovacaoComPedidoEncerrado` e `tratarEventoEstorno`.
- `M2-BE-06` (outbox relay, SSE e job de expiração) vem depois, numa branch nova a partir desta.
- 01/12/2026: banco local destravado (papéis criados por `infra/postgres/init/01-papeis.sql`); `migration:run` e e2e verdes na primeira execução (11 suítes / 45 testes em `feat/pagamentos-marco2`, 13 / 51 em `feat/eventos-sse-marco2`); build e boot de produção ok (`node dist/main.js` + `dev:simular-webhook` contra a API viva: 200); nenhum número completo de cartão em `pagamentos`.
