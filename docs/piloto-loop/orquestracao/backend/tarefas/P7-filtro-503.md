TAREFA P7 (M2-BE-05, correcao) — 503 de dominio nao pode virar 500 em producao

Bug: apps/api/src/common/filters/problem-details.filter.ts, em traduzirExcecao, transforma QUALQUER ProblemaException com status >= 500 em 500 ERRO_INTERNO quando NODE_ENV=production. Com isso, em producao:
- 503 GATEWAY_PAGAMENTO_INDISPONIVEL (criarPagamento, contrato desde e16e86c) sai como 500, e o cliente/BFF nao sabe que deve repetir com a mesma Idempotency-Key (TC-PAG-04, ADR-0007);
- 503 SERVICO_CEP_INDISPONIVEL (ViaCEP, D-24, RNF-CON-10) tambem sai como 500, e o front nao libera o preenchimento manual.
Os e2e nao pegam porque rodam com NODE_ENV=test.

Correcao esperada: manter o mascaramento para erro interno de verdade (500 e excecoes nao tratadas: sem stack, sem SQL, RNF-COM-02, RNF-SEG-24), mas deixar passar intactos os 503 deliberados de dominio. Use uma lista explicita e pequena dos codigos 5xx do contrato que podem sair como estao (hoje: SERVICO_CEP_INDISPONIVEL e GATEWAY_PAGAMENTO_INDISPONIVEL), tipada contra CodigoErro do contrato, em vez de liberar todo 503 — assim um 503 novo so passa quando alguem o declarar no contrato e na lista.

Testes: no spec existente do filtro (src/common/filters/problem-details.filter.spec.ts), com NODE_ENV=production: (a) ProblemaException 503 GATEWAY_PAGAMENTO_INDISPONIVEL sai 503 com codigo, title e detail originais; (b) idem SERVICO_CEP_INDISPONIVEL; (c) ProblemaException 500 continua mascarada como 500 ERRO_INTERNO; (d) ProblemaException 503 com outro codigo continua mascarada; (e) erro nao tratado continua 500 ERRO_INTERNO sem detalhes. Escreva os testes antes e veja-os falhar.

Arquivos: so problem-details.filter.ts e problem-details.filter.spec.ts.

Criterio de pronto: typecheck, lint e test verdes.

Teto de LOC: 30 linhas de producao. Modelo: simples.
