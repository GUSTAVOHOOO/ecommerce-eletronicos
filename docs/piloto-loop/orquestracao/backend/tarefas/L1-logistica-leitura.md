TAREFA L1 (M3-BE-06, leitura) — Fila e detalhe do Operador Logistico, e dias uteis

Branch base: feat/backend-marco3 (ja tem a tabela ocorrencias da S1). Use --base-branch dela.

Objetivo: as duas leituras da area logistica e a funcao pura de dias uteis que a Administracao (M4) vai reusar.

Vinculos: UC-LOG-01, UC-LOG-04 (com extensoes); RN-LOG-03, RN-LOG-06, RN-PED-08; D-17, D-18, D-28, D-30; RNF-SEG-02. Contrato (so leitura): `operacaoListarPedidos` (GET /v1/operacao/pedidos: filtros status PAGO|EM_SEPARACAO|ENVIADO, atrasado, ocorrenciaAberta, page/size; leia o esquema de saida) e `operacaoDetalharPedido` (GET /v1/operacao/pedidos/{pedidoId}, PedidoOperacaoDetalheSaida). Papel so operador_logistico. Plano §8.7 (risco do fuso).

Ja existe (leia antes):
- src/modules/logistica/logistica.module.ts (vazio) e a tabela `ocorrencias` (migracao 1764374405000, indice ix_ocorrencias_abertas).
- src/modules/pedidos/consulta-pedidos.service.ts: mapeamento de itens, Endereco de Entrega copiado e Historico; reuse em vez de duplicar.
- src/modules/pedidos/ocorrencias-saida.ts (vem da C1): leitura e mapeamento de OcorrenciaSaida; reuse no detalhe.

Comportamento exigido:
1. `src/common/tempo/dias-uteis.ts`, funcao pura sem dependencia nova:
   - `inicioDoAtraso(agora: Date, dias = 2): Date` devolve o instante limite: Pedido pago antes dele esta atrasado, porque passou mais de 2 dias uteis.
   - Dias uteis sao segunda a sexta, contados no fuso America/Sao_Paulo (Intl.DateTimeFormat; o Brasil nao tem horario de verao hoje, mas nao dependa disso). Feriados ficam de fora (RN-LOG-06).
   - Testes nas bordas: sexta a noite, fim de semana, virada de dia em UTC vs Sao Paulo.
2. Fila:
   - Ordem: PAGO por `pago_em` ASC (o pago ha mais tempo primeiro); EM_SEPARACAO e ENVIADO na ordem que o contrato indicar, ou `pago_em` ASC.
   - Por item: `atrasado` (PAGO ou EM_SEPARACAO com `pago_em < inicioDoAtraso(now)`) e `ocorrenciaAberta` (EXISTS na ocorrencia ABERTA).
   - Filtros aplicados no SQL, com o instante calculado no app e passado como parametro. Paginacao com total. Sem N+1.
   - Sem `status`: os tres status operacionais. Nunca liste AGUARDANDO_PAGAMENTO, ENTREGUE nem CANCELADO, salvo se o contrato pedir.
3. Detalhe:
   - Itens e quantidades, Endereco de Entrega, Historico, Ocorrencias (todas, mais recente primeiro), transportadora e codigo de rastreio.
   - Pedido fora dos status operacionais ou inexistente: siga o contrato (404).

Arquivos: src/common/tempo/dias-uteis.ts (+ spec), novos src/modules/logistica/operacao-pedidos.controller.ts e operacao-pedidos.service.ts (+ specs), logistica.module.ts (registre no AppModule se ainda nao estiver, nunca no AppCoreModule). Nao implemente as acoes (separacao, ocorrencia, expedicao, entrega): sao da L2.

Criterio de pronto: unitarios cobrindo dias uteis nas bordas, ordenacao, filtros, flags atrasado/ocorrenciaAberta e o detalhe; typecheck, lint e test verdes.

Teto de LOC: 240 linhas de producao. Modelo: simples.
