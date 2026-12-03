TAREFA A1 (M3-BE-04) — Avaliacoes do Cliente

Branch base: feat/backend-marco3. Use --base-branch dela.

Objetivo: criar, listar as proprias e editar Avaliacoes, recalculando a nota media do Produto na mesma transacao.

Vinculos: UC-COM-07 (com extensoes); RN-AVA-01..05, RN-CON-08; D-12, D-30; RNF-SEG-01. Contrato (so leitura): `criarAvaliacaoProduto` (POST /v1/produtos/{produtoId}/avaliacoes, SalvarAvaliacaoEntrada -> 201 AvaliacaoClienteSaida), `listarMinhasAvaliacoes` (GET /v1/avaliacoes/minhas, paginado, inclui ocultas com motivo) e `editarAvaliacaoProduto` (PATCH /v1/avaliacoes/{avaliacaoId}); leia os codigos de erro declarados (AVALIACAO_NAO_PERMITIDA, AVALIACAO_JA_EXISTE, 404). Casos (e2e ficam para a X2): TC-AVA-01, TC-AVA-02.

Ja existe (leia antes):
- Migracao de Catalogo/Pedidos: tabela `avaliacoes` (unicidade (produto_id, cliente_id), CHECK de nota e comentario, colunas de ocultacao) e `produtos.nota_media` (e contagem, se houver). Confira os nomes reais.
- src/modules/catalogo/avaliacoes-publicas.service.ts: leitura publica (so visiveis) e o mapeamento; reuse o que der.
- RN-AVA-01: Pedido do Cliente com status ENTREGUE contendo o Produto (itens_pedido).

Comportamento exigido:
1. Criar:
   - Na transacao, trave o Produto com FOR UPDATE; esse lock serializa o recalculo.
   - Confira RN-AVA-01; sem Pedido Entregue com o Produto: 403 ou 422 AVALIACAO_NAO_PERMITIDA, conforme o contrato.
   - Duplicata: 409 AVALIACAO_JA_EXISTE, inclusive na corrida via 23505.
   - Grave a Avaliacao e recalcule `nota_media` (e a contagem, se existir) so sobre as Avaliacoes visiveis (RN-AVA-04).
   - Nota inteira de 1 a 5 e comentario opcional ate 2.000 caracteres depois do trim: validacao na entrada, 400.
2. Editar: so o autor; outra pessoa ou inexistente da 404. Mesmo lock e recalculo. Editar uma Avaliacao oculta mantem a ocultacao.
3. Listar as minhas: paginado, mais recente primeiro, incluindo as ocultas com a indicacao e o motivo (RN-AVA-05).

Arquivos: novo src/modules/avaliacoes/ (controller, service, module + specs) registrado no AppModule. Se o recalculo ja existir em catalogo/, extraia para uma funcao compartilhada em vez de duplicar.

Criterio de pronto: unitarios cobrindo RN-AVA-01 (sem Pedido Entregue, com Pedido em outro Status), duplicata, validacoes, edicao por nao autor, recalculo ignorando ocultas e listagem com ocultas; typecheck, lint e test verdes.

Teto de LOC: 220 linhas de producao. Modelo: simples.
