TAREFA N1 (M3-BE-05) — Notificacoes REST

Branch base: feat/backend-marco3. Use --base-branch dela.

Objetivo: as tres operacoes REST da Central de Notificacoes, isoladas pelo usuario da sessao.

Vinculos: UC-COM-08 (com extensoes); RN-NOT-01..04; D-27, D-30, D-59; RNF-SEG-01. Contrato (so leitura): operationIds `listarNotificacoes` (GET /v1/notificacoes, paginado, com contador de nao lidas), `marcarNotificacaoLida` (PATCH /v1/notificacoes/{notificacaoId}/leitura, idempotente) e `marcarTodasNotificacoesLidas` (POST /v1/notificacoes/leitura-todas). Casos (e2e ficam para a X2): TC-NOT-02 (marcar individual, inclusive quando o recurso referenciado ficou inacessivel, e marcar todas zerando o contador).

Ja existe (leia antes):
- src/modules/notificacoes/: relay do outbox que grava `notificacoes`, SSE (fluxo-notificacoes.*) e regras-notificacao.ts. O modulo esta registrado so no AppModule (usa DataSource).
- Migracao 1764374404000: colunas, CHECK e indices de `notificacoes` (lida_em, usuario_id, pedido_id, produto_id, ocorrencia_id).
- Padrao de paginacao e de mapeamento de saida: src/modules/pedidos/consulta-pedidos.* e src/modules/catalogo/ (page/size, limite de size do contrato e total).
- Autenticacao/papeis: src/common/auth/ (x-papeis cliente, administrador, operador_logistico: os tres).

Comportamento exigido:
1. Listar: so as Notificacoes de `usuario_id = sessao`, da mais recente para a mais antiga (desempate estavel), paginado conforme o contrato, com o contador de nao lidas do usuario.
2. Marcar uma: `UPDATE ... SET lida_em = COALESCE(lida_em, now()) WHERE id = $1 AND usuario_id = $2`, lendo o resultado via CTE (licao do README §8). Notificacao de outro usuario ou inexistente: 404 RECURSO_NAO_ENCONTRADO (nunca 403, para nao revelar existencia). Ja lida: sucesso idempotente sem mudar lida_em. Nao consulte o Pedido/Produto referenciado (recurso inacessivel nao impede marcar).
3. Marcar todas: so as nao lidas do usuario; resposta conforme o contrato.
4. Corpo/resposta exatamente conforme o contrato (nomes, nulos, formato de data).

Arquivos: src/modules/notificacoes/notificacoes.controller.ts e notificacoes.service.ts (+ specs) e o registro no notificacoes.module.ts. Nao toque no relay, no SSE nem nas regras.

Criterio de pronto: unitarios cobrindo isolamento por usuario, ordenacao, 404 para Notificacao alheia, idempotencia e marcar todas; typecheck, lint e test verdes.

Teto de LOC: 180 linhas de producao. Modelo: simples.
