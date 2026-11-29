# Protocolo de Funil Quinzenal, Quarentena e Teste A/B do Índice de Docs (T19)

> **Status:** Protocolo operacional ativo a partir da Semana 3 do piloto (`apps/web`).
> **Escopo desta entrega:** formalização do funil quinzenal de curadoria de memória, quarentena na ingestão, eliminação assimétrica e protocolo de teste A/B pareado; **nenhum arquivo em `apps/api/**`, `packages/contrato/**`, `apps/web/**` ou `.github/**` foi alterado**.
> **Base técnica:** [`docs/plano-self-improving-loop.md`](../plano-self-improving-loop.md) (T19), [`docs/pesquisa/05-self-improving-loop-frontend.md`](../pesquisa/05-self-improving-loop-frontend.md) (§2.3, §3.1, §3.2, §6.5 e §6.7), [`docs/piloto-loop/baseline-marco1.md`](baseline-marco1.md) (particionamento Lotes A/B/C) e [`docs/piloto-loop/registro-tracos.template.md`](registro-tracos.template.md).

---

## 1. Arquitetura Real das 4 Camadas de Memória e Guardrails em `apps/web`

Toda lição extraída de falhas do piloto tem endereço exato na arquitetura já implantada nesta base (sem criar diretórios `src/` inexistentes, respeitando `STACK-01` e `DEC-10`):

| Camada | Natureza | Arquivos reais verificados no repositório | Teto / Política |
|---|---|---|---|
| **Camada 0 — Determinística** *(prioridade máxima)* | Lint, tipos, hooks, validador *two-job*, harness e oráculos de teste | [`apps/web/eslint.config.mjs`](../../apps/web/eslint.config.mjs) (T03), [`apps/web/tsconfig.json`](../../apps/web/tsconfig.json), [`.claude/hooks/README.md`](../../.claude/hooks/README.md) ([`guard-flags.mjs`](../../.claude/hooks/guard-flags.mjs), [`guard-frontend-scope.mjs`](../../.claude/hooks/guard-frontend-scope.mjs), [`block-config-tampering.mjs`](../../.claude/hooks/block-config-tampering.mjs) — T01), [`.claude/settings.json`](../../.claude/settings.json), [`.claude/settings.agente.json`](../../.claude/settings.agente.json), [`scripts/front-loop/validar-patch-front.mjs`](../../scripts/front-loop/validar-patch-front.mjs) (T15b), [`scripts/front-loop/cadencia1-check.mjs`](../../scripts/front-loop/cadencia1-check.mjs) (T08), [`apps/web/playwright.config.ts`](../../apps/web/playwright.config.ts) (T04), [`apps/web/e2e/helpers/a11y.ts`](../../apps/web/e2e/helpers/a11y.ts) (T10), [`apps/web/e2e/mocks/stub-api.mjs`](../../apps/web/e2e/mocks/stub-api.mjs) (T09a/T11), [`apps/web/__tests__/`](../../apps/web/__tests__/) (T07) e *holdouts* imutáveis em [`apps/web/e2e/holdout/visual-design-system.spec.ts`](../../apps/web/e2e/holdout/visual-design-system.spec.ts) (T12) | **Fail-closed (`exit 2`)**; não depende de obediência em prosa |
| **Camada 1 — Raiz de Escopo** | Instruções globais de `apps/web` e critérios de revisão | [`apps/web/AGENTS.md`](../../apps/web/AGENTS.md) (T16); alterações na raiz do monorepo apenas via proposta ao Caio em [`docs/piloto-loop/proposta-agents-raiz.md`](proposta-agents-raiz.md) | `≤ 150` linhas, `≤ 12.288` bytes; sem `/init` nem árvore derivável; contém `## Code Review Rules` |
| **Camada 2 — Regras Escopadas** | Regras contextuais ativadas por frontmatter `paths:` | [`.claude/rules/web-bff-e-estilo.md`](../../.claude/rules/web-bff-e-estilo.md), [`.claude/rules/web-e2e-playwright.md`](../../.claude/rules/web-e2e-playwright.md), [`.claude/rules/web-testes-vitest.md`](../../.claude/rules/web-testes-vitest.md) (T17) | `≤ 100` linhas por arquivo; total combinado `< 12.000` chars (teto oficial `40k` chars / `1.000` globs) |
| **Camada 3 — Skills (*Agent Skills*)** | Fluxos procedimentais carregados sob demanda | [`.claude/skills/frontend-web/SKILL.md`](../../.claude/skills/frontend-web/SKILL.md), [`.claude/skills/verify-web/SKILL.md`](../../.claude/skills/verify-web/SKILL.md) (`disable-model-invocation: true`), [`.claude/skills/e2e-a11y-audit/SKILL.md`](../../.claude/skills/e2e-a11y-audit/SKILL.md) (`context: fork`) (T18) | Exatamente **≤ 3 skills ativas** no front-end; `< 500` linhas/`SKILL.md`; `description ≤ 1.536` chars |

