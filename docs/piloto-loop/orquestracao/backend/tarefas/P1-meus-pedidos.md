TAREFA P1 (M3-BE-01, leitura) — Meus Pedidos (GET /v1/pedidos)

Branch base: feat/backend-marco3. Use --base-branch dela.

Objetivo: listar de forma paginada os Pedidos do Cliente autenticado, do mais recente para o mais antigo, com filtro opcional por Status.

Vinculos: UC-COM-05 (com extensoes); RN-CON-08, RN-PED-08, D-30; RNF-SEG-01. Contrato (so leitura): operationId `listarMeusPedidos` (query `status` opcional do enum StatusPedido, `page`/`size` dos parametros PageQuery/SizeQuery; resposta PedidosPaginadosSaida; x-papeis so `cliente`). Casos: parte de TC-PED-09 (o Playwright e do front).

Ja existe (leia antes):
- src/modules/pedidos/consulta-pedidos.controller.ts e consulta-pedidos.service.ts (+ spec): detalhe e comprovante do Pedido, isolamento por cliente_id, 404 para Pedido alheio e o mapeamento de colunas -> saida. Reuse o mapeamento comum em vez de duplicar, extraindo funcao se preciso.
- src/modules/notificacoes/notificacoes.controller.ts: padrao recente de validacao de page/size com zod (`validarEntrada`) e de paginacao com total.
- src/common/auth/acesso.ts (@Papeis, @SessaoAtual).

Comportamento exigido:
1. So Pedidos de `cliente_id = sessao`; ordem `criado_em DESC, id DESC`; paginacao e limites de `size` exatamente como no contrato (size fora do limite -> 400 VALIDACAO_ENTRADA; campo de query desconhecido -> 400).
2. `status` invalido -> 400 VALIDACAO_ENTRADA; sem `status`, todos.
3. Cada item no formato do esquema de item de PedidosPaginadosSaida (confira os campos no contrato: numero, status, totais em centavos, datas, contagem de itens etc.). Uma unica consulta para a pagina e uma para o total; nada de N+1 por Pedido.
4. Rota registrada antes de `/pedidos/:pedidoId` se houver conflito de ordem no Nest (confira).

Arquivos: consulta-pedidos.controller.ts, consulta-pedidos.service.ts (+ spec). Nao toque em criacao/revisao de Pedido nem em transicao-pedido.ts.

Criterio de pronto: unitarios cobrindo isolamento, ordem, filtro, paginacao (total e limites) e mapeamento; typecheck, lint e test verdes.

Teto de LOC: 140 linhas de producao. Modelo: simples.
