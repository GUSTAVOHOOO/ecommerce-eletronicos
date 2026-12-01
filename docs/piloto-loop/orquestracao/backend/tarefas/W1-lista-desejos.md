TAREFA W1 (M3-BE-03) — Lista de Desejos

Branch base: feat/backend-marco3 (ja tem a tabela itens_lista_desejos da S1). Use --base-branch dela.

Objetivo: as tres operacoes da Lista de Desejos do Cliente.

Vinculos: UC-CAR-02 (com extensoes); RN-CAR-06, RN-CAR-07, RN-CAT-08, RN-CON-08, RN-PRC-03; D-30, D-34; RNF-SEG-01. Contrato (so leitura): `listarListaDesejos` (GET /v1/lista-desejos, paginado, ListaDesejosPaginadaSaida), `adicionarItemListaDesejos` (POST /v1/lista-desejos/itens, AdicionarItemListaDesejosEntrada -> 201 ItemListaDesejosSaida) e `removerItemListaDesejos` (DELETE /v1/lista-desejos/itens/{produtoId}); leia todos os codigos de erro declarados (ITEM_JA_NA_LISTA_DESEJOS, LIMITE_LISTA_DESEJOS_ATINGIDO, PRODUTO_INDISPONIVEL ou 404 conforme o contrato). Casos (e2e ficam para a X2): TC-CAR-06.

Ja existe (leia antes):
- Migracao 1764374405000-PosVendaELogistica.ts: itens_lista_desejos (uq_itens_lista_desejos (cliente_id, produto_id), sem coluna de quantidade).
- src/modules/carrinho/: como o Carrinho le preco vigente (src/modules/catalogo/preco-vigente.ts), disponibilidade, Produto Desativado e imagem principal; reuse essas funcoes/consultas em vez de duplicar.
- src/modules/notificacoes/notificacoes.controller.ts: padrao recente de page/size com zod.

Comportamento exigido:
1. Listar: so do Cliente da sessao, mais recente primeiro, paginado; cada item com preco vigente e a sinalizacao de Produto Desativado ("indisponivel") e Estoque 0 ("esgotado") nos campos que o contrato definir. Uma consulta para a pagina e uma para o total.
2. Adicionar:
   - Na transacao, trave a linha do Cliente em `usuarios` com FOR UPDATE antes de contar. Assim o teto de 100 (RN-CAR-06) vale sob concorrencia.
   - Ja na lista: 409 ITEM_JA_NA_LISTA_DESEJOS, que tambem cobre a corrida via 23505 em uq_itens_lista_desejos.
   - Produto inexistente ou desativado: o que o contrato disser.
   - Nao reserva Estoque (RN-CAR-07). Produto esgotado pode ser adicionado, salvo se o contrato disser o contrario.
3. Remover: so do proprio Cliente. Siga o contrato para item ausente (idempotente 204 ou 404).

Arquivos: novo src/modules/lista-desejos/ (controller, service, module + specs) registrado no AppModule (usa DataSource; nunca no AppCoreModule). Nao toque em carrinho/ alem de exportar algo ja existente, se preciso.

Criterio de pronto: unitarios cobrindo isolamento, teto de 100 com trava, duplicata (inclusive 23505), sinalizacoes de indisponivel/esgotado e remocao; typecheck, lint e test verdes.

Teto de LOC: 220 linhas de producao. Modelo: simples.
