TAREFA F1 (ajustes do Marco 3 apontados pela X2) — Rastreio na Notificacao de Enviado e 409 da separacao com quem assumiu

Branch base: feat/backend-marco3. Use --base-branch dela.

Objetivo: dois ajustes pequenos.

1. Notificacao de Pedido Enviado (TC-LOG-04 e UC-LOG-03 pedem o rastreio ao Cliente):
   - acoes-logisticas.service.ts deve passar, na expedicao, `evento: { transportadora, codigoRastreio }` a `transicionarPedido` (o helper ja junta `evento` ao payload de PEDIDO_STATUS_ALTERADO);
   - regras-notificacao.ts, no caso PEDIDO_STATUS_ALTERADO com statusNovo ENVIADO, inclui no texto ao Cliente a Transportadora (rotulo legivel: Correios, Jadlog, Loggi, Entrega propria) e o Codigo de Rastreio, respeitando o corte de 500 caracteres. Sem payload de envio (eventos antigos), o texto atual continua.
2. 409 da separacao perdida (TC-LOG-02: o perdedor deve saber quem assumiu):
   - quando `transicionarPedido` devolver `mudou: false` (ja EM_SEPARACAO), o 409 TRANSICAO_INVALIDA leva no `detail` o nome do Operador que iniciou a separacao, lido do historico_pedido (ultima entrada PAGO -> EM_SEPARACAO, JOIN usuarios), por exemplo "A separacao ja foi iniciada por <nome>.";
   - sem dado pessoal alem do nome. O codigo e o corpo continuam conforme o contrato (Problema).

3. Ajuste de teste pela R2 (decisao do dono: o `revisaoHash` nao inclui mais o Estoque). Em test/carrinho.e2e-spec.ts, perto da linha 451-456, o teste "revisa em uma fotografia consistente..." baixa o Estoque para 1 e espera hash diferente.
   - Pela regra nova, com Estoque ainda suficiente o hash deve ser IGUAL e o total igual.
   - Ajuste a assert e o comentario. Se o teste quiser cobrir Estoque insuficiente, isso aparece em `itensSemEstoque`/aviso, conforme a revisao devolve.

Vinculos: UC-LOG-01 (6a), UC-LOG-03; RN-LOG-01, RN-NOT-01; D-18. Contrato (so leitura): Problema e NotificacaoSaida.

Arquivos: src/modules/logistica/acoes-logisticas.service.ts, src/modules/notificacoes/regras-notificacao.ts e os specs deles. Ajuste test/logistica.e2e-spec.ts para conferir as duas coisas (Notificacao com rastreio apos o relay e o detail do 409), sem rodar o e2e.

Criterio de pronto: unitarios cobrindo os dois ajustes (com e sem payload de envio; detail com o nome); typecheck, lint e test verdes.

Teto de LOC: 60 linhas de producao. Modelo: simples.
