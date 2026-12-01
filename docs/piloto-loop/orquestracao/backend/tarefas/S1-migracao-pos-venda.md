TAREFA S1 (Marco 3, base) — Migracao PosVendaELogistica

Branch base: feat/backend-marco3. Use --base-branch dela.

Objetivo: criar as tabelas que faltam ao Marco 3 e travar no banco as transicoes de Status do Pedido.

Vinculos:
- RN-PED-08 (tabela de transicoes), RN-CAR-06, RN-CAR-07, RN-LOG-02, RN-LOG-03, RN-LOG-04, D-17, D-34, ADR-0011 (migracoes manuais), RNF-ADQ-04.
- docs/modelo-de-dados.md: secao 2.4 e 3.4 (`itens_lista_desejos`, por volta da linha 1058), a tabela `ocorrencias` (por volta da linha 1392, com todos os CHECK/FK/indices) e a tabela `notificacoes` (FK `fk_notificacoes_ocorrencia`).

Ja existe (leia antes):
- apps/api/src/database/migrations/1764374403000-CarrinhosEPedidos.ts e 1764374404000-PagamentosEEventos.ts: padrao de escrita (SQL cru em `queryRunner.query`, nomes de constraint, gatilhos `definir_atualizado_em`/`impedir_alteracao`, GRANT/REVOKE para `ecommerce_app`, `down` simetrico).
- Em 1764374404000: o gatilho `validar_transicao_pagamento`/`tg_pagamentos_transicao` (modelo para o gatilho de Pedido) e o CHECK temporario `ck_notificacoes_ocorrencia_pendente` com o comentario "A migracao de logistica deve remover o CHECK temporario e adicionar fk_notificacoes_ocorrencia".

Comportamento exigido (arquivo NOVO apps/api/src/database/migrations/1764374405000-PosVendaELogistica.ts; nao edite migracoes existentes):
1. `itens_lista_desejos` exatamente como no modelo de dados (inclusive `uq_itens_lista_desejos (cliente_id, produto_id)`, FKs e indices). O teto de 100 itens (RN-CAR-06) fica na aplicacao, salvo se o modelo pedir CHECK/gatilho.
2. `ocorrencias` exatamente como no modelo de dados, inclusive `ck_ocorrencias_resolucao`, o indice/UNIQUE parcial que garante no maximo 1 Ocorrencia ABERTA por Pedido (se o modelo o definir; se nao definir, PARE e pergunte com `ask`) e `atualizado_em` com gatilho.
3. `notificacoes`: DROP CONSTRAINT `ck_notificacoes_ocorrencia_pendente` e ADD `fk_notificacoes_ocorrencia` conforme o modelo.
4. Gatilho `tg_pedidos_transicao` (BEFORE UPDATE OF status, WHEN OLD.status IS DISTINCT FROM NEW.status) que so aceita as 7 transicoes da RN-PED-08 em nivel de Status: AGUARDANDO_PAGAMENTO->PAGO, AGUARDANDO_PAGAMENTO->CANCELADO, PAGO->EM_SEPARACAO, PAGO->CANCELADO, EM_SEPARACAO->CANCELADO, EM_SEPARACAO->ENVIADO, ENVIADO->ENTREGUE. Qualquer outra levanta excecao com SQLSTATE proprio (siga o do gatilho de Pagamentos). Papel e pre-condicoes ficam na aplicacao (T1).
5. Privilegios para `ecommerce_app` no mesmo padrao das migracoes anteriores (SELECT/INSERT/UPDATE/DELETE conforme o modelo: `itens_lista_desejos` precisa de DELETE; `ocorrencias` nao).
6. `down` que desfaz tudo na ordem inversa e restaura o CHECK temporario.

Teste: um spec unitario leve em apps/api/src/database/migrations/ (ou junto dos specs de migracao, se houver padrao) que confira, sobre o SQL emitido por um QueryRunner falso, que up cria as duas tabelas, o gatilho e a FK e que down remove tudo. A verificacao real (migration:run e migration:revert no PostgreSQL 18) e do coordenador.

Arquivos: so a migracao nova e o spec dela. Nao toque em modulos.

Criterio de pronto: typecheck, lint e test verdes; no worker_done liste cada objeto criado e a linha do modelo de dados que o define.

Teto de LOC: 220 linhas de producao. Modelo: dificil.
