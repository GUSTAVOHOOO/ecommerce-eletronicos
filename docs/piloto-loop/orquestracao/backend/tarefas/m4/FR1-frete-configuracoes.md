TAREFA FR1 (Marco 4, M4-BE-03) — Regioes de Frete e configuracoes da loja

Branch base: feat/backend-marco4. Use --base-branch dela.

Operacoes: adminListarRegioesFrete, adminAtualizarRegiaoFrete (PUT por digitoCep), adminObterConfiguracoes, adminAtualizarConfiguracoes.

Vinculos: UC-ADM-06 (fluxo, 3a, 6a), RN-FRT-01..04, RN-FRT-07, RN-PED-03, RN-PED-04, RN-PAG-02, D-10, D-11; modelo de dados 3.7 (`regioes_frete`, `faixas_frete`, ex_faixas_sem_sobreposicao, uq_faixas_ultima) e 3.9 (`configuracoes_loja`).

Ja existe: src/modules/catalogo/frete.service.ts e frete-calculo.ts (leitura das faixas no calculo).

Comportamento:
- PUT da Regiao: prazo e o conjunto COMPLETO de faixas, substituido na mesma transacao (trave a Regiao). Validacao na API antes do banco: comeca em 0 g, sem buraco, sem sobreposicao, so a ultima sem limite superior. Invalido: 422 FAIXAS_FRETE_INVALIDAS (o contrato declara 422; 400 e so do schema) marcando as faixas com problema (formato do contrato). O banco segura sobreposicao e ultima unica: mapeie as violacoes para o mesmo codigo.
- Configuracoes: os 4 valores positivos (400 com os campos), `atualizado_por_id` = Administrador. Pedidos ja feitos nao mudam (guardam copia).
- Confira que o calculo de Frete e os limites (RN-PED-03/04, parcela minima) leem os valores do banco a cada chamada, sem cache que segure o valor antigo. Se houver cache, descreva no worker_done.
- Auditoria: ALTERACAO em `regioes_frete` (entidade_id = regioes_frete.id, nao o digito; faixas antes/depois) e em `configuracoes_loja` (diff).

Testes unitarios: cada tipo de faixa invalida, faixa valida, configuracao invalida e valida, auditoria.

NAO rode test:e2e, migration:run nem seed.

Criterio de pronto: typecheck, lint e test verdes.

Teto de LOC: 220 linhas de producao. Modelo: simples.
