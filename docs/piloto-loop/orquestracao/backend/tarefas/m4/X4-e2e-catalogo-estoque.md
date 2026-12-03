TAREFA X4 (aceite do Marco 4) — e2e de Categorias, Produtos, Imagens e Estoque

Branch base: feat/backend-marco4 (CT1, PR1, IM1 e ES1 integradas). Use --base-branch dela.

Casos (docs/requisitos/casos-de-teste.md, passos e resultado esperado): TC-ADM-01, TC-ADM-02, TC-ADM-03, TC-ADM-04, TC-ADM-05.

Exigencias:
- test/admin-catalogo.e2e-spec.ts (01, 02, 04) e test/admin-imagens-estoque.e2e-spec.ts (03, 05), ou divisao equivalente.
- TC-ADM-01: Categorias com nomes unicos por execucao (o menu publico e global); confira a ordem so entre as Categorias criadas no teste.
- TC-ADM-02: Pedido antigo com P1 pela rota real ou pelo helper da Y1; depois de mudar nome/preco, o Pedido mantem os valores copiados.
- TC-ADM-03: imagens geradas no teste com sharp (JPEG com EXIF/GPS; PNG de 5 MB + 1 byte; SVG renomeado .jpg); confira o arquivo gravado (WebP, sem EXIF, nome UUID, fora da pasta publica) e o GET /imagens/...; 403 para Cliente; 9a imagem recusada.
- TC-ADM-04: Carrinho e Lista de Desejos do Cliente marcam P2 indisponivel; P2 some da busca publica; Pedido antigo intacto; a linha continua no banco.
- TC-ADM-05: 1 Notificacao aos Administradores so na passagem 8 -> 5 (conte as Notificacoes ESTOQUE_MINIMO daquele produto_id, nao o total); UPDATE/DELETE direto em movimentacoes_estoque recusado; estoque == SUM(movimentacoes) do Produto. Inclua um Pedido que reserva e cruza o minimo e confira a Notificacao (lacuna corrigida na ES1).
- Cada mutacao bem-sucedida tem a linha de auditoria correspondente (entidade, entidade_id, acao, autor).

Criterio de pronto: typecheck e lint verdes; no worker_done, cada TC com os passos cobertos e os que ficaram de fora (com motivo).

Teto: sem teto de producao. Modelo: dificil.
