TAREFA PN1 (Marco 4, M4-BE-03) — Painel do Administrador

Branch base: feat/backend-marco4. Use --base-branch dela.

Operacao: adminObterPainel (esquema PainelAdminSaida).

Vinculos: UC-ADM-11 (fluxo e 2a), D-28, RN-LOG-06, RN-EST-06, TC-ADM-13. Leia a decisao P2 (definicoes do painel) registrada no plano-m4.md e siga-a.

Ja existe: src/common/tempo/dias-uteis.ts (inicioDoAtraso e o fuso America/Sao_Paulo), logistica/operacao-pedidos.service.ts (criterio de atrasado ja usado na fila).

Comportamento (decisao P2 do dono, aceita em 02/12):
- "dia" e "mes" no fuso America/Sao_Paulo, calculados a partir de um `agora` injetavel (para teste).
- receita = soma de `pedidos.total_centavos` com `pago_em` no periodo menos soma de `estornos.valor_centavos` com status CONCLUIDO e `concluido_em` no periodo. Pode ficar negativa? Se o contrato nao permitir (minimum), diga no worker_done em vez de truncar em silencio.
- ticketMedioMes = receitaMes / numero de Pedidos com pago_em no mes, em centavos inteiros (arredondamento: siga RN-PRC-11/12); zero quando nao houver Pedido pago.
- pedidosPorStatus: contagem dos 6 Status (inclusive zero).
- produtosAbaixoEstoqueMinimo: estoque <= estoque_minimo (formato do contrato; ativos e desativados? siga o contrato; se nao disser, so ativos e diga).
- totalPedidosAtrasados: mesmo criterio da fila (inicioDoAtraso). totalOcorrenciasAbertas: status ABERTA (com a decisao P1).
- Poucas consultas (sem N+1), somente leitura, sem auditoria.

Testes unitarios com fakes: zero Pedidos (sem divisao por zero), cenario do TC-ADM-13 (300 + 500 pagos no mes, Estorno de 200 concluido no mes de Pedido pago antes: receita 600), virada de dia/mes no fuso de Sao Paulo, atrasados com fim de semana.

NAO rode test:e2e, migration:run nem seed.

Criterio de pronto: typecheck, lint e test verdes.

Teto de LOC: 180 linhas de producao. Modelo: simples.
