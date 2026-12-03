
REGRAS DAS FATIAS DO PAINEL (Marco 4):
- Leia docs/piloto-loop/orquestracao/backend/plano-m4.md, secao "Decisoes de desenho": elas valem para voce.
- Codigo novo so no SEU submodulo src/modules/administracao/<area>/ (criado vazio pela AU1). Nao edite administracao.module.ts, app.module.ts nem app-core.module.ts, salvo se a tarefa pedir.
- Toda mutacao (POST/PUT/PATCH/DELETE) grava auditoria com registrarAuditoria (src/common/auditoria/) NA MESMA transacao, com a `acao` da decisao 2 do plano. Leituras nao gravam.
- Entrada validada pelo contrato (additionalProperties: false: campo extra da 400, RNF-SEG-03). Erros em Problem Details com os codigos do contrato.
- Tire da lista PENDENTES_MARCO_4 de test/rbac-rotas-internas.e2e-spec.ts as operacoes que voce implementou (e so elas).
- Paginacao, filtros e formato de saida: copie os da rota publica ou do Marco 3 mais parecida, nao invente.
