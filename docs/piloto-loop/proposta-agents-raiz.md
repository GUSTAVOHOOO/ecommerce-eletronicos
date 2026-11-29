# Proposta de Atualização de `AGENTS.md` e `CLAUDE.md` na Raiz (T16)

> **Status:** Proposta para revisão e aprovação de Caio Macedo (`@maiocacedo`) — **`PRECISA DO CAIO`**.
> **Escopo desta entrega:** documento de proposta somente; **`AGENTS.md` e `CLAUDE.md` da raiz não foram editados** nesta branch (`apps/web/AGENTS.md` foi criado separadamente) e **nenhum PR foi aberto**.
> **Base técnica:** [`docs/plano-self-improving-loop.md`](../plano-self-improving-loop.md) (T16), [`docs/pesquisa/05-self-improving-loop-frontend.md`](../pesquisa/05-self-improving-loop-frontend.md) (§6.5) e [`apps/web/AGENTS.md`](../../apps/web/AGENTS.md).

---

## 1. Motivo da mudança

1. **Estado atual:** `AGENTS.md` (55 linhas) e `CLAUDE.md` (180 linhas) na raiz contêm exclusivamente os blocos `<!-- hyperresearch:start --> ... <!-- hyperresearch:end -->`. Agentes rodando na raiz do repositório (Codex CLI ou Claude Code) não recebem nenhuma orientação sobre as fronteiras entre `apps/web`, `apps/api` e `packages/contrato`, nem ponteiro para [`apps/web/AGENTS.md`](../../apps/web/AGENTS.md) ou comandos `pnpm` da raiz.
2. **Como cada CLI resolve instruções:**
   - **Codex CLI:** percorre diretórios da raiz Git até o `cwd` concatenando `AGENTS.md` (teto `project_doc_max_bytes = 32 KiB`).
   - **Claude Code:** carrega `CLAUDE.md` da raiz (alvo `< 200` linhas) e resolve importações `@AGENTS.md` nativamente, evitando *symlinks* (problemáticos no Windows/Git).
3. **Preservação do `hyperresearch` e neutralidade sobre `apps/api`:**
   - Os blocos `<!-- hyperresearch:start -->` ... `<!-- hyperresearch:end -->` permanecem **100% intactos** em ambos os arquivos.
   - O novo bloco no `AGENTS.md` raiz define apenas o mapa de workspaces, fronteiras de propriedade e scripts raiz (`package.json`), delegando todas as regras de front-end/BFF para `apps/web/AGENTS.md` sem impor nenhuma regra de front-end sobre `apps/api/`.
   - Com a adição de `@AGENTS.md`, o `CLAUDE.md` raiz passa de 180 para **182 linhas** (abaixo do teto `< 200`), sem *symlink*.

---

## 2. Diff curto sugerido

### 2.1 `AGENTS.md` (raiz)

```diff
--- a/AGENTS.md
+++ b/AGENTS.md
@@ -1,4 +1,11 @@
 # AGENTS
+
+## Monorepo (`loja-eletronicos`)
+
+- **Workspaces e propriedade:** `apps/web` (Front-End Next.js 16 BFF — `@GUSTAVOHOOO`), `apps/api` (Back-End NestJS + PostgreSQL 18 — `@maiocacedo`), `packages/contrato` (OpenAPI 3.1 + tipos compartilhados — revisão conjunta).
+- **Fronteira estrita:** alterações de front-end ficam restritas a `apps/web/`; não edite `apps/api/**` nem `packages/contrato/**` a partir de tarefas de front-end (mudanças de contrato exigem PR próprio).
+- **Comandos raiz (`package.json`):** `pnpm dev`, `pnpm lint`, `pnpm typecheck`, `pnpm test`, `pnpm contrato:lint`, `pnpm contrato:gerar`, `pnpm contrato:verificar`, `pnpm db:up`, `pnpm db:down`.
+- **Front-End (`apps/web/`):** consulte `apps/web/AGENTS.md` para comandos `pnpm --filter web ...`, invariantes BFF/`STACK-01..06`/`DEC-10`, sandbox e `## Code Review Rules`. Este arquivo raiz não impõe regras de front-end ao `apps/api`.
 <!-- hyperresearch:start -->
 ## Research Base (hyperresearch)
```

### 2.2 `CLAUDE.md` (raiz)

```diff
--- a/CLAUDE.md
+++ b/CLAUDE.md
@@ -1,3 +1,5 @@
 # CLAUDE
+
+@AGENTS.md
 <!-- hyperresearch:start -->
 ## Research Base (hyperresearch)
```

> **Observação de revisão para o Caio:** como `AGENTS.md` e `CLAUDE.md` possuem blocos `hyperresearch` distintos (um voltado ao Codex e outro ao Claude Code), `@AGENTS.md` no `CLAUDE.md` importará ambos na sessão do Claude Code (~244 linhas combinadas, ~14 KB total). Se preferir evitar essa duplicação no contexto do Claude, a alternativa é manter o bloco `## Monorepo` curto diretamente no `CLAUDE.md` (187 linhas) em vez de `@AGENTS.md` — embora o padrão recomendado pelo plano (`T16`) seja `@AGENTS.md`.

---

## 3. Verificação pós-aplicação (critérios T16)

Após aplicar os diffs acima na raiz:

```bash
# 1. Confirmar CLAUDE.md < 200 linhas e sem symlink
wc -l CLAUDE.md AGENTS.md
test ! -L CLAUDE.md && echo "CLAUDE.md eh arquivo regular (nao symlink)"

# 2. Confirmar blocos hyperresearch intactos em ambos os arquivos
grep -n "hyperresearch:start\|hyperresearch:end" AGENTS.md CLAUDE.md
```

---

## 4. Mensagem pronta para enviar ao Caio (`@maiocacedo`)

> Fala Caio! Na tarefa **T16** do loop do front-end eu criei o `apps/web/AGENTS.md` (escopado só em `apps/web/`) e **não** mexi no `AGENTS.md` nem no `CLAUDE.md` da raiz para não tocar nos blocos do `hyperresearch` nem impor nada em `apps/api/`.
>
> Deixei a proposta de atualização da raiz documentada em `docs/piloto-loop/proposta-agents-raiz.md` com o diff curto:
> - No `AGENTS.md` raiz: +6 linhas (`## Monorepo`) mapeando `apps/web` (`@GUSTAVOHOOO`), `apps/api` (`@maiocacedo`), `packages/contrato`, comandos `pnpm` da raiz e apontando front-end para `apps/web/AGENTS.md`, sem nenhuma regra de front-end para `apps/api` e mantendo `<!-- hyperresearch:start/end -->` intacto.
> - No `CLAUDE.md` raiz: +2 linhas importando `@AGENTS.md` (sem symlink no Windows, ficando em 182 linhas < 200 e mantendo `<!-- hyperresearch:start/end -->` intacto).
>
> Se você concordar com o diff (ou preferir o bloco de 6 linhas direto no `CLAUDE.md` para não puxar o bloco Codex do `hyperresearch`), me dá o ok que eu aplico ou você mesmo aplica na `main`.
