TAREFA T1 (Marco 3, base) — Transicao de Status do Pedido e devolucao de reservas compartilhadas

Branch base: feat/backend-marco3. Use --base-branch dela.

Objetivo: um unico caminho para mudar o Status de um Pedido (cancelamento, logistica, webhook e job usam o mesmo), e um unico caminho para devolver Estoque e Cupom.

Vinculos: RN-PED-08 (tabela de transicoes por papel), RN-PED-09, RN-CAN-01, RN-CAN-04, RN-CAN-05, RN-CAN-06, RN-EST-04, RN-PRC-14, RN-LOG-03, D-09, RNF-ADQ-04, RNF-CON-03, RNF-CON-04.

Ja existe (leia antes):
- src/modules/pagamentos/expiracao-prazo.job.ts: hoje faz, inline, Pedido -> CANCELADO, devolucao de Estoque (UPDATE produtos + movimentacao DEVOLUCAO em ordem crescente de produto_id, lendo o RETURNING via CTE), devolucao de Cupom (usos_cupom.devolvido_em e cupons.usos), historico_pedido e outbox PEDIDO_STATUS_ALTERADO.
- src/modules/pagamentos/webhook-pagamentos.service.ts (`aprovar`): AGUARDANDO_PAGAMENTO -> PAGO com historico e outbox.
- Migracao 1764374403000: colunas de pedidos (pago_em, cancelado_em, motivo de cancelamento se houver, enviado_em, entregue_em, transportadora, codigo_rastreio) e os CHECK ck_pedidos_* ; historico_pedido e ck_historico_transicao (formato de autor/papel e observacao).
- Licao do README §8: UPDATE ... RETURNING via m.query devolve [linhas, contagem]; use CTE (ha regra de ESLint).

Comportamento exigido:
1. `src/modules/pedidos/transicao-pedido.ts`:
   - Matriz pura `transicaoPermitida(de, para, papel)` com papel em CLIENTE | ADMINISTRADOR | OPERADOR_LOGISTICO | SISTEMA, exatamente as 7 linhas da RN-PED-08 com seus papeis (6 Status x 6 Status x 4 papeis = 144 combinacoes; so as previstas sao true).
   - `transicionarPedido(m, { pedidoId, para, ator: { papel, usuarioId | null }, observacao?, envio?: { transportadora, codigoRastreio } })`: SELECT ... FOR UPDATE do Pedido; se o Status atual ja for o destino, devolve `{ mudou: false, pedido }` (o chamador decide se e idempotente); se a transicao nao for permitida para o papel, lanca ProblemaException 409 `TRANSICAO_INVALIDA`; senao faz o UPDATE com os carimbos do destino (pago_em, cancelado_em, enviado_em + transportadora + codigo_rastreio, entregue_em), INSERT em historico_pedido (de, para, autor, observacao) e INSERT no outbox PEDIDO_STATUS_ALTERADO com o mesmo payload que o webhook e o job ja usam. Devolve `{ mudou: true, pedido, de }`.
   - Pre-condicoes que dependem de outras tabelas (Ocorrencia aberta, Estorno) NAO ficam aqui: ficam nas fatias C1/L2.
2. `src/modules/pedidos/devolucao-reservas.ts`: `devolverReservas(m, pedidoId)` com a devolucao de Estoque e de Cupom extraida do job de expiracao, sem mudar o comportamento (ordem crescente de produto_id, invariante estoque = SUM(movimentacoes), idempotente se o Cupom ja tiver devolvido_em).
3. Refatore `expiracao-prazo.job.ts` para usar `transicionarPedido` (papel SISTEMA) e `devolverReservas`, e `webhook-pagamentos.service.ts#aprovar` para usar `transicionarPedido` (SISTEMA). Os specs existentes desses dois arquivos devem continuar verdes; ajuste-os so onde a ordem/forma das queries mudar, sem enfraquecer asserts.

Teste (TDD): matriz completa (as 144 combinacoes, com as 7 true); transicionarPedido com fake de EntityManager cobrindo: permitido, recusado (409 sem nenhuma escrita), destino igual ao atual (sem escrita), carimbos por destino, historico e outbox; devolverReservas (ordem e Cupom ja devolvido).

Arquivos: os dois novos em src/modules/pedidos/ (+ specs), expiracao-prazo.job.ts, webhook-pagamentos.service.ts e seus specs. Nao toque em migracoes nem em notificacoes.

Criterio de pronto: typecheck, lint e test verdes; nenhuma query de mudanca de Status de Pedido fora de transicao-pedido.ts (confira com `git grep -n "UPDATE pedidos" apps/api/src`; a criacao do Pedido e excecao, pois e INSERT).

Teto de LOC: 260 linhas de producao (liquido, ja descontando o que sair dos dois arquivos refatorados). Modelo: dificil.
