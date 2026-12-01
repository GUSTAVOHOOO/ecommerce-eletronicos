# M2-BE-06 — Outbox relay, SSE e job de expiração (fatias)

Branch da entrega: `feat/eventos-sse-marco2`, a partir de `feat/pagamentos-marco2`. Criada em 30/11/2026 por decisão do dono **antes** do e2e do M2-BE-05 rodar (o banco local ainda recusava as credenciais); correções que o e2e revelar entram em `feat/pagamentos-marco2` e esta branch é rebaseada. Quase tudo aqui é semântica de banco (`SKIP LOCKED`, duas instâncias, `Last-Event-ID`): unitário com fake prova pouco, e as fatias dependem das linhas de outbox que P2/P4 gravam.

Linha do plano: `docs/plano-de-implementacao.md` §7.3 (`M2-BE-06`). Casos: `TC-SIS-07`, `TC-SIS-08` e a parte de API do `TC-PED-10`.

## Decisão de projeto já tomada

- **Tipos de outbox:** nenhuma migração nova. O job de expiração cancela o Pedido e grava `PEDIDO_STATUS_ALTERADO` (`AGUARDANDO_PAGAMENTO` → `CANCELADO`), tipo que `ck_outbox_tipo` e `TipoEventoOutbox` do contrato já aceitam. O `PAGAMENTO_EXPIRADO` do webhook dentro do prazo continua como `PAGAMENTO_RECUSADO` (decisão da P4). Se o dono quiser um tipo próprio de expiração, isso é mudança de contrato (§3.2) e de migração, numa fatia separada.

## Fatias

| # | Fatia | Modelo | Teto LOC | Depende de |
|---|---|---|---|---|
| Q1 | Relay do outbox: job a cada 1 s, lotes de até 50 com `FOR UPDATE SKIP LOCKED`, `publicado_em`/`tentativas`/`ultimo_erro`, geração das Notificações (`RN-NOT-01`..`03`, `D-59`) e publicação num barramento em memória para o SSE; retenção de 24 h (`D-45`, `D-60`) | Opus | 250 | feito `17a72cb` |
| Q3 | Job de expiração do Prazo de Pagamento a cada 1 min com `SKIP LOCKED`: Pedido `CANCELADO`, Pagamento pendente `EXPIRADO`, devolução de Estoque (`DEVOLUCAO`) e Cupom (`devolvido_em`), Histórico `SISTEMA` e outbox na mesma transação (`ADR-0009`, `D-56`, `RN-PAG-03`, `RN-EST-04`, `RN-PRC-14`) | Opus | 200 | feito `aaf7ccc` |
| Q2 | `GET /v1/notificacoes/stream` (`assinarFluxoNotificacoes`): reprodução por `Last-Event-ID` a partir do outbox, limite de 5 conexões por Usuário (`429 LIMITE_CONEXOES_SSE`, `D-52`), heartbeat e cabeçalhos do `ADR-0006` | Opus | 200 | feito `45c3279` |
| Q4 | E2E: `TC-SIS-07` (2 instâncias, 100 Pedidos vencidos em ≤ 1 min) e `TC-SIS-08` (relay, queda e `Last-Event-ID`) | Opus | 0 (só `apps/api/test`) | feito `4d58069`; e2e verde em 01/12 |

- Q1 e Q3 rodam em paralelo (arquivos disjuntos; os jobs moram em módulos diferentes).
- Jobs seguem o `LimpezaCarrinhosJob` (setInterval + trava de reentrada) e a flag `JOBS_HABILITADOS` (`5520494`); os e2e desligam e chamam `processarLote()`.
- Q1 e Q3 disparadas em 30/11/2026.
- Instável por carga (30/11): `src/app.setup.spec.ts` estourou o timeout de 5 s com a suíte levando 136 s enquanto um worker testava em paralelo; passou na repetição (14 s). Se repetir, dar timeout maior ou mover para e2e.
- R1 (correção): `UPDATE/DELETE ... RETURNING` via `m.query` devolve `[linhas, contagem]` no TypeORM 1.1.3; quebrava a devolução de estoque/cupom da Q3 e a guarda da P2. Corrigido no padrão CTE + regra de ESLint (Camada 0).
- Limitação conhecida (Q2): a `sequencia` do outbox não segue a ordem de COMMIT; um evento de sequência menor commitado depois do `Last-Event-ID` do cliente não é reenviado. Aceito no Marco 2 (o relay publica em lotes de 1 s); revisar se o TC-SIS-08 mostrar perda.
- Q4: o subitem (b) do TC-SIS-08 deixa 1 evento inerte no outbox por execução (tentativas = 10). O relay e o job agem no banco inteiro: rodar os e2e num banco descartável quando houver CI.
- 01/12/2026: banco local destravado (papéis criados por `infra/postgres/init/01-papeis.sql`); `migration:run` e 13 suítes / 51 e2e verdes na primeira execução; nenhum número completo de cartão em `pagamentos`.
