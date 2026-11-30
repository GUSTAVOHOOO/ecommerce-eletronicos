# Proposta de Particionamento de `CODEOWNERS` e Rulesets na `main` (T06)

> **Status:** Proposta para revisão e aprovação de Caio Macedo (`@maiocacedo`) — **`PRECISA DO CAIO`**.
> **Escopo desta entrega:** documento de proposta somente; **nenhum arquivo em `.github/` foi editado** e **nenhum PR foi aberto**.
> **Base técnica:** [`docs/plano-self-improving-loop.md`](../plano-self-improving-loop.md) (T06), [`docs/pesquisa/05-self-improving-loop-frontend.md`](../pesquisa/05-self-improving-loop-frontend.md) (§6.1 e §6.6), [`docs/guia-desenvolvimento.md`](../guia-desenvolvimento.md) (§6.1 e §6.3), [`ADR-0004`](../adr/0004-monorepo-pnpm-com-pacote-de-contrato.md), `RNF-MAN-03` e `RNF-MAN-04`.

---

## 1. Diagnóstico: a brecha de aprovação única por PR de bot no `CODEOWNERS` atual

### 1.1 Estado atual de `.github/CODEOWNERS`

Hoje, `.github/CODEOWNERS` atribui os dois mantenedores (`@GUSTAVOHOOO` e `@maiocacedo`) em **todas** as áreas do monorepo:

```text
# .github/CODEOWNERS
# Donos: GUSTAVOHOOO e maiocacedo (Caio Macedo). A divisão Front-end x Back-end ainda não foi
# fixada, então os dois respondem por todas as áreas. Com "Require review from Code Owners",
# o autor do PR é um dos donos e o outro precisa aprovar: aprovação dupla (ADR-0004, RNF-MAN-03).

# Contrato OpenAPI, tipos gerados e DTOs
/packages/contrato/    @GUSTAVOHOOO @maiocacedo
/docs/contrato/        @GUSTAVOHOOO @maiocacedo

# Aplicações e infraestrutura
/apps/web/             @GUSTAVOHOOO @maiocacedo
/apps/api/             @GUSTAVOHOOO @maiocacedo
/infra/                @GUSTAVOHOOO @maiocacedo
/.github/              @GUSTAVOHOOO @maiocacedo
```

### 1.2 Por que isso abre uma brecha com agentes/bots

No GitHub, vários donos listados na **mesma linha** de um arquivo `CODEOWNERS` funcionam com semântica **`OU` (OR)**: basta a aprovação de **qualquer um** deles para satisfazer *"Require review from Code Owners"*.

- **Quando um humano abre o PR:** o GitHub impede o autor de aprovar o próprio PR. Logo, se `@GUSTAVOHOOO` abre um PR, só `@maiocacedo` pode aprovar (e vice-versa).
- **Quando um bot/agente abre o PR** (ex.: `github-actions[bot]` via workflow *two-job* da Camada 4, ou um GitHub App de agente): o autor do PR **não é nenhum dos dois humanos**. Com `/apps/api/ @GUSTAVOHOOO @maiocacedo`, se um PR de agente do front-end vazar e editar um arquivo em `apps/api/`, **`@GUSTAVOHOOO` sozinho consegue aprovar e fazer merge sem revisão do Caio**, porque o GitHub reconhece `@GUSTAVOHOOO` como Code Owner de `/apps/api/`. O mesmo risco simétrico existe sobre `/apps/web/`.

### 1.3 Antes × Depois por cenário de PR (com `required_approving_review_count = 1` + *Require review from Code Owners*)

| Cenário de PR | Comportamento atual (sem particionamento) | Comportamento proposto (particionado) |
|---|---|---|
| PR humano do Gustavo só em `/apps/web/` | Exige 1 aprovação do Caio | Exige 1 aprovação do Caio (mantém §6.1) |
| PR humano do Caio só em `/apps/api/` | Exige 1 aprovação do Gustavo | Exige 1 aprovação do Gustavo (mantém §6.1) |
| PR humano de qualquer um em `/packages/contrato/`, `/docs/contrato/`, `/infra/` ou `/.github/` | Exige aprovação do outro dono (aprovação dupla efetiva — `ADR-0004`, `RNF-MAN-03`) | **Inalterado** (aprovação dupla efetiva preservada) |
| PR de **bot/agente** só em `/apps/web/` | Qualquer um dos dois aprova sozinho | Exige obrigatoriamente aprovação de **`@GUSTAVOHOOO`** |
| PR de **bot/agente** tocando `/apps/api/` | **BRECHA:** Gustavo sozinho consegue aprovar e mergir código do back-end | **FECHADA:** exige obrigatoriamente aprovação de **`@maiocacedo`** |
| PR de **bot/agente** tocando `/packages/contrato/`, `/infra/` ou `/.github/` | 1 aprovação satisfaz o `OR` do GitHub (bot não é dono) | Barrado antes de abrir PR pela Camada 4 (`validar-patch-front.mjs`) + regra operacional de nunca mergir PR de bot em área compartilhada sem revisão dos dois (detalhes na §3.2) |

