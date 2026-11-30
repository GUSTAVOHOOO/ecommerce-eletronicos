# Índice de IDs do Projeto

Mapa curto de todos os prefixos de ID usados na documentação (`docs/`) e na skill de front-end (`.claude/skills/frontend-web/references/`). O objetivo é localizar a definição canônica de qualquer regra sem precisar abrir arquivos grandes (`80–120 KB`) inteiros.

## Como achar uma regra

1. Identifique o prefixo na tabela correspondente abaixo para achar o arquivo e a seção canônicos.
2. Busque pelo ID exato com `rg` no caminho indicado e leia apenas o trecho ao redor:
   - Regras de negócio / RFs / RNFs / Decisões (tabelas): `rg -n -C 3 "RN-FRT-06" docs/regras-de-negocio.md`
   - Casos de uso / Casos de teste (seções): `rg -n -A 25 "^## UC-CON-06" docs/casos-de-uso/02-conta.md`
   - Regras da skill `frontend-web` (`API-*`, `AUTH-*`, `FORM-*`, `ROTA-*` etc.): `node .claude/skills/frontend-web/scripts/consultar.mjs FORM-16 AUTH-04` (ou `rg -n -A 20 "^### FORM-16:" .claude/skills/frontend-web/references/`)
3. Para matrizes bidirecionais entre `RN`, `UC`, `RF`, `RNF`, `TC` e operações OpenAPI, consulte `docs/requisitos/rastreabilidade.md` filtrando pelo ID com `rg`.

---

## Prefixos definidos em `docs/`

| Prefixo | O que é | Onde é definido (arquivo e seção) | Faixa existente | Removidos / obsoletos |
|---|---|---|---|---|
| `D-` | Decisões de produto tomadas nas rodadas de grilling | `docs/decisoes.md` (§Rodadas 1 a 4) | `D-01`..`D-71` (71) | `D-61` sem efeito (substituída por `D-44`) |
| `P-` | Registro histórico de pendências da documentação | `docs/pendencias.md` (tabela principal) | `P-01`..`P-31` (31) | Todas encerradas e substituídas por `D-41`..`D-71` (`P-21` sem efeito via `D-61`/`D-44`) |
| `ADR-` | Decisões de arquitetura (Architecture Decision Records) | `docs/adr/0001-*.md` a `0011-*.md` (1 arquivo por ADR) | `ADR-0001`..`ADR-0011` (11) | Nenhum |
| `RN-` | Regras de negócio independentes de tela ou endpoint | `docs/regras-de-negocio.md` (13 seções `## RN-<ÁREA>`) | 108 regras em 13 subfamílias (tabela abaixo) | Nenhum |
| `UC-` | Casos de uso interativos e automáticos por ator/área | `docs/casos-de-uso/01-*.md` a `06-*.md` (seções `## UC-*`) | 41 UCs em 7 subfamílias (tabela abaixo) | Nenhum |
| `RF-` | Requisitos funcionais (ISO/IEC/IEEE 29148) | `docs/requisitos/funcionais.md` (12 seções `## RF-<ÁREA>`) | 90 RFs em 12 subfamílias (tabela abaixo) | Nenhum |
| `RNF-` | Requisitos não funcionais (ISO/IEC 25010:2023 e OWASP ASVS 5.0) | `docs/requisitos/nao-funcionais.md` (8 seções `## RNF-<CAT>`) | 80 RNFs em 8 subfamílias (tabela abaixo) | Nenhum |
| `TC-` | Casos de teste de aceitação, concorrência, segurança e contrato | `docs/requisitos/casos-de-teste.md` (13 seções `## TC-<ÁREA>`) | 89 TCs em 13 subfamílias (tabela abaixo) | Nenhum |
| `M0..M4-{BE\|FE}-` | Entregas semanais do plano sincronizado Back × Front | `docs/plano-de-implementacao.md` (§5 a §9, tabelas de entregas) | `M0-BE-01..06`, `M0-FE-01..06`, `M1-BE-01..06`, `M1-FE-01..06`, `M2-BE-01..06`, `M2-FE-01..05`, `M3-BE-01..06`, `M3-FE-01..05`, `M4-BE-01..06`, `M4-FE-01..05` (57) | Nenhum |
| `MT-` | Micro-tarefas fixas do Marco 1 usadas no piloto e auditorias | `docs/piloto-loop/baseline-marco1.md` (§3, agrupadas sob `M1-FE-01..06`) | `MT-01`..`MT-18` (18) | Nenhum |
| `TR-` | Traços de falha real classificados no funil quinzenal de curadoria | `docs/piloto-loop/registro-tracos.template.md` (§3; processo em `docs/piloto-loop/funil-curadoria.md`) | `TR-01`..`TR-25` (extensível a `TR-30`) | Nenhum |
| `T01..T20` | Tarefas de implantação do *self-improving loop* de front-end | `docs/plano-self-improving-loop.md` (§2 e §3, Fases 0 a 4) | `T01`..`T20` (com `T09a`/`T09b`, `T15a`/`T15b`; 22 itens) | Nenhum |

