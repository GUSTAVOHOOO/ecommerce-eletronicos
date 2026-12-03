TAREFA CP1 (Marco 4, M4-BE-03) — Cupons

Branch base: feat/backend-marco4. Use --base-branch dela.

Operacoes: adminListarCupons, adminCriarCupom, adminDetalharCupom, adminAtualizarCupom, adminListarUsosCupom.

Vinculos: UC-ADM-05 (fluxo, 3a, 3b, *a, *b), RN-PRC-04..09, RN-PRC-14, RN-PRC-15; modelo de dados 3.3 (`cupons`: citext, ck_cupons_valor, ck_cupons_limite; `usos_cupom` com `devolvido_em`).

Comportamento:
- Criar: codigo unico sem diferenciar maiusculas (409 CUPOM_DUPLICADO; mapeie tambem a violacao do uq do banco); percentual de 1 a 100, valor fixo > 0, teto so no percentual, fim > inicio (400 com os campos).
- Atualizar (RN-PRC-15): trave o Cupom (FOR UPDATE; o uso no checkout faz UPDATE na mesma linha, entao a trava serializa) e confira se ha linha em `usos_cupom`. Ja usado: so validade, limite de usos e situacao; tipo ou valor: 409 CUPOM_JA_UTILIZADO. Limite novo menor que os usos atuais: confira o que o contrato e o ck_cupons_limite dizem e siga.
- Desativar/ativar pela situacao (nunca DELETE).
- Usos: lista com Pedido, Cliente, data do uso e `devolvido_em` (devolucoes por cancelamento).
- Auditoria: CRIACAO; ALTERACAO com diff; ATIVACAO/DESATIVACAO quando so a situacao mudar.

Testes unitarios: duplicado (app e banco), validacoes, trava apos uso, mudanca permitida apos uso, desativacao, usos com devolucao, auditoria.

NAO rode test:e2e, migration:run nem seed.

Criterio de pronto: typecheck, lint e test verdes.

Teto de LOC: 240 linhas de producao. Modelo: simples.
