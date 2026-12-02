TAREFA R2 (correcao do M2, decidida pelo dono em 01/12) — Revisao guardada no servidor e hash sem Estoque

Branch base: feat/backend-marco3. Use --base-branch dela.

Objetivo:
- o 409 VALORES_ALTERADOS da criacao do Pedido passa a trazer `novosValores.alteracoes` preenchido, comparando com o que a revisao mostrou ao Cliente;
- o `revisaoHash` deixa de incluir o Estoque. A falta de Estoque continua barrada pelo 409 ESTOQUE_INSUFICIENTE.

Decisoes do dono:
- (1) guardar a revisao no servidor, sem mudar o contrato e sem confiar em valores vindos do cliente;
- (2) RN-PED-06 passa a ser lida como "Estoque insuficiente", e nao "qualquer mudanca de Estoque".

Vinculos: UC-COM-03, UC-COM-04 (com extensoes); RN-PED-05, RN-PED-06, RN-PRC-*, RN-FRT-*; ADR-0005, ADR-0007. Contrato (so leitura): `revisarPedido` e `criarPedido`, o esquema do 409 VALORES_ALTERADOS (`novosValores`, `alteracoes`: confira campos e nulos) e o 409 ESTOQUE_INSUFICIENTE. Casos: TC-PED-04 (o e2e em apps/api/test/pedidos.e2e-spec.ts precisa ser ajustado a nova regra).

Ja existe (leia antes):
- src/modules/pedidos/revisao-pedido.service.ts (como o hash e montado e com o que) e criacao-pedido.service.ts (onde o hash e recalculado e o 409 montado com `alteracoes: []`).
- Migracoes existentes: padrao de escrita, grants para ecommerce_app e gatilhos. A ultima e 1764374405000.
- src/modules/carrinho/limpeza-carrinhos.job.ts: padrao de job de limpeza (JOBS_HABILITADOS).
- Licao do README §8: UPDATE/DELETE ... RETURNING via m.query exige CTE (ha regra de ESLint).

Comportamento exigido:
1. Migracao NOVA 1764374406000-RevisoesPedido.ts, com `down` simetrico e o spec de migracao em src/database/ (NAO em migrations/, cujo glob carrega qualquer arquivo):
   - tabela `revisoes_pedido`: cliente_id FK usuarios, revisao_hash, retrato jsonb com os valores por item e os totais que o 409 precisa comparar, criado_em, expira_em;
   - UNIQUE (cliente_id, revisao_hash), indice por expira_em e grants (SELECT/INSERT/UPDATE/DELETE).
2. Revisao:
   - o hash deixa de incluir o Estoque e continua incluindo tudo o que muda o valor: precos/promocoes, frete, cupom e quantidades;
   - grava o retrato com upsert por (cliente_id, revisao_hash), renovando expira_em; validade de 30 min em constante nomeada;
   - a resposta da revisao nao muda.
3. Criacao, com hash divergente:
   - le o retrato por (cliente_id, hash recebido) ainda valido;
   - monta `alteracoes` item a item conforme o esquema do contrato (valor visto x valor atual) e as mudancas de totais, se o esquema tiver campo para isso;
   - retrato ausente ou expirado: 409 com `alteracoes: []`, como hoje, e log informativo;
   - Estoque insuficiente continua 409 ESTOQUE_INSUFICIENTE, na ordem de checagem atual.
4. Limpeza: apague os retratos expirados. Pode ser no job de limpeza de carrinhos ou num DELETE oportunista na revisao, o que for mais simples e seguro; respeite JOBS_HABILITADOS se for job.
5. Ajuste o e2e TC-PED-04 em apps/api/test/pedidos.e2e-spec.ts:
   - mudanca de preco da 409 VALORES_ALTERADOS com `alteracoes` preenchido;
   - mudanca de Estoque que ainda atende NAO da 409;
   - Estoque insuficiente da 409 ESTOQUE_INSUFICIENTE.
   Nao rode o e2e (e do coordenador).

Arquivos: a migracao nova e o spec dela, revisao-pedido.service.ts, criacao-pedido.service.ts (+ specs), o job de limpeza se usado, e test/pedidos.e2e-spec.ts (e test/apoio-pedidos.ts se precisar). Nao toque em pagamentos/, logistica/ nem no contrato.

Criterio de pronto: unitarios cobrindo hash sem Estoque, upsert do retrato, `alteracoes` montado (preco subiu, preco caiu, item com promocao encerrada), retrato expirado e Estoque insuficiente; typecheck, lint e test verdes. No worker_done, diga exatamente que campos do contrato voce preencheu.

Teto de LOC: 240 linhas de producao (sem contar a migracao). Modelo: dificil.
