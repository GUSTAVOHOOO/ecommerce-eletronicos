TAREFA X7 (aceite do Marco 4) — BOLA, mass assignment, RBAC completo e trilha de auditoria

Branch base: feat/backend-marco4 (todas as fatias de rota integradas). Use --base-branch dela.

Casos: TC-SEG-01, TC-SEG-02, TC-SEG-03 (passo 1, agora sem pendentes), TC-ADM-14 (docs/requisitos/casos-de-teste.md). RNF-SEG-01, RNF-SEG-02, RNF-SEG-03, RNF-SEG-04.

Exigencias:
1. test/seguranca-bola.e2e-spec.ts (TC-SEG-01): Cliente A contra os ids do Cliente B em Pedido, Endereco, Carrinho/itens, Lista de Desejos, Avaliacao e exportacao LGPD, com GET/PATCH/DELETE/POST onde a rota existir. Tudo 403 ou 404 sem revelar existencia; estado de B identico antes e depois (compare por SQL).
2. test/seguranca-mass-assignment.e2e-spec.ts (TC-SEG-02): os 4 passos do caso, mais um campo extra em CADA operacao de escrita do contrato: enumere-as lendo o openapi.yaml (apoio-contrato.ts) e mande o corpo minimo valido + `campoExtraNaoDeclarado`; espere 400 VALIDACAO_ENTRADA. Operacoes multipart ou sem corpo: liste em `foraDoMassAssignment` com o motivo.
3. test/rbac-rotas-internas.e2e-spec.ts: a PENDENTES_MARCO_4 tem de estar vazia; remova a lista e o ramo de pendentes, e o teste passa a exigir 401/403/403 em 100% das operacoes internas. Se ainda houver operacao pendente, PARE e relate.
4. test/admin-auditoria.e2e-spec.ts (TC-ADM-14): as 4 acoes do caso (preco do Produto, Promocao, desativar Cupom, papel de conta interna) e, para cada uma, a linha em `auditoria` com autor, criado_em em UTC, entidade, entidade_id, antes e depois coerentes. Confira tambem que UPDATE e DELETE em `auditoria` com o papel da API sao recusados.
5. RN-CON-07 sob corrida (o X5 mostrou que o 409 ULTIMO_ADMINISTRADOR_ATIVO nao e alcancavel em chamadas sequenciais: o caso de si mesmo cai antes em AUTO_DESATIVACAO_PROIBIDA). Monte exatamente 2 Administradores ativos (A e B; desative os outros por SQL guardando os ids e restaure no finally e no afterAll, como a X5 fez em test/admin-contas-internas.e2e-spec.ts) e dispare em paralelo (Promise.all) A desativando B e B desativando A. Exatamente uma chamada da 200 e a outra 409 ULTIMO_ADMINISTRADOR_ATIVO; no fim ha 1 Administrador ativo e 1 auditoria DESATIVACAO. Repita umas 5 vezes para dar chance a corrida.

Criterio de pronto: typecheck e lint verdes; no worker_done, a contagem de operacoes cobertas em 2 e 3 e as listas `foraDoMassAssignment`.

Teto: sem teto de producao. Modelo: dificil.