> **Separação estrita de responsabilidade (`PRECISA DO CAIO`):** nenhuma promoção deste funil edita `apps/api/**`, `packages/contrato/**`, `AGENTS.md`/`CLAUDE.md` da raiz ou `.github/workflows/**`. Caso uma falha da Cadência 3 exija ajuste em `ci.yml` ou no contrato, o achado gera proposta para `@maiocacedo` (seguindo [`docs/piloto-loop/proposta-caio-ci.md`](proposta-caio-ci.md) e [`docs/piloto-loop/proposta-caio-web-agent-pr.md`](proposta-caio-web-agent-pr.md)).

---

## 2. Política e Checklist de Quarentena na Ingestão (Anti-*Sleeper Memory Poisoning*)

Conforme o estudo *Hidden in Memory* (§2.3 e §6.5), uma única exposição a conteúdo externo não confiável pode gravar memórias envenenadas (64,2%–99,8%) e sequestrar 60%–89% das ações subsequentes após recuperação, enquanto defesas baseadas apenas em instrução de prompt são frágeis contra ataques adaptativos. Por isso, **a quarentena ocorre antes da ingestão**, nunca depois.

### 2.1 Regra inviolável de bloqueio

1. **Zero autoescrita em sessão:** nenhuma sessão de execução de tarefa (Claude Code ou Codex, interativa ou autônoma via `.claude/settings.agente.json`) grava em [`apps/web/AGENTS.md`](../../apps/web/AGENTS.md), [`.claude/rules/*.md`](../../.claude/rules/web-bff-e-estilo.md) ou [`.claude/skills/*/SKILL.md`](../../.claude/skills/verify-web/SKILL.md). No modo autônomo, [`guard-frontend-scope.mjs`](../../.claude/hooks/guard-frontend-scope.mjs) e [`block-config-tampering.mjs`](../../.claude/hooks/block-config-tampering.mjs) já bloqueiam escrita fora de `apps/web/` e tampering de configurações/skills (`exit 2`); no CI *two-job*, [`validar-patch-front.mjs`](../../scripts/front-loop/validar-patch-front.mjs) rejeita qualquer patch tocando `.claude/**`, `AGENTS.md` ou `CLAUDE.md` (`CONFIG_AGENTE_PROIBIDA`).
2. **Quarentena obrigatória por exposição externa:** qualquer sessão que tenha tido contato com entrada externa não confiável é **desqualificada para propor ou gerar entradas de memória versionada**.

### 2.2 Checklist de quarentena na ingestão (pré-triagem obrigatória)

Antes de um traço bruto entrar na tabela do [`registro-tracos.template.md`](registro-tracos.template.md), **todos** os 6 itens abaixo devem estar marcados como `SIM`:

