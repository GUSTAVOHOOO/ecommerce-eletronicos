TAREFA PR1 (Marco 4, M4-BE-02) — Produtos no painel (sem imagens e sem Estoque)

Branch base: feat/backend-marco4. Use --base-branch dela.

Operacoes: adminListarProdutos, adminCriarProduto, adminDetalharProduto, adminAtualizarProduto, adminAtivarProduto, adminDesativarProduto.

Vinculos: UC-ADM-02 (fluxo, 2a, 3a, 7a e *a), RN-CAT-02, RN-CAT-04..09, RN-PED-02, RN-CAR-07, D-32; modelo de dados 3.2 (`produtos`, `especificacoes_produto`, `imagens_produto`).

Comportamento:
- Lista com busca, filtro por Subcategoria e situacao, Estoque e preco.
- Criar: sempre desativado, Estoque 0, Estoque Minimo padrao 5; Subcategoria obrigatoria e de nivel 2. Especificacoes como pares nome/valor.
- Editar: dados cadastrais e Especificacoes (substituicao do conjunto). Estoque NUNCA muda por aqui (so pela Movimentacao, ES1); `estoque` no corpo e campo extra = 400 (TC-SEG-02). Mudar preco nao altera Pedidos (o Pedido guarda copia).
- Ativar: exige >= 1 imagem, senao PRODUTO_SEM_IMAGEM (status do contrato). Trave o Produto (FOR UPDATE) e conte as imagens na mesma transacao.
- Desativar: `ativo = false`, nunca DELETE. Carrinho e Lista de Desejos ja tratam Produto desativado nas leituras do Marco 2/3; confira e, se algum caminho nao tratar, descreva no worker_done em vez de mexer fora do seu escopo.
- Auditoria: CRIACAO; ALTERACAO com diff (Especificacoes entram no diff); ATIVACAO; DESATIVACAO.

Testes unitarios com fakes cobrindo cada regra acima e a auditoria.

NAO rode test:e2e, migration:run nem seed.

Criterio de pronto: typecheck, lint e test verdes.

Teto de LOC: 320 linhas de producao. Modelo: simples.