---

## 2. Proposta completa de `.github/CODEOWNERS`

### 2.1 Arquivo `.github/CODEOWNERS` proposto (versão completa)

```text
# .github/CODEOWNERS
# Divisão oficial de responsabilidade do monorepo:
# - Front-end (/apps/web/): @GUSTAVOHOOO (Gustavo)
# - Back-end (/apps/api/): @maiocacedo (Caio Macedo)
# - Contrato, infraestrutura e CI: propriedade compartilhada (ADR-0004, RNF-MAN-03).
#
# Com "Require review from Code Owners" ativo na proteção/Ruleset da branch main:
# - PRs em /apps/api/ (inclusive de bots/agentes) exigem aprovação explícita de @maiocacedo.
# - PRs em /apps/web/ (inclusive de bots/agentes) exigem aprovação explícita de @GUSTAVOHOOO.
# - PRs humanos em áreas compartilhadas exigem aprovação do outro mantenedor (aprovação dupla).

# Contrato OpenAPI, tipos gerados e DTOs (propriedade compartilhada — ADR-0004, RNF-MAN-03)
/packages/contrato/    @GUSTAVOHOOO @maiocacedo
/docs/contrato/        @GUSTAVOHOOO @maiocacedo

# Aplicações (particionadas para fechar brecha de aprovação única em PRs de bot)
/apps/web/             @GUSTAVOHOOO
/apps/api/             @maiocacedo

# Infraestrutura e automações do repositório (propriedade compartilhada)
/infra/                @GUSTAVOHOOO @maiocacedo
/.github/              @GUSTAVOHOOO @maiocacedo
```

### 2.2 Diff exato proposto para `.github/CODEOWNERS`

```diff
--- a/.github/CODEOWNERS
+++ b/.github/CODEOWNERS
@@ -1,14 +1,22 @@
 # .github/CODEOWNERS
-# Donos: GUSTAVOHOOO e maiocacedo (Caio Macedo). A divisão Front-end x Back-end ainda não foi
-# fixada, então os dois respondem por todas as áreas. Com "Require review from Code Owners",
-# o autor do PR é um dos donos e o outro precisa aprovar: aprovação dupla (ADR-0004, RNF-MAN-03).
+# Divisão oficial de responsabilidade do monorepo:
+# - Front-end (/apps/web/): @GUSTAVOHOOO (Gustavo)
+# - Back-end (/apps/api/): @maiocacedo (Caio Macedo)
+# - Contrato, infraestrutura e CI: propriedade compartilhada (ADR-0004, RNF-MAN-03).
+#
+# Com "Require review from Code Owners" ativo na proteção/Ruleset da branch main:
+# - PRs em /apps/api/ (inclusive de bots/agentes) exigem aprovação explícita de @maiocacedo.
+# - PRs em /apps/web/ (inclusive de bots/agentes) exigem aprovação explícita de @GUSTAVOHOOO.
+# - PRs humanos em áreas compartilhadas exigem aprovação do outro mantenedor (aprovação dupla).
 
-# Contrato OpenAPI, tipos gerados e DTOs
+# Contrato OpenAPI, tipos gerados e DTOs (propriedade compartilhada — ADR-0004, RNF-MAN-03)
 /packages/contrato/    @GUSTAVOHOOO @maiocacedo
 /docs/contrato/        @GUSTAVOHOOO @maiocacedo
 
-# Aplicações e infraestrutura
-/apps/web/             @GUSTAVOHOOO @maiocacedo
-/apps/api/             @GUSTAVOHOOO @maiocacedo
+# Aplicações (particionadas para fechar brecha de aprovação única em PRs de bot)
+/apps/web/             @GUSTAVOHOOO
+/apps/api/             @maiocacedo
+
+# Infraestrutura e automações do repositório (propriedade compartilhada)
 /infra/                @GUSTAVOHOOO @maiocacedo
 /.github/              @GUSTAVOHOOO @maiocacedo
```