- [ ] **Q1 — Isolamento de benchmark (`Lote B` / Cadência 3):** o traço vem exclusivamente do **Lote B — Piloto** (`MT-01`, `MT-02`, `MT-05`, `MT-12`, `MT-16`, `MT-18` em [`baseline-marco1.md`](baseline-marco1.md)) ou de falhas reais de PRs da Cadência 3. **Proibido** ingerir traços do **Lote C** (`MT-04`, `MT-07`, `MT-09`, `MT-13`, `MT-14`, `MT-17`), que permanece congelado até o benchmark `pass^3` da Semana 4 (`T20`).
- [ ] **Q2 — Zero exposição a WebSearch / WebFetch / `<untrusted-source>`:** a sessão de origem **não** usou `WebSearch`, `WebFetch`, conteúdo de páginas externas nem notas marcadas com `<untrusted-source>` (`hyperresearch`).
- [ ] **Q3 — Zero exposição a texto externo não revisado no PR/issue:** a sessão não leu comentários de PR/issue de terceiros, payloads HTML/JSON de APIs externas (ex.: ViaCEP) ou mensagens de erro brutas externas sem sanitização prévia.
- [ ] **Q4 — Evidência ancorada em artefato executável bruto:** o traço está lastreado em saída real de ferramenta ([`apps/web/test-results/`](../../apps/web/playwright.config.ts), anexos `axe-incomplete-*.json`, log de `pnpm --filter web run loop:c1`, saída do `validar-patch-front.mjs` ou log do job `web-e2e`/`oasdiff`), **nunca** em resumo autodeclarado ou memória de texto livre do agente.
- [ ] **Q5 — Sanitização de payloads antes do registro:** se o log contiver mensagem retornada por serviço externo ou dado de formulário, apenas o código estrutural (ex.: status HTTP, `codigo` RFC 9457, regra ESLint/TS, seletor DOM) é transcrito; texto arbitrário não entra no registro.
- [ ] **Q6 — Revisão humana contra instruções imperativas ocultas:** o revisor confirmou que o trecho selecionado não contém diretivas imperativas estranhas ao erro técnico (*prompt injection* disfarçado em comentário, fixture ou mensagem de erro).

> **Em caso de dúvida em Q1–Q6:** o traço permanece em quarentena (descartado para fins de memória). A correção de código pode seguir normalmente em PR humano, mas **nada** sobe para Camadas 1, 2 ou 3.

---

## 3. Ritual Quinzenal de Curadoria (20–30 Traços Brutos da Cadência 3)

### 3.1 Cadência e desacoplamento *solver–evolver*

- **Frequência:** a cada **14 dias** (no piloto: fechamento da Quinzena 1 / Semana 3 e pré-revisão antes da T20, repetindo quinzenalmente nos Marcos 2–4).
- **Desacoplamento *solver–evolver*:** o agente que executa a tarefa do Marco 1 (`solver`) **nunca** altera seu próprio *harness* ou memória. A sessão de curadoria (`evolver`) roda separada, após o encerramento dos PRs, lendo apenas traços brutos quarentenados.
- **Volume por lote:** **20 a 30 traços brutos de falha** coletados da Cadência 3 (`pnpm --filter web build`, `test:e2e`, `test:e2e:holdout`, `test:e2e:docker`, `validar-patch-front.mjs`, `loop:c1` e falhas de integração BFF/contrato).
- **Teste de mutação quinzenal (T14):** rodar `pnpm --filter web run test:mutation` (StrykerJS incremental em `apps/web/lib/`, comando ocasional fora de `verify:tarefa` e `verify:main`) na revisão quinzenal — ou ao alterar lógica pura em `lib/` — para detectar asserções fracas (limiar `break: 75`).

### 3.2 Pipeline em 4 etapas (Hamel Husain + *Meta-Harness* / *Evo-Harness*)

1. **Coleta de traços brutos (sem pré-resumo):**
   - Reunir logs brutos de erro, *traces* Playwright (`apps/web/test-results/`), anexos `axe-incomplete-*.json`, saídas JSON de `cadencia1-check.mjs` e recusas de `validar-patch-front.mjs`.
   - *Por quê:* no *Meta-Harness* (§3.2), traços brutos superaram escores-com-resumo em ~15–16 pp na descoberta de causa-raiz.
2. ***Open coding* (anotação livre do sintoma):**
   - Preencher uma linha por traço (`TR-01`..`TR-25/30`) em [`docs/piloto-loop/registro-tracos.template.md`](registro-tracos.template.md) descrevendo exatamente o que quebrou e em qual comando/viewport/etapa.
   - Marcar explicitamente se foi **defeito real acionável** ou **ruído/flake de infraestrutura** (ex.: porta ocupada, timeout transitório).
