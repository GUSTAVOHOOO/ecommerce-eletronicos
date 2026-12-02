TAREFA X8 (gate do Marco 4) — Contrato das 98 operacoes sob Prism e cobertura da auditoria

Branch base: feat/backend-marco4 (tudo integrado, X7 inclusive). Use --base-branch dela.

Casos: TC-SEG-04; plano de implementacao 9.6 ("98 de 98 operacoes aprovadas sob prism proxy --errors"); RNF-MAN-01, RNF-MAN-02, RNF-COM-02, RNF-DES-06, RNF-SEG-24; RF-ADM-14 (decisao 2 do plano-m4.md, cobertura).

Ja existe: test/contrato-prism.e2e-spec.ts e o script `test:contrato` (API real atras do `prism proxy --errors`, falha em qualquer sl-violations), cobrindo o Marco 2, o Marco 3 e parte do Marco 1; a lista `foraDoPrism`.

Exigencias:
1. Estenda a suite ate cobrir as 98 operacoes do contrato: para cada operationId, pelo menos um sucesso e os erros de dominio principais (400/401/403/404/409/413/422 conforme a operacao), sem nenhuma sl-violations. Adicione um teste que enumera os operationIds do openapi.yaml e falha se algum nao estiver coberto nem em `foraDoPrism` (com motivo).
2. Problem Details: todo 4xx/5xx com Content-Type application/problem+json, type, title, status, detail e correlationId, sem stack nem SQL. Rode esse bloco com a API em NODE_ENV=production, se o apoio permitir subir assim; se nao, descreva no worker_done o que impede.
3. Paginacao: uma rota paginada com size=51 da 400 e com size=20 traz itens e total.
4. Cobertura da auditoria: para cada operacao de Administrador com POST/PUT/PATCH/DELETE (enumerada do contrato), a chamada de SUCESSO da suite envia um X-Correlation-Id unico; depois, confira por SQL que existe pelo menos uma linha em `auditoria` com aquele correlation_id e o autor certo. Falha listando as operacoes sem trilha. A chamada de sucesso tem de mudar estado de fato: operacao idempotente repetida sem mudanca (ex.: cancelar Pedido ja CANCELADO) responde 2xx sem gravar auditoria, por desenho da AU1.

Criterio de pronto: typecheck e lint verdes; no worker_done, a contagem coberta/98, a lista `foraDoPrism` com motivos e a lista das mutacoes admin com auditoria conferida.

Teto: sem teto de producao. Modelo: dificil.