### Subfamílias de `RN-`, `UC-`, `RF-`, `RNF-` e `TC-`

| Família | Subfamílias, arquivo/seção e faixas |
|---|---|
| `RN-` (`docs/regras-de-negocio.md`) | `RN-CAT-01..11` (Catálogo), `RN-PRC-01..15` (Preço/Promoção/Cupom), `RN-FRT-01..07` (Frete/Endereço), `RN-CAR-01..07` (Carrinho/Lista de Desejos), `RN-EST-01..06` (Estoque), `RN-PED-01..10` (Pedido), `RN-PAG-01..10` (Pagamento), `RN-CAN-01..06` (Cancelamento/Estorno), `RN-LOG-01..06` (Logística), `RN-AVA-01..05` (Avaliação), `RN-CON-01..13` (Contas/Acesso), `RN-NOT-01..04` (Notificação), `RN-LEG-01..08` (Obrigações legais/LGPD) |
| `UC-` (`docs/casos-de-uso/`) | `01-catalogo-e-carrinho.md`: `UC-CAT-01..03`, `UC-CAR-01..02` · `02-conta.md`: `UC-CON-01..09` · `03-compra-e-pos-venda.md`: `UC-COM-01..08` · `04-administracao.md`: `UC-ADM-01..11` · `05-logistica.md`: `UC-LOG-01..04` · `06-sistema.md`: `UC-SIS-01..04` |
| `RF-` (`docs/requisitos/funcionais.md`) | `RF-CAT-01..11`, `RF-CAR-01..08`, `RF-CON-01..13`, `RF-PED-01..08`, `RF-PAG-01..08`, `RF-CAN-01..05`, `RF-AVA-01..03`, `RF-NOT-01..03`, `RF-ADM-01..14`, `RF-LOG-01..05`, `RF-SIS-01..07`, `RF-LEG-01..05` |
| `RNF-` (`docs/requisitos/nao-funcionais.md`) | `RNF-ADQ-01..07` (Adequação), `RNF-DES-01..07` (Desempenho), `RNF-COM-01..04` (Compatibilidade), `RNF-INT-01..15` (Interação), `RNF-CON-01..10` (Confiabilidade), `RNF-SEG-01..24` (Segurança), `RNF-MAN-01..08` (Manutenibilidade), `RNF-FLX-01..05` (Flexibilidade) |
| `TC-` (`docs/requisitos/casos-de-teste.md`) | `TC-CAT-01..06`, `TC-CAR-01..06`, `TC-CON-01..12`, `TC-PED-01..11`, `TC-PAG-01..07`, `TC-CAN-01..05`, `TC-AVA-01..03`, `TC-NOT-01..03`, `TC-ADM-01..14`, `TC-LOG-01..05`, `TC-SIS-01..08`, `TC-LEG-01..05`, `TC-SEG-01..04` |

---

## Prefixos definidos SOMENTE na skill `frontend-web`

> **Fonte única da verdade:** os 10 prefixos abaixo **não existem em `docs/`** — vivem exclusivamente em `.claude/skills/frontend-web/references/`, embora sejam citados em `docs/frontend.md`, `docs/plano-de-implementacao.md`, `docs/pre-implementacao.md`, `docs/piloto-loop/baseline-marco1.md` e `DESIGN.md`. Não copie o conteúdo das regras para `docs/`. Para consulta rápida (`Errado × Certo`), veja `.claude/skills/frontend-web/references/resumo-regras.md`; para o texto completo de um ou mais IDs, execute `node .claude/skills/frontend-web/scripts/consultar.mjs <ID...>`.

