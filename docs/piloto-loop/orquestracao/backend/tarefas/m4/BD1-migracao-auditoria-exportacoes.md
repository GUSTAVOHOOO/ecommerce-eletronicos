TAREFA BD1 (Marco 4, base, M4-BE-01) — Migracao AuditoriaEExportacoes

Branch base: feat/backend-marco4. Use --base-branch dela.

Objetivo: criar as duas tabelas que faltam ao MVP e os privilegios que a LGPD vai usar.

Vinculos: RF-ADM-14, RNF-SEG-22, RN-LEG-07, D-66, ADR-0011 (migracoes manuais). docs/modelo-de-dados.md: secao 1 "Linhas que nunca mudam" (funcao impedir_alteracao), secao 2.9 e 3.9 (`auditoria` e `exportacoes_dados`, com todos os CHECK, UNIQUE e indices) e secao 4.4 (anonimizacao: lista de DELETE).

Ja existe (leia antes):
- apps/api/src/database/migrations/1764374405000-PosVendaELogistica.ts e 1764374406000-RevisoesPedido.ts: padrao de escrita (SQL cru em queryRunner.query, nomes de constraint, GRANT/REVOKE para ecommerce_app, down simetrico).
- A funcao impedir_alteracao() ja existe (procure em que migracao); reuse, nao recrie.
- Specs de migracao: src/database/pos-venda-e-logistica.migration.spec.ts e revisoes-pedido.migration.spec.ts (QueryRunner falso).

Comportamento exigido (arquivo NOVO apps/api/src/database/migrations/1764374407000-AuditoriaEExportacoes.ts; nao edite migracoes existentes):
1. `auditoria` exatamente como no modelo: colunas, `ck_auditoria_acao`, FK de autor, `ix_auditoria_entidade`, `ix_auditoria_autor` e o gatilho `tg_auditoria_imutavel` (BEFORE UPDATE OR DELETE, impedir_alteracao()). `REVOKE UPDATE, DELETE ON auditoria FROM ecommerce_app` (o papel so le e insere).
2. `exportacoes_dados` exatamente como no modelo, com `uq_exportacoes_cliente` e `CHECK (tamanho_bytes > 0)`. ecommerce_app com SELECT, INSERT, UPDATE e DELETE (a substituicao usa ON CONFLICT DO UPDATE e a exclusao da conta apaga).
3. Confira, lendo as migracoes anteriores, se ecommerce_app tem DELETE em: tentativas_login, enderecos_entrega, carrinhos, itens_carrinho, itens_lista_desejos, notificacoes, idempotency_keys, tokens_verificacao_email, tokens_recuperacao_senha, revisoes_pedido; e UPDATE em tokens_renovacao e usuarios. Conceda so o que faltar (e desfaca no down). Liste no worker_done o que ja havia e o que foi concedido.
4. `down` que desfaz tudo na ordem inversa.

Teste: spec unitario no padrao dos specs de migracao existentes: up cria as duas tabelas, o gatilho, o REVOKE e os GRANT; down remove tudo. A verificacao real (migration:run, migration:revert e reaplicacao no PostgreSQL 18) e do coordenador.

Arquivos: so a migracao nova e o spec dela. Nao toque em modulos.

NAO rode migration:run, test:e2e nem seed.

Criterio de pronto: typecheck, lint e test verdes; no worker_done liste cada objeto criado com a linha do modelo de dados que o define, e o resultado do item 3.

Teto de LOC: 150 linhas de producao. Modelo: dificil.
