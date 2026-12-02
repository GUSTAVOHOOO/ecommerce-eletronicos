TAREFA PM1 (Marco 4, M4-BE-03) — Promocoes

Branch base: feat/backend-marco4. Use --base-branch dela.

Operacoes: adminListarPromocoesProduto, adminCriarPromocao, adminEncerrarPromocao, adminExcluirPromocaoFutura.

Vinculos: UC-ADM-04 (fluxo, 2a, 2b, 3a, 3b), RN-PRC-01..03, RN-PED-02; modelo de dados 3.3 (`promocoes`, `ex_promocoes_sem_sobreposicao` com EXCLUDE USING gist).

Ja existe: src/modules/catalogo/preco-vigente.ts (preco vigente publico).

Comportamento:
- Lista com passadas, vigente e futuras do Produto.
- Criar: preco > 0 e < preco do Produto (senao PRECO_PROMOCIONAL_INVALIDO); fim > inicio; sobreposicao: 409 PROMOCAO_SOBREPOSTA mostrando a Promocao em conflito (formato do contrato). Trave o Produto e deixe o EXCLUDE segurar a corrida: mapeie o SQLSTATE 23P01 para o mesmo 409.
- Encerrar: so a vigente (senao PROMOCAO_NAO_VIGENTE); muda `fim_em` para agora. Pedidos antigos nao mudam.
- Excluir: so a que ainda nao comecou (senao PROMOCAO_JA_INICIADA).
- UPDATE/DELETE com RETURNING so por CTE (licao R1, regra de lint).
- Auditoria: CRIACAO, ALTERACAO (encerramento: fim antes/depois) e EXCLUSAO em `promocoes`.

Testes unitarios com fakes: cada recusa, mapeamento do 23P01, encerramento, exclusao, auditoria.

NAO rode test:e2e, migration:run nem seed.

Criterio de pronto: typecheck, lint e test verdes.

Teto de LOC: 200 linhas de producao. Modelo: simples.