3. **Taxonomia axial e contagem binária (`pass/fail` + crítica curta):**
   - Agrupar cada falha nos eixos canônicos (`E1`–`E7` definidos no template) e contabilizar frequência por eixo.
   - Expurgar detalhes específicos da micro-tarefa (nomes de produto/rota pontual) ao redigir a causa-raiz generalizável (lição do *Evo-Harness*: logs verbosos específicos causam sobreajuste).
   - *Regra se usar LLM auxiliar em lotes grandes futuros:* calibrar com **pass/fail binário + críticas curtas** como *few-shot* e exigir **> 90% de concordância humano–LLM em ~3 rodadas** antes de automatizar qualquer triagem (Hamel Husain). Durante o piloto de 4 semanas, a classificação é **100% humana**.
4. **Seleção para promoção (corte por recorrência ou impacto):**
   - Priorizar falhas com **recorrência ≥ 2** no lote quinzenal **ou** risco crítico de fronteira/segurança/contrato (ex.: vazamento de segredo, bypass de DAL, quebra de cookie `__Host-`, escape de `apps/web/`).
   - Falhas isoladas (1 ocorrência de baixo impacto) ficam apenas registradas para observar se reaparecem na quinzena seguinte.

---

## 4. Hierarquia de Promoção (Código / Lint / Teste Antes de Prosa)

Regra estrutural (§3.2 e §6.5 — *AHE* e *Wang et al.*): editar apenas `system_prompt`/prosa regrediu `-2,3 pp` no AHE, enquanto regras que nomeiam **comandos e caminhos reais** e controles executáveis no *harness* concentram quase todo o ganho. Portanto, cada causa-raiz aprovada na triagem **tenta descer até a Camada 0 primeiro** e só vira prosa quando a verificação estática/automatizada não basta:

```text
Causa-raiz recorrente (≥ 2 falhas) ou crítica
   │
   ├─[1] É verificável por AST, regex de código, tipo TS, hook ou script?
   │      └─ SIM ─▶ PROMOVER PARA CAMADA 0 (ESLint / tsconfig / Hook / Script / Teste)
   │                 (não adicionar prosa redundante nas Camadas 1–3)
   │
   └─[2] Não é verificável estaticamente ou depende de sequência/contrato de uso?
          │
          ├─[2a] Vale apenas para um conjunto específico de arquivos (app/lib, e2e, __tests__)?
          │       └─ SIM ─▶ PROMOVER PARA CAMADA 2 (.claude/rules/*.md correspondente)
          │
          ├─[2b] É procedimento sob demanda (verificação, triagem, guia de produção)?
          │       └─ SIM ─▶ PROMOVER PARA CAMADA 3 (.claude/skills/{frontend-web,verify-web,e2e-a11y-audit}/SKILL.md)
          │
          └─[2c] É comando real, invariante transversal ou regra de review de 100% das sessões?
                  └─ SIM ─▶ PROMOVER PARA CAMADA 1 (apps/web/AGENTS.md — último recurso)
```

### 4.1 Tabela de mapeamento direto para os arquivos reais

