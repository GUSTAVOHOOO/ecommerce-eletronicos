TAREFA CG1 (Marco 4, M4-BE-06) — Seed de carga deterministico e scripts k6

Branch base: feat/backend-marco4. Use --base-branch dela.

Objetivo: o seed de 10.000 Produtos e o teste de carga do gate final (plano de implementacao 9.6). Leia a decisao 11 do plano-m4.md e a decisao P3 registrada nele.

Vinculos: D-36, D-69, RNF-ADQ-07, RNF-DES-02 (p95 <= 300 ms nas leituras de catalogo), RNF-DES-03 (p95 <= 800 ms e zero 5xx em POST /v1/pedidos), RNF-CON-03; docs/guia-desenvolvimento.md 4.6 (regras obrigatorias do gerador).

EXCECAO A REGRA DE ESCOPO DA SPEC COMUM: alem de apps/api, voce pode criar arquivos em tests/carga/ (na raiz do repositorio). Nada alem disso fora de apps/api.

Ja existe: src/database/seed.ts e seed-dados.ts (seed padrao, papel de migracao), o script `seed` em apps/api/package.json, e o limite global em src/common/rate-limit/limite-global.service.ts (300 req/min por chave; com o cabecalho x-bff-proxy-secret valido, a chave usa o x-forwarded-for).

Exigencias:
1. apps/api/src/database/seed-carga.ts e o script `db:seed:carga` em apps/api/package.json (sem dependencia nova; editar o package.json so para o script e permitido nesta tarefa, sem mexer no pnpm-lock):
   - argumentos --seed e --quantidade; PRNG mulberry32; tudo da regra 1 do guia 4.6 (Subcategoria, marca, termos acentuados, faixas de preco, peso e Estoque, ~95% com Estoque) e 3 a 5 Especificacoes;
   - lotes de 500 em transacao: produtos + movimentacoes_estoque ENTRADA ('Carga de desempenho', autor = Administrador do seed) + imagens_produto reutilizando WebP base de STORAGE_DIR + especificacoes;
   - idempotente: rodar de novo com a mesma semente nao duplica (slugs deterministicos);
   - cria tambem N Clientes de carga (padrao 40) com e-mail verificado e um Endereco de Entrega, e-mails deterministicos num dominio de teste; a senha vem de um argumento ou variavel (nunca fixa no codigo de producao e nunca impressa);
   - no fim: ANALYZE produtos, especificacoes_produto, imagens_produto, movimentacoes_estoque;
   - le a URL do banco da mesma variavel do seed padrao (permitindo apontar para outro banco, decisao P3) e nunca imprime URL nem senha.
2. tests/carga/catalogo-e-pedidos.js (k6), 20 VUs por 2 minutos (D-69):
   - cenario de leitura: listagem por Categoria, busca com termos acentuados e detalhe de Produto, com thresholds p(95)<300;
   - cenario de Pedido: login de um Cliente de carga por VU, Carrinho, revisao e POST /v1/pedidos com Idempotency-Key nova; em seguida cancela o Pedido, para nao bater no limite de 3 aguardando (RN-PED-04); threshold p(95)<800 so no POST /v1/pedidos e zero 5xx;
   - todas as requisicoes com x-bff-proxy-secret (de __ENV) e x-forwarded-for distinto por VU, imitando o BFF; base URL de __ENV;
   - sem segredo no arquivo.
3. tests/carga/README.md curto: como rodar com `docker run grafana/k6` apontando para a API local, quais variaveis passar e onde ver os p95.

Testes unitarios: mulberry32 e o gerador produzem a mesma sequencia para a mesma semente, faixas respeitadas, lote de 500. NAO rode o seed nem o k6 (sao do coordenador, num banco separado).

NAO rode test:e2e, migration:run, db:seed nem db:seed:carga.

Criterio de pronto: typecheck, lint e test verdes; `node --check tests/carga/catalogo-e-pedidos.js` sem erro.

Teto de LOC: 350 linhas de producao (seed + k6). Modelo: simples.
