TAREFA AU1 (Marco 4, base, M4-BE-01) — Trilha de auditoria e esqueleto da Administracao

Branch base: feat/backend-marco4. Use --base-branch dela.

Objetivo: deixar pronto o que TODAS as fatias do painel usam, antes de qualquer rota nova. Leia as decisoes 1 e 2 de docs/piloto-loop/orquestracao/backend/plano-m4.md: elas mandam nesta tarefa.

Vinculos: RF-ADM-14, RN-CON-01, RNF-SEG-22, D-39 (correlationId), docs/modelo-de-dados.md 3.9 (`auditoria`), casos-de-uso/04-administracao.md (introducao: autor, data, valor anterior e novo).

Ja existe (leia antes):
- src/app.module.ts e src/app-core.module.ts: o AdministracaoModule esta SO no AppCoreModule (nucleo sem banco dos e2e leves). Leia a licao do LogisticaModule na spec comum.
- src/common/context/correlation-id.context.ts (AsyncLocalStorage com correlationId) e src/common/middleware/correlation-id.middleware.ts.
- src/common/auth/acesso.guard.ts (poe `requisicao.sessao` depois de autenticar).
- src/modules/pedidos/cancelamento-pedido.service.ts e admin-cancelamento-pedido.controller.ts (adminCancelarPedido, Marco 3).

Exigencias:
1. Mova o AdministracaoModule do AppCoreModule para o AppModule. Crie os submodulos vazios em src/modules/administracao/<area>/<area>-admin.module.ts para: categorias, produtos, imagens, estoque, promocoes, cupons, frete, contas-internas, pedidos, ocorrencias, avaliacoes, painel; todos importados pelo AdministracaoModule. As fatias seguintes so preenchem o proprio submodulo.
2. Contexto: o store do correlationIdStorage ganha `usuarioId?: string`; o AcessoGuard o preenche apos autenticar. Nada muda para rotas publicas.
3. src/common/auditoria/registrar-auditoria.ts: `registrarAuditoria(m: EntityManager, e: { entidade; entidadeId; acao: 'CRIACAO'|'ALTERACAO'|'ATIVACAO'|'DESATIVACAO'|'EXCLUSAO'; antes?; depois? })`:
   - roda na transacao do chamador (INSERT em auditoria pelo `m`);
   - autor e correlation_id vem do contexto (sem contexto: autor nulo = Sistema);
   - remove em qualquer nivel do JSON as chaves sensiveis (senha*, *hash*, token*, cvv, numero_cartao, senhaTemporaria; teste cada uma);
   - respeita ck_auditoria_acao (CRIACAO sem antes, EXCLUSAO sem depois) e falha alto se o chamador violar;
   - exporte tambem um utilitario de diff para ALTERACAO (so colunas que mudaram);
   - conta as chamadas no contexto da requisicao (para o item 4).
4. AuditoriaObrigatoriaInterceptor global: em POST/PUT/PATCH/DELETE sob /v1/admin/ que responde 2xx sem nenhuma chamada a registrarAuditoria, registra log `error` (evento `auditoria_ausente`, com rota e correlationId). So log, nunca muda a resposta.
5. adminCancelarPedido passa a gravar auditoria (entidade `pedidos`, ALTERACAO, antes {status}, depois {status: 'CANCELADO', motivo}) na MESMA transacao do cancelamento. O cancelamento pelo Cliente nao grava auditoria.

Testes unitarios (fakes de EntityManager como os specs vizinhos): helper (higiene, CHECK, autor/correlationId do contexto, sem contexto), diff, interceptor (com e sem chamada, rota nao admin, GET) e o cancelamento admin chamando o helper. Ajuste app.setup/app-core specs se houver algum que liste modulos.

NAO rode test:e2e, migration:run nem seed (a tabela vem da BD1, verificada a parte pelo coordenador).

Criterio de pronto: typecheck, lint e test verdes; no worker_done confirme que o AppCoreModule nao importa mais nada com DataSource e liste os 12 submodulos.

Teto de LOC: 260 linhas de producao. Modelo: dificil.