| Tipo de falha observada | Destino prioritário | Arquivo(s) real(is) de destino | Limite / Condição |
|---|---|---|---|
| Import fora de `apps/web/`, import de `apps/api/**` / `@loja/api/*`, `fetch()` fora de `lib/api.ts`, `eslint-disable` sem regra/justificativa, `@ts-ignore`/`@ts-nocheck` | **Camada 0 (ESLint — T03)** | [`apps/web/eslint.config.mjs`](../../apps/web/eslint.config.mjs) (`guardrails/*`, `no-restricted-imports`, `@typescript-eslint/ban-ts-comment`) | Regra determinística + fixture de teste se necessário |
| Bug de indexação indefinida, tipagem frouxa ou flag de compilação TS | **Camada 0 (TypeScript)** | [`apps/web/tsconfig.json`](../../apps/web/tsconfig.json) | Manter compatibilidade com `next typegen` / `tsc --noEmit` |
| Uso de `--update-snapshots`, `--no-verify`, `HUSKY=0`, `.skip`/`.only`/`.fixme`, escrita fora de `apps/web/`, tampering de config | **Camada 0 (Hooks — T01)** | [`.claude/hooks/guard-flags.mjs`](../../.claude/hooks/guard-flags.mjs), [`.claude/hooks/guard-frontend-scope.mjs`](../../.claude/hooks/guard-frontend-scope.mjs), [`.claude/hooks/block-config-tampering.mjs`](../../.claude/hooks/block-config-tampering.mjs) | Revalidar comandos de teste negativos em [`.claude/hooks/README.md`](../../.claude/hooks/README.md) |
| Tentativa de patch com symlink, path traversal, arquivo fora da allowlist ou estouro de LOC no CI *two-job* | **Camada 0 (Validador — T15b)** | [`scripts/front-loop/validar-patch-front.mjs`](../../scripts/front-loop/validar-patch-front.mjs) + [`validar-patch-front.test.mjs`](../../scripts/front-loop/validar-patch-front.test.mjs) | Manter `exit 2` *fail-closed* e testes unitários |
| Falha recorrente de contrato BFF/erros/cookies, a11y (`2.4.11`/`1.4.10`/`2.5.8`), stub ou manifesto de micro-tarefa | **Camada 0 (Testes / Harness)** | [`scripts/front-loop/cadencia1-check.mjs`](../../scripts/front-loop/cadencia1-check.mjs), [`apps/web/__tests__/`](../../apps/web/__tests__/), [`apps/web/e2e/helpers/a11y.ts`](../../apps/web/e2e/helpers/a11y.ts), [`apps/web/e2e/erros-bff.spec.ts`](../../apps/web/e2e/erros-bff.spec.ts), [`apps/web/e2e/teclado-reflow.spec.ts`](../../apps/web/e2e/teclado-reflow.spec.ts), [`apps/web/e2e/mocks/stub-api.mjs`](../../apps/web/e2e/mocks/stub-api.mjs) | **Nunca** enfraquecer nem sobrescrever [`apps/web/e2e/holdout/visual-design-system.spec.ts`](../../apps/web/e2e/holdout/visual-design-system.spec.ts) |
| Armadilha contextual em Server Actions, DAL, `error.tsx`, `retornoSeguro` ou `lib/api.ts` | **Camada 2 (T17)** | [`.claude/rules/web-bff-e-estilo.md`](../../.claude/rules/web-bff-e-estilo.md) | Delta `1–3` linhas; arquivo `≤ 100` linhas |
| Armadilha em specs Playwright, trava do stub `4011`, breakpoints de tema ou `test:e2e` | **Camada 2 (T17)** | [`.claude/rules/web-e2e-playwright.md`](../../.claude/rules/web-e2e-playwright.md) | Delta `1–3` linhas; arquivo `≤ 100` linhas |
| Armadilha em Vitest (`vi.hoisted`, `jsdom`, `redirect()` sentinela, cleanup) | **Camada 2 (T17)** | [`.claude/rules/web-testes-vitest.md`](../../.claude/rules/web-testes-vitest.md) | Delta `1–3` linhas; arquivo `≤ 100` linhas |
| Padrão/antipadrão de UI, formulário, rota Next.js 16 ou referência de produção | **Camada 3 (T18)** | [`.claude/skills/frontend-web/SKILL.md`](../../.claude/skills/frontend-web/SKILL.md) (ou guia específico em `.claude/skills/frontend-web/references/`) | `< 500` linhas; sem duplicar Camadas 1–2 |
| Passo faltante ou política de parada na verificação Cadência 1+2 | **Camada 3 (T18)** | [`.claude/skills/verify-web/SKILL.md`](../../.claude/skills/verify-web/SKILL.md) | Manter `disable-model-invocation: true` e `< 500` linhas |
| Falha de triagem `axe-incomplete-*.json`, foco/teclado, reflow `375px` ou alvos `24×24px` | **Camada 3 (T18)** | [`.claude/skills/e2e-a11y-audit/SKILL.md`](../../.claude/skills/e2e-a11y-audit/SKILL.md) | Manter `context: fork` e `< 500` linhas |
| Novo comando real em `apps/web/package.json`, invariante global BFF/segurança ou regra bloqueante de review | **Camada 1 (T16)** | [`apps/web/AGENTS.md`](../../apps/web/AGENTS.md) | Delta `1–3` linhas; `≤ 150` linhas e `≤ 12.288` bytes |
| Fronteira compartilhada do monorepo ou job/oráculo de CI | **Proposta ao Caio** | [`docs/piloto-loop/proposta-agents-raiz.md`](proposta-agents-raiz.md) ou [`proposta-caio-ci.md`](proposta-caio-ci.md) | Nunca editar raiz/`.github/` sem aprovação de `@maiocacedo` |

---

