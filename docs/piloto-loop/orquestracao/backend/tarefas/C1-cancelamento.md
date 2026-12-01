TAREFA C1 (M3-BE-01) — Cancelamento de Pedido pelo Cliente e pelo Administrador

Branch base: feat/backend-marco3 (ja tem T1 transicionarPedido/devolverReservas e E1 EstornosService/EnvioEstornosJob). Use --base-branch dela.

Objetivo: cancelar Pedido com devolucao de Estoque e Cupom e solicitacao de Estorno na mesma transacao, pelo Cliente (idempotente) e pelo Administrador (motivo obrigatorio).

Vinculos: UC-COM-06, UC-ADM-08 (so o cancelamento), com extensoes; RN-CAN-01..06, RN-EST-04, RN-PRC-14, RN-PED-08, RN-PED-09; D-06, D-09; RNF-ADQ-04, RNF-CON-04, RNF-SEG-01, RNF-SEG-02. Contrato (so leitura): `cancelarMeuPedido` (POST /v1/pedidos/{pedidoId}/cancelamento, resposta PedidoDetalheSaida, papel cliente) e `adminCancelarPedido` (POST /v1/admin/pedidos/{pedidoId}/cancelamento, corpo AdminCancelarPedidoEntrada, resposta PedidoAdminDetalheSaida, papel administrador). Leia os codigos de erro e os corpos declarados nas duas operacoes. Casos (e2e ficam para a X1): TC-CAN-02, TC-CAN-03, TC-CAN-04, TC-CAN-05.

Ja existe (leia antes):
- src/modules/pedidos/transicao-pedido.ts: `transicionarPedido` (FOR UPDATE, matriz por papel, 409 TRANSICAO_INVALIDA, `mudou: false` quando ja esta no destino, historico e outbox) e devolucao-reservas.ts (`devolverReservas`).
- src/modules/pagamentos/estornos.service.ts (`solicitar`, idempotente) e envio-estornos.job.ts (`enviar` depois do commit).
- src/modules/pedidos/consulta-pedidos.service.ts: montagem de PedidoDetalheSaida e o 404 para Pedido alheio. Reuse; nao duplique o mapeamento.
- src/common/auth/acesso.ts (@Papeis): o Operador Logistico recebe 403 pelo guard (RN-CAN-04, TC-CAN-05).

Comportamento exigido (um servico de cancelamento comum aos dois controllers):
1. Transacao READ COMMITTED.
   - Cliente: Pedido de outro cliente ou inexistente da 404, conferido com o Pedido travado.
   - Em seguida `transicionarPedido(para CANCELADO, ator CLIENTE|ADMINISTRADOR, observacao = motivo do Admin ou null)`.
   - Origem ENVIADO ou ENTREGUE: 409 TRANSICAO_INVALIDA, ja vem do helper (RN-CAN-05).
2. So se `mudou`, na mesma transacao:
   - `devolverReservas`;
   - Pagamentos PENDENTE do Pedido -> CANCELADO;
   - para cada Pagamento APROVADO, `EstornosService.solicitar` com `solicitadoPorId` = usuario da sessao e motivo "Cancelamento pelo Cliente" ou o motivo do Admin.
3. Ja CANCELADO (`mudou: false`): resposta 200 com o estado atual e nenhuma escrita (TC-CAN-03): sem nova Movimentacao, Cupom, historico ou Estorno.
4. Depois do commit, `EnvioEstornosJob.enviar` para os Estornos criados.
5. Admin:
   - `motivo` obrigatorio e nao vazio depois do trim, senao 400 VALIDACAO_ENTRADA (RN-CAN-02);
   - qualquer Pedido antes de Enviado;
   - o motivo vai para o historico (observacao) e para `motivo_cancelamento`.
   - Ocorrencia aberta nao impede e nao e resolvida aqui (fica para o M4).
6. Respostas:
   - Cliente: PedidoDetalheSaida do Pedido atualizado.
   - Admin: PedidoAdminDetalheSaida. Monte o minimo que o contrato exige reaproveitando o detalhe do Cliente. Se o esquema pedir dados que nao existem no back (ex.: Ocorrencias), PARE e pergunte com `ask`.

Arquivos: novos src/modules/pedidos/cancelamento-pedido.service.ts, cancelamento-pedido.controller.ts e admin-cancelamento-pedido.controller.ts (+ specs), pedidos.module.ts (importe o que precisar do PagamentosModule; o E1 exporta EstornosService e EnvioEstornosJob). Nao toque em webhook-pagamentos.* (a E2 roda em paralelo) nem em transicao-pedido.ts.

Criterio de pronto:
- Unitarios cobrindo:
  - Cliente nas origens AGUARDANDO_PAGAMENTO, PAGO e EM_SEPARACAO; 409 em ENVIADO e ENTREGUE;
  - idempotencia sem escrita; 404 alheio;
  - Admin sem motivo (400) e com motivo no historico;
  - Estorno so com Pagamento APROVADO; Pagamentos PENDENTE cancelados;
  - envio so depois do commit.
- typecheck, lint e test verdes.

Teto de LOC: 240 linhas de producao. Modelo: dificil.