| Prefixo | O que é | Arquivos em `.claude/skills/frontend-web/references/` | Faixa existente | Removidos (lápides em `removidas.md`) |
|---|---|---|---|---|
| `API-` | Cliente HTTP BFF, serviços por recurso, cache, estados e erros da API | `dados-api/camada-servico.md`, `cliente-http.md`, `erros.md`, `estados-da-tela.md`, `leitura-e-cache.md` | `API-01`..`API-19` (19 ativas) | Nenhum |
| `AUTH-` | Sessão em cookie `HttpOnly`, `proxy.ts`, DAL, login/logout e permissões | `auth-sessao/permissoes.md`, `sessao-e-login.md`, `verificacao.md` | `AUTH-01`..`AUTH-14` (12 ativas) | `AUTH-03` → `AUTH-02`, `AUTH-04`, `AUTH-12`; `AUTH-11` → `AUTH-08` |
| `COMP-` | Convenções de componentes React, props tipadas, estado local e JSX | `componentes/estado-listas-jsx.md`, `estrutura.md`, `props-e-tipos.md` | `COMP-01`..`COMP-16` (16 ativas) | Nenhum |
| `CSS-` | Estilização Tailwind CSS v4, tokens de tema, layout semântico e foco | `estilo/layout-semantica.md`, `tailwind.md`, `tema-e-tokens.md` | `CSS-01`..`CSS-15` (15 ativas) | Nenhum |
| `DEC-` | Decisões técnicas da stack front-end (Next.js 16, Vitest e bibliotecas) | `stack/bibliotecas.md`, `decisoes-de-produto.md`, `next-e-estrutura.md`; `testes/unitarios-vitest.md` (`DEC-06`) | `DEC-01`..`DEC-13` (12 ativas) | `DEC-09` → `STACK-05` e `docs/frontend.md` (§3 e §4) |
| `FORM-` | Formulários com RHF + Zod 4, acessibilidade e validação no servidor | `formularios/campos-acessiveis.md`, `rhf-basico.md`, `schemas-zod.md`, `servidor.md` | `FORM-01`..`FORM-22` (22 ativas) | Nenhum |
| `JS-` | Fundamentos de JavaScript/TypeScript moderno em componentes | `componentes/javascript-base.md` | `JS-01`..`JS-09` (9 ativas) | Nenhum |
| `PROD-` | Produção: env, cabeçalhos/CSP, SEO, URL em listas, a11y, perf, tema e E2E | `producao/acessibilidade.md`, `ambiente-e-erros.md`, `listas-e-mutacoes.md`, `performance.md`, `seguranca-http.md`, `seo.md`, `tema-escuro.md`; `testes/e2e-playwright.md` (`PROD-11`) | `PROD-01`..`PROD-11` (11 ativas) | Nenhum |
| `ROTA-` | App Router, grupos de rotas, Server/Client Components, `params`, navegação e fronteiras | `rotas/estrutura.md`, `layouts-e-componentes.md`, `loading-erro-404.md`, `navegacao.md`, `parametros.md`, `url-e-filtros.md` | `ROTA-01`..`ROTA-22` (22 ativas) | Nenhum |
| `STACK-` | Stack oficial de front-end, estrutura de pastas e dependências registradas | `stack/bibliotecas.md`, `next-e-estrutura.md` | `STACK-01`..`STACK-06` (5 ativas) | `STACK-04` → `API-17`, `API-08`, `PROD-01` |

*Nota:* a skill `.claude/skills/backend-api/` não adota prefixos numéricos de ID (suas diretrizes são organizadas por tema em `.claude/skills/backend-api/references/*.md`).

---

## IDs removidos / obsoletos (resumo)

Ao citar intervalos como `AUTH-01..14`, `STACK-01..06` ou `DEC-01..13`, desconsidere os IDs aposentados abaixo (nunca reutilize esses números):

| ID | Status | Onde está registrado | Substituto |
|---|---|---|---|
| `AUTH-03` | Removida (lápide) | `.claude/skills/frontend-web/references/removidas.md` | `AUTH-02`, `AUTH-04`, `AUTH-12` |
| `AUTH-11` | Removida (lápide) | `.claude/skills/frontend-web/references/removidas.md` | `AUTH-08` |
| `STACK-04` | Removida (lápide) | `.claude/skills/frontend-web/references/removidas.md` | `API-17`, `API-08`, `PROD-01` |
| `DEC-09` | Removida (lápide) | `.claude/skills/frontend-web/references/removidas.md` | `STACK-05` e `docs/frontend.md` (§3 e §4) |
| `D-61` | Sem efeito | `docs/decisoes.md` (Rodada 4) | `D-44` (eliminou o estado `EM_ANDAMENTO`) |
| `P-01`..`P-31` | Encerradas | `docs/pendencias.md` | `D-41`..`D-71` em `docs/decisoes.md` |

---

## IDs citados sem definição

IDs encontrados em busca sobre `docs/` e `.claude/skills/frontend-web/references/` que não possuem definição canônica no projeto (registrados aqui apenas para rastreamento, sem editar os arquivos de origem):

| ID citado | Onde aparece (`arquivo:linha`) | Contexto |
|---|---|---|
| `REQ-06` | `.claude/skills/frontend-web/references/componentes/estado-listas-jsx.md:23` | Herança de enunciado acadêmico anterior da skill; não existe definição no projeto. |
| `UC-CLI-05` | `docs/pesquisa/04-operacao-requisitos.md:199` | Rascunho ilustrativo na pesquisa de base anterior à numeração oficial (na especificação final: `UC-COM-01`). |
| `TC-EST-CONC-01` | `docs/pesquisa/04-operacao-requisitos.md:199` | Rascunho ilustrativo na pesquisa de base anterior à numeração oficial (na especificação final: `TC-PED-05` / `TC-PED-11`). |
| `RN-001` | `docs/pesquisa/04-operacao-requisitos.md:180` | Ilustração genérica de formato de ID de regra de negócio (o projeto adota `RN-<ÁREA>-<NN>`). |
| `SRS-159` | `docs/pesquisa/04-operacao-requisitos.md:184` | Exemplo externo do *Example SRS* da ReqView; não é prefixo do projeto. |

*Não são famílias de ID do projeto:* dados ilustrativos de testes (`EVT-001` em `docs/requisitos/casos-de-teste.md:862,864`), padrões/normas externas (`SHA-256`, `UTF-8`, `ISO-*`, `CWE-*`, `CVE-*`), nomes de modelos (`GPT-*`, `GLM-*`, `UI-TARS-*`) e códigos fictícios de protótipo (`VLT-NB-X16-512`).