### 2.3 Motivo de cada regra do `CODEOWNERS`

| Caminho | Dono(s) proposto(s) | Motivo |
|---|---|---|
| `/packages/contrato/` | `@GUSTAVOHOOO @maiocacedo` | Mantém `ADR-0004` e `RNF-MAN-03`: qualquer alteração em `openapi.yaml` ou nos tipos TypeScript gerados impacta ambos os lados do monorepo e exige aprovação cruzada dos dois mantenedores. |
| `/docs/contrato/` | `@GUSTAVOHOOO @maiocacedo` | Mantém a documentação de DTOs e convenções do contrato sincronizada com `packages/contrato/` sob aprovação conjunta (`RNF-MAN-03`). |
| `/apps/web/` | `@GUSTAVOHOOO` | Formaliza o front-end Next.js BFF (incluindo `e2e/holdout/` e `e2e/__screenshots__/`) sob responsabilidade exclusiva de Gustavo. Impede que um bot ou PR externo altere telas, BFF ou oráculos de teste sem revisão explícita do dono do front. |
| `/apps/api/` | `@maiocacedo` | Formaliza o back-end NestJS + TypeORM sob responsabilidade exclusiva do Caio. **Fecha a brecha de aprovação única em PRs de bot:** mesmo que um agente do front-end abra PR tocando `apps/api/`, apenas `@maiocacedo` pode aprovar como Code Owner. |
| `/infra/` | `@GUSTAVOHOOO @maiocacedo` | Scripts SQL de inicialização de papéis do PostgreSQL 18 (`D-70`) e infraestrutura local/CI afetam tanto o back-end quanto o futuro job `web-e2e`; exige revisão conjunta. |
| `/.github/` | `@GUSTAVOHOOO @maiocacedo` | Protege o próprio `CODEOWNERS`, o template de PR e os workflows do GitHub Actions (`ci.yml`, futuro `web-agent-pr.yml`) contra alteração unilateral ou adulteração de checks obrigatórios. |

> **Ponto opcional para decisão do Caio (arquivos compartilhados na raiz):** o diff acima preserva exatamente os 6 caminhos do `CODEOWNERS` atual conforme o escopo da T06. Se o Caio concordar, podemos opcionalmente incluir no mesmo PR os arquivos compartilhados da raiz que afetam ambos os workspaces (`pnpm-lock.yaml`, `package.json`, `pnpm-workspace.yaml`, `docker-compose.yml`) com `@GUSTAVOHOOO @maiocacedo`, evitando que um PR de bot altere dependências globais sem revisão explícita de Code Owner.
>
> **Sincronização documental no mesmo PR:** quando este diff for aplicado em PR dedicado após aprovação do Caio, atualizar também a seção `6.3` de [`docs/guia-desenvolvimento.md`](../guia-desenvolvimento.md) para refletir a divisão formal Front-end × Back-end e substituir o comentário antigo *"A divisão Front-end x Back-end ainda não foi fixada"*.

---

## 3. Regras de Ruleset sugeridas para a branch `main`

### 3.1 Configuração proposta do Branch Ruleset (`main`)

Configurar um **Branch Ruleset** em `Settings → Rules → Rulesets → New branch ruleset` (substituindo ou complementando a Branch Protection clássica, com precedência mais auditável):

