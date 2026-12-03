TAREFA AV1 (Marco 4, M4-BE-03) — Moderacao de Avaliacoes

Branch base: feat/backend-marco4. Use --base-branch dela.

Operacoes: adminListarAvaliacoes, adminOcultarAvaliacao, adminExibirAvaliacao.

Vinculos: UC-ADM-10 (fluxo, 2a, *a), RN-AVA-04, RN-AVA-05, TC-AVA-03; modelo de dados 3.2 (`avaliacoes`: oculta, motivo, ocultada_por_id). Leia a decisao 6 do plano-m4.md.

Ja existe: src/modules/avaliacoes/avaliacoes.service.ts com `travarProduto` e `recalcular` PRIVADOS (nota_media e total_avaliacoes so sobre as visiveis); avaliacoes-publicas.service.ts (pagina publica) e listarMinhas (o autor ve a propria, com oculta e motivo).

Comportamento:
1. Exporte o recalculo como funcao `recalcularNotaProduto(m, produtoId)` (e a trava, se fizer sentido) sem mudar o comportamento do Cliente; o AvaliacoesService passa a usar a exportada.
2. Ocultar: motivo obrigatorio (vazio: 400); trava o Produto, marca oculta com motivo e autor, recalcula na mesma transacao. Ja oculta: siga o contrato (idempotente ou 409); se o contrato nao disser, idempotente sem nova auditoria e diga no worker_done.
3. Exibir: publica de novo, limpa o que o modelo manda limpar, recalcula.
4. Lista com filtros de nota, Produto e periodo, mostrando as ocultas com o motivo.
5. Nunca apaga nem altera nota/comentario.
6. Auditoria: ALTERACAO em `avaliacoes` (oculta/motivo antes e depois).

Testes unitarios: motivo vazio, ocultar recalcula, exibir recalcula, a funcao exportada usada pelo Cliente e pelo admin, auditoria.

NAO rode test:e2e, migration:run nem seed.

Criterio de pronto: typecheck, lint e test verdes.

Teto de LOC: 180 linhas de producao. Modelo: simples.
