TAREFA TL1 (Marco 4, fechamento) — encerrar dos ambientes de teste sem pendurar o Jest

Branch base: feat/backend-marco4. Use --base-branch dela.

Por que: na verificação da X6, uma falha de limpeza no afterAll deixou a app aberta e o Jest pendurado por 50 min (o script de verificação nunca terminou). A X6 corrigiu o `AmbienteAdminOperacao`; o `AmbienteAdminCatalogo` já usa try/finally. Restam:
- `AmbientePedidos.encerrar` (test/apoio-pedidos.ts:96): faz queries de limpeza e só depois chama `super.encerrar()`. Se uma query falhar, a app e o banco ficam abertos.
- `AmbientePagamentos.encerrar` (test/apoio-pagamentos.ts:342): fecha instâncias e app, mas, se uma das queries de limpeza falhar, o `banco.destroy()` não roda.

Exigências (só em apps/api/test, nada de produção):
1. `AmbientePedidos.encerrar`: limpeza num try e `super.encerrar()` no finally.
2. `AmbientePagamentos.encerrar`: fechar instâncias e app, e a limpeza num try com `banco.destroy()` no finally. Se uma instância ou a app falhar ao fechar, as outras e o banco ainda fecham (junte os erros e relance o primeiro no fim).
3. Mesmo padrão em qualquer outro `encerrar` ou afterAll de test/ que faça limpeza antes de fechar a app e não tenha finally (confira todos os `apoio-*.ts` e os afterAll dos specs; os que só chamam `amb.encerrar()` já ficam cobertos).
4. O erro de limpeza continua aparecendo (o teste falha), mas o Jest termina.

NÃO rode test:e2e, migration:run nem db:seed.

Critério de pronto: typecheck, lint e test verdes; um commit só; worker_done com o hash e a lista dos encerrar/afterAll alterados.

Teto: 80 linhas alteradas. Modelo: simples.
