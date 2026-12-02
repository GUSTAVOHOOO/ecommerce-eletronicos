TAREFA CT1 (Marco 4, M4-BE-02) — Categorias no painel

Branch base: feat/backend-marco4. Use --base-branch dela.

Operacoes (packages/contrato/openapi.yaml, SO LEITURA): adminListarCategorias, adminCriarCategoria, adminAtualizarCategoria, adminExcluirCategoria.

Vinculos: UC-ADM-01 (fluxo e extensoes 2a, 3a, 4a), RN-CAT-01..03, D-31, D-65; modelo de dados 3.2 (`categorias`: fk composta de nivel, uq_categorias_nome entre irmas sem diferenciar maiusculas).

Ja existe: src/modules/catalogo/categorias.service.ts (arvore publica); reuse a montagem da arvore se servir.

Comportamento:
- Lista com a contagem de Produtos de cada Categoria, incluindo Desativados (UC-ADM-01 passo 1).
- Criar Categoria (nivel 1) ou Subcategoria (pai de nivel 1). Pai de nivel 2: HIERARQUIA_CATEGORIA_INVALIDA. Nome repetido entre irmas, sem diferenciar maiusculas: CATEGORIA_DUPLICADA. Status de cada codigo: o do contrato. Deixe o banco (uq/fk) segurar a corrida e mapeie a violacao para o mesmo codigo.
- Renomear e reordenar (a ordem vale no menu publico).
- Excluir so vazia: com Subcategoria ou Produto (inclusive Desativado), CATEGORIA_NAO_VAZIA com as contagens, no formato do contrato.
- Auditoria: CRIACAO, ALTERACAO e EXCLUSAO em `categorias`.

Testes unitarios com fakes: hierarquia, duplicada (inclusive pela violacao do banco), nao vazia com contagens, reordenacao, auditoria nas 3 mutacoes.

NAO rode test:e2e, migration:run nem seed.

Criterio de pronto: typecheck, lint e test verdes.

Teto de LOC: 220 linhas de producao. Modelo: simples.
