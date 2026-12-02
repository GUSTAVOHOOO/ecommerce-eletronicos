TAREFA L2 (M3-BE-06, acoes) — Separacao, Ocorrencia, expedicao e entrega

Branch base: feat/backend-marco3 (ja tem T1 transicionarPedido, L1 OperacaoPedidosService com o detalhe, C1 ocorrencias-saida.ts e a tabela ocorrencias). Use --base-branch dela.

Objetivo: as quatro acoes do Operador Logistico, todas pelo caminho unico de transicao e com a trava do Pedido antes de qualquer conferencia.

Vinculos: UC-LOG-01..04 (com extensoes); RN-LOG-01..05, RN-PED-08, RN-PED-09, RN-CAN-04, RN-CAN-05, RN-NOT-01, RN-NOT-03; D-17, D-18, D-62; ADR-0008; RNF-ADQ-04, RNF-SEG-02. Contrato (so leitura): `operacaoIniciarSeparacao`, `operacaoRegistrarOcorrencia` (RegistrarOcorrenciaEntrada -> 201 OcorrenciaSaida), `operacaoExpedirPedido` (ExpedirPedidoEntrada) e `operacaoConfirmarEntrega`, todas com PedidoOperacaoDetalheSaida (exceto a Ocorrencia) e os 409 descritos em cada uma. Plano §8.7 (corrida cancelamento x expedicao). Casos (e2e ficam para a X2): TC-LOG-02, TC-LOG-03, TC-LOG-04, TC-LOG-05.

Ja existe (leia antes):
- src/modules/pedidos/transicao-pedido.ts: `transicionarPedido` (FOR UPDATE, matriz por papel, 409 TRANSICAO_INVALIDA, `mudou: false` quando ja esta no destino; `envio: { transportadora, codigoRastreio }` para ENVIADO).
- src/modules/logistica/operacao-pedidos.service.ts (L1): detalhe operacional; reuse para montar a resposta.
- src/modules/pedidos/ocorrencias-saida.ts: leitura e mapeamento de OcorrenciaSaida.
- src/modules/notificacoes/regras-notificacao.ts: hoje nao trata OCORRENCIA_ABERTA; a tabela notificacoes exige ocorrencia_id e pedido_id para esse tipo (ck_notificacoes_tipo; a S1 trocou o CHECK temporario pela FK). Confira ck_outbox_tipo e o formato de agregado.
- Migracao 1764374405000: ocorrencias (tipos, ck_ocorrencias_resolucao, ix_ocorrencias_abertas NAO unico: o "no maximo 1 aberta" e da aplicacao).

Comportamento exigido. Cada acao roda numa transacao READ COMMITTED que comeca travando o Pedido (`SELECT ... FOR UPDATE`; inexistente da 404) e so depois confere Ocorrencia aberta e Status:
1. Separacao:
   - Ocorrencia ABERTA: 409 PEDIDO_COM_OCORRENCIA_ABERTA.
   - `transicionarPedido(EM_SEPARACAO, OPERADOR_LOGISTICO, usuarioId)`.
   - `mudou: false` (outro Operador ja iniciou) tambem e 409 TRANSICAO_INVALIDA, porque o contrato diz "ja Em Separacao".
2. Ocorrencia:
   - So em PAGO ou EM_SEPARACAO, senao 409 TRANSICAO_INVALIDA.
   - Ja ha ABERTA: 409 OCORRENCIA_JA_ABERTA.
   - INSERT com `aberta_por_id` e outbox OCORRENCIA_ABERTA, com o payload de que a regra precisa (pedidoId, numeroPedido, ocorrenciaId, tipo).
   - O Status nao muda.
   - Acrescente em regras-notificacao.ts o caso OCORRENCIA_ABERTA para o alvo ADMINISTRADOR, com ocorrenciaId e pedidoId (RN-NOT-03), e o teste da regra. Confira no relay se o alvo ADMINISTRADOR ja e resolvido para todos os administradores ativos; se nao for, implemente.
3. Expedicao:
   - Ocorrencia ABERTA: 409 PEDIDO_COM_OCORRENCIA_ABERTA.
   - Transportadora so da lista fixa (CORREIOS, JADLOG, LOGGI, ENTREGA_PROPRIA; confira o enum do contrato) e Codigo de Rastreio conforme o contrato (trim, tamanho, padrao): entrada invalida da 400.
   - `transicionarPedido(ENVIADO, ..., envio)`; `mudou: false` (ja Enviado) da 409 TRANSICAO_INVALIDA, o que mantem o rastreio imutavel (D-62).
   - Um cancelamento concorrente que ganhou a trava faz a expedicao dar 409, e vice-versa.
4. Entrega:
   - `transicionarPedido(ENTREGUE, ...)`.
   - `mudou: false` (ja Entregue) responde 200 com o estado atual, sem escrita (UC-LOG-04 6a).
   - Outras origens: 409 TRANSICAO_INVALIDA.
5. Respostas conforme o contrato; detalhe remontado na mesma transacao depois da mudanca.

Arquivos: src/modules/logistica/ (novo acoes-logisticas.service.ts e as rotas no operacao-pedidos.controller.ts ou num controller novo, + specs) e src/modules/notificacoes/regras-notificacao.ts (+ spec), mais o relay so se o alvo ADMINISTRADOR nao estiver implementado. Nao toque em transicao-pedido.ts.

Criterio de pronto:
- Unitarios cobrindo, para cada acao: caminho feliz, 404, 409 por Ocorrencia aberta onde se aplica, 409 por Status e o comportamento de `mudou: false`.
- Validacao de transportadora e rastreio.
- Ocorrencia duplicada.
- Regra de notificacao.
- typecheck, lint e test verdes.

Teto de LOC: 260 linhas de producao. Modelo: dificil.