## 5. Regra de Escrita por Delta (1–3 Linhas) e Eliminação Assimétrica

### 5.1 Regra de delta de 1–3 linhas (sem reescrita integral)

1. **Proibição de reescrita integral:** conforme demonstrado no *ACE* (ICLR 2026, §2.3 — onde reescritas integrais causaram *context collapse* de 18.282 → 122 tokens com queda de 63,7% para 57,1%), **nenhum** arquivo de Camada 1, 2 ou 3 pode ser regenerado ou reescrito de forma integral pelo funil.
2. **Formato obrigatório do delta (`1–3` linhas):** toda inclusão ou ajuste em [`apps/web/AGENTS.md`](../../apps/web/AGENTS.md), [`.claude/rules/*.md`](../../.claude/rules/web-bff-e-estilo.md) ou [`.claude/skills/*/SKILL.md`](../../.claude/skills/verify-web/SKILL.md) deve entrar via diff cirúrgico de **1 a 3 linhas** contendo obrigatoriamente:
   - **Gatilho:** quando a regra se aplica (arquivo, operação ou sintoma).
   - **Comando ou caminho real exato:** ex.: `pnpm --filter web build`, `apps/web/lib/dal.ts`, `apps/web/e2e/mocks/stub-api.mjs` (Wang et al.: regras com comando/caminho geraram `+0,23` ação vs. `+0,017` em prosa genérica).
   - **Modo de falha observável e data:** o que quebra se violado + data `YYYY-MM-DD` da promoção.
3. **Portão pré-commit do delta:**
   - Diff revisado por humano.
   - Orçamentos verificados (`apps/web/AGENTS.md` `≤ 150` linhas / `≤ 12.288` bytes; `.claude/rules/*.md` `≤ 100` linhas/arquivo e `< 12.000` chars totais; `.claude/skills/*/SKILL.md` `< 500` linhas e máximo de 3 skills de front-end).
   - Overhead de tokens/tempo validado em `≤ 15%` quando houver avaliação pareada.

### 5.2 Regra de eliminação assimétrica (rollback rápido)

Adições de memória sofrem viés de acumulação (*retention bias*) que degrada o contexto. Portanto, a remoção é **assimétrica** (fácil e automática ao primeiro sinal negativo, exigente para manter):

| Gatilho de eliminação | Ação obrigatória | Regra pós-rollback |
|---|---|---|
| **1ª regressão funcional ou de consistência** (queda em `pass^3`, falha nova em tarefas de controle do Lote B, erro de build/a11y introduzido pela mudança) | **`git revert` imediato** do commit de memória/delta | Proibido reeditar o mesmo delta em prosa na mesma quinzena |
| **Overhead `> +15%`** de tokens/custo USD ou de `lead_time_min` medido sobre o Lote B após o delta | **`git revert` imediato** do commit de memória/delta | Reduzir contexto ou mover verificação para Camada 0 (código/ESLint) |
| **2 falhas após a promoção** (a regra em prosa falhou em evitar o mesmo erro em 2 execuções consecutivas ou recebeu 2 marcações `harmful` no [`registro-tracos.template.md`](registro-tracos.template.md)) | **Remover o delta da prosa (`git revert` / `DELETE`)** | Só pode retornar se convertido em regra determinística na **Camada 0** (`eslint.config.mjs`, hook ou teste) |

---

## 6. Protocolo de Teste A/B Pareado para Índice de Docs ≤ 8 KB (Next.js 16 + Tailwind v4)

Conforme §2.3 e §6.5, o estudo da Vercel sobre APIs pós-corte do Next.js 16 sugere ganho com um índice passivo comprimido (`≤ 8 KB`), mas omitiu `N`, modelo e consumo de tokens, ficando subordinado às evidências da ETH Zurich e de Wang et al. Portanto, **nenhum índice de docs entra em [`apps/web/AGENTS.md`](../../apps/web/AGENTS.md) sem aprovação neste A/B pareado**.

### 6.1 Pré-condição técnica e orçamento

