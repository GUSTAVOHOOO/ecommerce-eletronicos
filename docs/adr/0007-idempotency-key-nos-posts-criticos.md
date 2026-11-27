# Idempotency-Key obrigatória nos POST que movem estoque ou dinheiro, guardada no PostgreSQL

Um clique duplo, um timeout ou a nova tentativa do BFF podem repetir um `POST` e criar dois Pedidos, duas Reservas de Estoque ou dois Pagamentos. Por isso dois endpoints exigem o cabeçalho `Idempotency-Key` (UUID v4 gerado pelo cliente) e respondem `400` sem ele: criar Pedido e criar Pagamento de um Pedido. O Estorno não tem endpoint próprio, porque nasce de um cancelamento ou de um Pagamento aprovado depois dele. Por isso, a API usa o id do Estorno como chave de idempotência na chamada ao gateway, e o cancelamento trava o Pedido com `FOR UPDATE` e confere o Status antes de agir. Seguimos o rascunho da IETF (`draft-ietf-httpapi-idempotency-key-header`) e a prática de Stripe, Adyen e Mercado Pago.

A chave fica numa tabela `idempotency_keys` do próprio PostgreSQL, única por `(usuario_id, chave)`, com o hash SHA-256 do corpo e a resposta gravada. Assim a chave entra na mesma transação que cria o Pedido, o que um Redis à parte não daria, e o projeto não ganha mais um serviço para rodar. As regras:

- **Repetição com o mesmo corpo**, depois da primeira terminar: devolve o mesmo status e o mesmo corpo gravados.
- **Mesma chave com outro corpo:** `422` em Problem Details.
- **Segunda requisição enquanto a primeira ainda roda:** `409`. O cliente pode tentar de novo com a mesma chave. Para responder na hora, sem esperar o `UNIQUE`, a API tenta antes um `pg_try_advisory_xact_lock` sobre `(usuario_id, chave)` e responde `409` se não conseguir.
- **Prazo:** a chave é apagada depois de 24 horas.

Na ADR-0002, quem gera a chave é o Next. Ele cria a chave quando a tela de revisão do checkout abre e a reaproveita nas novas tentativas. O navegador nunca a cria. Fontes em `docs/pesquisa/02-backend-api.md`.
