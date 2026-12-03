TAREFA PE1 (Marco 4, M4-BE-03) — Consulta administrativa de Pedidos

Branch base: feat/backend-marco4. Use --base-branch dela.

Operacoes: adminListarPedidos, adminDetalharPedido (o adminCancelarPedido ja existe desde o Marco 3).

Vinculos: UC-ADM-08 (passos 1-3), RN-LOG-06, RN-PED-09, D-57, TC-ADM-11.

Ja existe (reuse, nao reimplemente): src/common/tempo/dias-uteis.ts (inicioDoAtraso), src/modules/pedidos/ocorrencias-saida.ts (listarOcorrenciasDoPedido), consulta-pedidos.service.ts (detalhe do Cliente), src/modules/pagamentos/pagamento-saida.ts, src/modules/logistica/operacao-pedidos.service.ts (fila com `atrasado` e `temOcorrenciaAberta`) e a saida admin montada no cancelamento (cancelamento-pedido.service.ts:58).

Comportamento:
- Filtros do contrato: Status, periodo, Cliente (nome, e-mail ou CPF), numero e `atrasado=true` (Pago ha mais de 2 dias uteis sem envio, pelo inicioDoAtraso). Lista com numero, data, Cliente, total, Status e indicacao de Ocorrencia aberta. Sem N+1.
- Detalhe: itens, valores, Cliente, Endereco gravado, TODAS as tentativas de Pagamento (inclusive recusadas), Historico, Ocorrencias e Estornos com status (inclusive FALHOU, D-57).
- Somente leitura: nao grava auditoria.
- Cliente anonimizado (LGPD) aparece sem dados pessoais (nome "Cliente"); nao quebre com e-mail/CPF nulos.

Testes unitarios: montagem dos filtros (sem concatenar entrada no SQL), atrasado com fim de semana, detalhe com Pagamento recusado e Estorno FALHOU, Cliente anonimizado.

NAO rode test:e2e, migration:run nem seed.

Criterio de pronto: typecheck, lint e test verdes.

Teto de LOC: 240 linhas de producao. Modelo: simples.