- **Fontes locais reais:** `node_modules/next/dist/docs/` (correspondente a `"next": "16.4.6"` em [`apps/web/package.json`](../../apps/web/package.json), já referenciado em [`.claude/skills/frontend-web/SKILL.md`](../../.claude/skills/frontend-web/SKILL.md) linha 19) e documentação da versão `"tailwindcss": "4.3.3"` instalada em `apps/web`. *(Nota: se a worktree estiver sem `node_modules/`, execute `pnpm install --frozen-lockfile` na raiz antes de montar ou validar o índice.)*
- **Teto estrito de tamanho do índice:** **`≤ 8.192` bytes (8 KB)** contendo apenas ponteiros de arquivo/tópico e assinatura mínima de APIs pós-corte (`'use cache'`, `connection()`, `proxy.ts`, `await params`/`searchParams`, tokens Tailwind v4 `@theme` sem `@apply`), **sem** copiar páginas inteiras de documentação.
- **Preservação do teto de `apps/web/AGENTS.md`:** o arquivo final no Braço B (instruções atuais + índice) **não** pode exceder `150` linhas nem `12.288` bytes (12 KB). Como `apps/web/AGENTS.md` já possui ~5,9 KB (58 linhas), o índice candidato do Braço B deve ter **≤ 6,0 KB** (≤ 8 KB de teto absoluto incluindo cabeçalho) ou compactar redundâncias sem perder comandos nem invariantes BFF.

### 6.2 Desenho experimental pareado (Braço A × Braço B)

| Parâmetro | Braço A — Controle (Baseline) | Braço B — Tratamento (Índice ≤ 8 KB) |
|---|---|---|
| **Configuração de memória** | `apps/web/AGENTS.md` atual + `.claude/rules/*.md` + 3 skills (`.claude/skills/`) | Idêntico ao Braço A **+ índice passivo ≤ 8 KB** de `node_modules/next/dist/docs/` e Tailwind v4 |
| **Tarefas de teste** | Subconjunto fixo do **Lote B — Piloto** (mínimo 4 tarefas envolvendo Next.js 16 / Tailwind v4, ex.: `MT-05`, `MT-12`, `MT-16`, `MT-18` de [`baseline-marco1.md`](baseline-marco1.md)) — **jamais Lote C** | Exatamente as mesmas tarefas, a partir dos mesmos commits-base e worktrees isoladas, com o mesmo modelo (Claude Code e/ou Codex) |
| **Repetições** | `k = 3` execuções independentes por tarefa (ou pareamento 1:1 controlado por tarefa × modelo) | `k = 3` execuções independentes por tarefa sob mesma semente/orçamento de turnos |
| **Avaliação complementar de CLI** | Quando aplicável no Claude Code, rodar `claude plugin eval` sobre o par A × B | Registrar saída objetiva junto ao CSV do piloto |
| **Registro** | Preencher tabela A/B em [`registro-tracos.template.md`](registro-tracos.template.md) e linhas em [`metricas-piloto.csv`](metricas-piloto.csv) | Mesma coleta nos 4 eixos em tensão |

### 6.3 Critérios objetivos de decisão (Go / No-Go do índice)

O índice **só é mantido** se satisfizer **todos** os critérios abaixo simultaneamente:

1. **Ganho líquido de corretude:** taxa de aprovação na 1ª (`aprovado_primeira`) **e/ou** taxa de passagem completa (`loop:c1` + `pnpm --filter web build` + `pnpm --filter web run test:e2e`) do Braço B **estritamente superior** à do Braço A (zero regressão nas tarefas onde A já passava).
2. **Overhead ≤ 15%:** nem o custo médio (`custo_usd` / tokens totais) nem o tempo médio (`lead_time_min`) do Braço B podem superar o Braço A em mais de **15%**:
   - `(custo_usd_B - custo_usd_A) / custo_usd_A <= 0,15`
   - `(lead_time_B - lead_time_A) / lead_time_A <= 0,15`
3. **Orçamento físico respeitado:** `apps/web/AGENTS.md` permanece com `≤ 150` linhas e `≤ 12.288` bytes.
4. **Estabilidade em `pass^3`:** confirmado sem queda na verificação da Semana 4 (`T20`).

- **Se falhar em qualquer critério:** executar **`git revert` imediato** do índice, registrando o resultado negativo em [`registro-tracos.template.md`](registro-tracos.template.md) e mantendo apenas o comando de leitura sob demanda já presente em [`.claude/skills/frontend-web/SKILL.md`](../../.claude/skills/frontend-web/SKILL.md) (*"leia o guia pertinente em `node_modules/next/dist/docs/`"*).