| Regra do Ruleset | Valor sugerido | Motivo |
|---|---|---|
| **Ruleset Name** | `Protecao main — Monorepo` | Nome explícito para auditoria rápida do conjunto de regras. |
| **Enforcement status** | `Active` | Aplica bloqueio real (*fail-closed*), não apenas avaliação silenciosa (`Evaluate`). |
| **Target branches** | `Default branch` (`main`) | Protege diretamente a branch principal de integração (`docs/guia-desenvolvimento.md` §6.1). |
| **Bypass list** | **Vazia** (nenhum usuário, role ou GitHub App) | Elimina atalhos silenciosos (*no bypass*). Nem administradores nem apps de automação podem fazer push direto ou ignorar checks vermelhos na `main`. |
| **Restrict deletions** | `Ativo` | Impede deleção acidental ou maliciosa da branch `main`. |
| **Block force pushes** | `Ativo` | Impede reescrita de histórico (`git push --force`) e apagamento de rastreabilidade de commits/revisões (§6.1). |
| **Require a pull request before merging** | `Ativo` | Garante que toda mudança (humana ou de agente) passe por revisão e CI antes de integrar (`RNF-MAN-04`). |
| ↳ *Required approvals* | **`1`** | Com exatamente 2 mantenedores, exigir `2` travaria todo PR humano (o autor não pode se auto-aprovar). Com `1` + Code Owners, todo PR humano exige aprovação do outro dev (`ADR-0004`, `RNF-MAN-03`). |
| ↳ *Dismiss stale pull request approvals when new commits are pushed* | `Ativo` | Invalida aprovações antigas caso novos commits sejam enviados após a revisão — essencial com loops agênticos para impedir que código alterado pós-aprovação entre sem nova leitura. |
| ↳ *Require review from Code Owners* | `Ativo` | Ativa a aplicação obrigatória do `.github/CODEOWNERS` particionado, garantindo aprovação de `@maiocacedo` em `/apps/api/` e de `@GUSTAVOHOOO` em `/apps/web/` inclusive para PRs de bots. |
| ↳ *Require approval of the most recent reviewable push* | `Ativo` | Impede que quem enviou o último commit no PR aprove o próprio push (bloqueia contorno em que o agente abre o PR, o humano edita e aprova a própria edição sem segundo par de olhos). |
| ↳ *Require conversation resolution before merging* | `Ativo` | Evita merge com pedidos de ajuste ou dúvidas técnicas de revisão deixados em aberto. |
| ↳ *Allowed merge methods* | `Squash` (recomendado) | Mantém histórico linear e legível na `main`, alinhado a `docs/guia-desenvolvimento.md` §6.1. |
| **Require status checks to pass** | `Ativo` | Implementa `RNF-MAN-04`: nenhum PR com check vermelho pode entrar na `main`. |
| ↳ *Require branches to be up to date before merging* (`strict`) | `Ativo` | Garante que os checks rodem sobre o estado mais recente da `main`, bloqueando regressões silenciosas de merge entre mudanças paralelas de `apps/api`, `packages/contrato` e `apps/web`. |
| ↳ *Required checks — imediatos (hoje)* | `qualidade-e-contrato` | Job único já existente em `.github/workflows/ci.yml` (cobre `pnpm install --frozen-lockfile`, `pnpm audit --audit-level=high`, `redocly lint`, diff zero em `packages/contrato/`, `lint`, `typecheck`, `test` e E2E da API com PostgreSQL 18). |
| ↳ *Required checks — adicionar após merge da T15a* | `web-e2e` e `oasdiff` | Fecha as duas cegueiras atuais do CI (seção `1.3` do plano): *breaking changes* OpenAPI contra `main` (`oasdiff`) e E2E real do front-end + *holdouts* (`web-e2e`). **Não adicionar antes da T15a**, para não travar merges enquanto esses jobs ainda não existem. |
| **Push Rulesets (`Restrict file paths`)** | **Adiado / Não configurado** | Recurso restrito a planos pagos **GitHub Team / Enterprise** (organizações). Como o repositório está em conta pessoal (`GUSTAVOHOOO/ecommerce-eletronicos`), a contenção remota de caminhos fica a cargo da **Camada 4** (seção 5 abaixo). |

### 3.2 Limitação conhecida do `CODEOWNERS` em áreas compartilhadas com bots

Como o GitHub trata `@GUSTAVOHOOO @maiocacedo` na mesma linha como `OU`, um PR aberto por um **bot** que modificasse `/packages/contrato/`, `/infra/` ou `/.github/` conseguiria tecnicamente satisfazer `required_approving_review_count = 1` + *Require review from Code Owners* com apenas 1 humano aprovando.

Como não podemos subir `required_approving_review_count` para `2` sem travar todos os PRs humanos (somos apenas 2 desenvolvedores), essa lacuna residual é fechada por **duas travas complementares**:
1. **Trava técnica (Camadas 2 e 4):** os agentes do loop front-end são bloqueados localmente (`guard-frontend-scope.mjs`, T01) e remotamente (`validar-patch-front.mjs`, T15b) de gerar ou abrir qualquer PR que toque fora de `apps/web/`.
2. **Regra operacional:** nenhum dos dois mantenedores aprova/faz merge de PR aberto por bot (inclusive eventuais bots de dependência) que toque `/packages/contrato/`, `/docs/contrato/`, `/infra/` ou `/.github/` sem aprovação explícita de ambos.

---

## 4. Checklist de verificação do plano GitHub

Antes de aplicar o Ruleset na `main`, Gustavo e Caio precisam conferir em **5 minutos** a visibilidade e o plano do repositório `GUSTAVOHOOO/ecommerce-eletronicos`:

