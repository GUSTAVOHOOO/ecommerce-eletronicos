TAREFA Y1 (conserto do gate do Marco 3) — Todo Pedido criado em teste tem itens

Branch base: feat/backend-marco3. Use --base-branch dela.

Problema (observado pelo coordenador no PostgreSQL, suite test/contrato-prism.e2e-spec.ts sob `prism proxy --errors`):
- operacaoListarPedidos e listarMeusPedidos respondem `totalItens: 0`, e o contrato exige `minimum: 1`;
- criarAvaliacaoProduto responde 403 onde o teste espera 201.
Causa: helpers de e2e criam Pedidos por INSERT direto SEM linhas em `itens_pedido` (ex.: `inserirPedidoNoStatus` em test/apoio-pagamentos.ts, `AmbientePagamentos.criarPedido` e outros). Em producao isso nao existe. Como todas as suites rodam no mesmo banco (inclusive no CI), Pedidos PAGO sem item de qualquer suite entram na fila global do Operador e quebram a suite de contrato. O banco local tem hoje ~135 Pedidos sem item em status operacionais.

Objetivo: so testes (apps/api/test/**); nao mude codigo de producao.
1. Localize TODO lugar em apps/api/test que insere em `pedidos` por SQL (`git grep -n "INSERT INTO pedidos" apps/api/test`) e garanta que cada Pedido criado tenha pelo menos um `itens_pedido` coerente com os totais e os CHECK do esquema: subtotal = soma dos itens, `peso_total_gramas`, snapshot de produto e preco. Leia a migracao 1764374403000 e o gatilho `tg_itens_pedido_imutavel`; INSERT e permitido.
   - Centralize num helper unico, por exemplo `inserirItensPedido` ou um `criarPedidoSql` que ja crie o item, em vez de repetir SQL.
   - Use um Produto real do teste para o item.
2. Na suite de contrato, o caso de Avaliacao precisa de um Pedido ENTREGUE do Cliente contendo o Produto avaliado. Garanta isso, de preferencia pelas rotas reais (pagar, separar, expedir, entregar), como a test/avaliacoes.e2e-spec.ts faz.
3. Torne a parte da fila do Operador na suite de contrato robusta a dados de outras suites: confira so as violacoes do Prism e o status, sem assumir quantos Pedidos ha na fila. O contrato tem que valer para qualquer Pedido real.
4. Confira que nenhum outro e2e depende de Pedido sem item (contagens de itens, totais) e ajuste o que quebrar.

Arquivos: apps/api/test/** (apoios e suites que inserem Pedidos). Nao rode e2e (e do coordenador). Rode typecheck e lint. Gate padrao dos e2e: se precisar escrever a linha, copie a identica de test/pedidos.e2e-spec.ts:11 (ajuste o hook so nesta worktree, sem commitar).

Criterio de pronto: typecheck e lint verdes; `git grep -n "INSERT INTO pedidos" apps/api/test` so aparece dentro do helper centralizado, ou com o item inserido logo em seguida. No worker_done, liste os pontos alterados.

Teto: sem teto de producao. Modelo: dificil.