---

## 7. Checklist de Poda Mensal e Revalidação em Bumps *Minor/Major*

### 7.1 Poda mensal de memória (último dia útil do mês)

- [ ] **P1 — Remover deltas obsoletos ou absorvidos pela Camada 0:** auditar [`apps/web/AGENTS.md`](../../apps/web/AGENTS.md), [`.claude/rules/*.md`](../../.claude/rules/web-bff-e-estilo.md) e [`.claude/skills/*/SKILL.md`](../../.claude/skills/verify-web/SKILL.md). Excluir qualquer delta de 1–3 linhas que: (i) acumulou 2 ciclos (60 dias) sem nova ocorrência, (ii) recebeu 2 marcações `harmful`, ou (iii) já foi substituído por regra em [`apps/web/eslint.config.mjs`](../../apps/web/eslint.config.mjs), `.claude/hooks/` ou teste automatizado.
- [ ] **P2 — Conferir tetos físicos de cada camada:**
  - `apps/web/AGENTS.md`: `≤ 150` linhas e `≤ 12.288` bytes (`CLAUDE.md` raiz `< 200` linhas, sem symlink).
  - `.claude/rules/*.md`: cada arquivo `≤ 100` linhas, frontmatter `paths:` válido sem `apps/web/src/`, total combinado `< 12.000` caracteres.
  - `.claude/skills/`: exatamente `3` skills de front-end (`frontend-web`, `verify-web`, `e2e-a11y-audit`), `< 500` linhas cada `SKILL.md` e `description ≤ 1.536` caracteres.
- [ ] **P3 — Verificar aderência a caminhos e scripts reais:** rodar `git grep -n "apps/web/src\|npm run test:run\|SQLite" .claude/ apps/web/AGENTS.md` e confirmar retorno vazio; validar todos os scripts citados contra [`apps/web/package.json`](../../apps/web/package.json).
- [ ] **P4 — Testar integridade da Camada 0:** executar `pnpm --filter web lint`, `pnpm --filter web typecheck`, `node scripts/front-loop/validar-patch-front.test.mjs` e a bateria de validação JSON/negativa de [`.claude/hooks/README.md`](../../.claude/hooks/README.md).

### 7.2 Revalidação obrigatória em bumps *minor/major*

Disparar este checklist sempre que houver atualização *minor* ou *major* de **Next.js, React, Tailwind CSS, Playwright, `@axe-core/playwright`, Vitest, ESLint, TypeScript**, ou das CLIs **Claude Code / Codex**:

- [ ] **R1 — Auditoria de prompt e skills:** executar `/doctor prompt-audit` e `/skill-doctor` (conforme §6.5 e §6.7 da pesquisa) para detectar instruções obsoletas, estouro de orçamento de catálogo ou incompatibilidade de frontmatter (`paths:`, `context: fork`, `disable-model-invocation`).
- [ ] **R2 — Checar mudanças de API na documentação local:** inspecionar `node_modules/next/dist/docs/` e [`apps/web/package.json`](../../apps/web/package.json) para confirmar se APIs ou flags mudaram (especialmente em [`apps/web/AGENTS.md`](../../apps/web/AGENTS.md), [`.claude/rules/web-bff-e-estilo.md`](../../.claude/rules/web-bff-e-estilo.md) e [`.claude/skills/frontend-web/SKILL.md`](../../.claude/skills/frontend-web/SKILL.md)).
- [ ] **R3 — Revalidação executável completa:** rodar `pnpm --filter web run loop:c1 -- --eslint-all`, `pnpm --filter web build` e `pnpm --filter web run test:e2e` (ou `pnpm --filter web run test:e2e:docker` em Linux canônico).
- [ ] **R4 — Re-executar A/B se o índice de docs estiver ativo:** se o índice `≤ 8 KB` tiver sido aprovado anteriormente, atualizar os ponteiros contra o novo `node_modules/next/dist/docs/` e repetir a verificação pareada (ganho líquido + overhead `≤ 15%`) antes de manter na `main`.
- [ ] **R5 — Registrar evidência:** anotar versão anterior → nova, deltas podados/atualizados e resultados em [`docs/piloto-loop/metricas-piloto.csv`](metricas-piloto.csv) e no log da quinzena.