### 4.1 Passo a passo de verificação

- [ ] **1. Conferir visibilidade do repositório:** abrir `https://github.com/GUSTAVOHOOO/ecommerce-eletronicos/settings` → rolar até *Danger Zone* → anotar se o repositório é **Public** ou **Private**.
- [ ] **2. Conferir plano da conta dona (`@GUSTAVOHOOO`):** abrir `Settings (perfil) → Billing and plans` → anotar se a conta é **GitHub Free** ou **GitHub Pro** (incluindo *GitHub Student Developer Pack*, que concede GitHub Pro gratuito para estudantes).
- [ ] **3. Testar acesso a Branch Rulesets:** abrir `https://github.com/GUSTAVOHOOO/ecommerce-eletronicos/settings/rules` → verificar se o botão **New ruleset → New branch ruleset** está habilitado (e sem aviso de upgrade de plano).
- [ ] **4. Conferir status atual da proteção da `main`:** abrir `Settings → Branches` e `Settings → Rules → Rulesets` → registrar se já existe alguma *Branch protection rule* legada na `main` (se existir, migrar para o Ruleset ou evitar regras duplicadas/conflitantes).
- [ ] **5. Confirmar ausência de Push Rulesets:** confirmar se *New push ruleset* aparece bloqueado/indisponível (esperado em conta pessoal Free/Pro — já previsto no plano §5.2 item 4).

### 4.2 Matriz de disponibilidade por plano GitHub

| Cenário do repositório | Branch Rulesets na `main` + `CODEOWNERS` + `strict` checks | Push Rulesets (`Restrict file paths`) | Ação recomendada |
|---|---|---|---|
| **Público** (Free ou Pro) | **Disponível** | Indisponível (só Team/Enterprise em org) | Aplicar o Branch Ruleset completo da §3.1 + fallback da Camada 4 (§5) para contenção de caminhos. |
| **Privado — GitHub Pro** (incl. Student Pack) | **Disponível** | Indisponível (só Team/Enterprise em org) | Aplicar o Branch Ruleset completo da §3.1 + fallback da Camada 4 (§5) para contenção de caminhos. |
| **Privado — GitHub Free** | **Indisponível** (GitHub exige Pro em repo privado para Rulesets/Branch Protection) | Indisponível | Avaliar ativar **GitHub Education / Pro** (gratuito para universitários) ou tornar o repo público se permitido pela disciplina. Enquanto permanecer Privado Free, operar integralmente sob o **fallback da §5** e **não habilitar merge automático nem push remoto por agentes**. |
| **Organização GitHub Team / Enterprise** | **Disponível** | **Disponível** | Além do Branch Ruleset da §3.1, avaliar futuramente *Push Ruleset* bloqueando caminhos fora de `apps/web/` em branches `claude/*` e `codex/*` (adiado no piloto atual por §5.2 item 4). |

---

## 5. Fallback na Camada 4 (e pilha de 5 camadas) para Free/Pro privado

Independentemente de termos ou não *Push Rulesets* — e especialmente no cenário **Privado Free** (sem Ruleset remoto na `main`) ou **Privado Pro** (com Branch Ruleset, mas sem *Push Rulesets*) — a proteção da fronteira `apps/web/` × `apps/api/` e dos oráculos de teste é mantida de forma *fail-closed* pelas camadas anteriores do loop (pesquisa §6.6):

1. **Camada 4 — Contenção remota *two-job* no CI (`.github/workflows/web-agent-pr.yml`, tarefa T15b):**
   - **Job 1 (`generate_fix`):** roda com permissão mínima `contents: read` (sem capacidade de dar push nem abrir PR), `safety-strategy: drop-sudo` e `allow-users` restrito apenas a `@GUSTAVOHOOO` e `@maiocacedo`. Produz apenas um artefato `agent.patch`.
   - **Portão determinístico de caminhos (`scripts/front-loop/validar-patch-front.mjs`):** inspeciona o patch via `git apply --numstat` e **aborta com exit code `1`** se **qualquer** arquivo tocado sair de `apps/web/` ou tocar `apps/web/e2e/holdout/**`, `apps/web/e2e/__screenshots__/**`, `apps/api/**`, `packages/contrato/**`, `infra/**` ou `.github/**`.
   - **Job 2 (`open_pr`):** roda **sem nenhuma chave de LLM** (`OPENAI_API_KEY` / `ANTHROPIC_API_KEY` ausentes) e com `contents: write` somente para aplicar o patch já validado e abrir o PR em branch prefixada (`claude/` ou `codex/`), nunca fazendo push direto na `main`.
2. **Camada 2 — Permissões e hooks locais *fail-closed* (`.claude/settings.json`, tarefa T01):**
   - `blockWritesOutsideWorkingDirectories: true`, `permissions.deny` em `apps/api/**`, `packages/contrato/**`, `infra/**`, `.github/**`, `apps/web/e2e/holdout/**` e `apps/web/e2e/__screenshots__/**`, além de hooks `PreToolUse` e `ConfigChange` com `onFailure: "block"` (exit `2`).
3. **Camada 3 — Sandbox de SO em WSL2/Linux (tarefa T02):**
   - Modo autônomo proibido em Windows nativo; execução restrita a WSL2/Linux com `bubblewrap`/`seccomp` (Claude Code) ou `workspace-write`/`drop-sudo` (Codex) e isolamento de credenciais.
4. **Revisão humana obrigatória (trava final):**
   - No cenário **Privado Pro / Público**, reforçada tecnicamente pelo Branch Ruleset (`CODEOWNERS` particionado + `strict` checks + zero bypass).
   - No cenário **Privado Free** (caso nenhum dos dois ative GitHub Pro/Education), adicionar um passo leve de conferência no CI para branches `claude/*` e `codex/*` (rejeitando no CI qualquer PR de agente que altere arquivos fora de `apps/web/`) e manter **proibição estrita de auto-merge e de push direto na `main`** até a proteção remota ser ativada.

---

## 6. Mensagem curta pronta para mandar ao Caio

> Fala Caio! Tudo certo?
>
> Antes de rodar qualquer automação do loop de agentes no front (`apps/web`), montei uma proposta rápida em `docs/piloto-loop/proposta-codeowners-rulesets.md` para fecharmos a proteção da `main` e da tua área (`apps/api`).
>
> **O ponto principal:** hoje o `.github/CODEOWNERS` coloca nós dois juntos em todas as pastas. Para PR humano funciona bem, mas se um bot/agente abrir PR e por erro tocar em `apps/api/`, o GitHub deixa eu aprovar sozinho como Code Owner. Particionando:
> - `/apps/web/` → só `@GUSTAVOHOOO`
> - `/apps/api/` → só `@maiocacedo`
> - `/packages/contrato/`, `/docs/contrato/`, `/infra/` e `/.github/` → continuam com `@GUSTAVOHOOO @maiocacedo` (mantendo `ADR-0004` e `RNF-MAN-03`).
>
> Além disso, sugeri um **Branch Ruleset** na `main` (sem bypass, sem force-push, `1` aprovação obrigatória + Code Owners + *dismiss stale reviews* + check `qualidade-e-contrato` em modo *strict*, e depois adicionamos `web-e2e` e `oasdiff` quando fecharmos a T15a). Como *Push Rulesets* só existem em plano Team/Enterprise, a trava de caminhos dos agentes fica no workflow *two-job* da Camada 4.
>
> **Preciso só de 2 ok's teus:**
> 1. Topa esse particionamento do `CODEOWNERS` (e se quer incluir também `pnpm-lock.yaml`/`package.json`/`docker-compose.yml` como compartilhados)?
> 2. Consegue conferir comigo se o repo está em **Público** ou **Privado Free/Pro** pra gente já ativar o Ruleset na `main`?
>
> Não mexi em `.github/` ainda — assim que você der o ok, eu abro um PR dedicado só com `.github/CODEOWNERS` + atualização da seção 6.3 do `docs/guia-desenvolvimento.md` pra tua aprovação.

---

## 7. Próximos passos após aprovação do Caio

1. Receber confirmação do Caio sobre o diff do `.github/CODEOWNERS` (e sobre inclusão opcional dos arquivos compartilhados da raiz).
2. Executar o checklist da seção 4 no repositório `GUSTAVOHOOO/ecommerce-eletronicos`.
3. Abrir PR dedicado a partir de `main` alterando **apenas** `.github/CODEOWNERS` e `docs/guia-desenvolvimento.md` (§6.3) para revisão e aprovação de `@maiocacedo`.
4. Após merge, ativar o Branch Ruleset na `main` com o check `qualidade-e-contrato` (se disponível no plano) e destravar as tarefas dependentes **`T15a`** (CI com `oasdiff` e `web-e2e`) e **`T15b`** (workflow *two-job* `web-agent-pr.yml`).
