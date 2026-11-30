---
name: e2e-a11y-audit
description: "Auditoria focada em acessibilidade WCAG 2.2 AA (4 estados da API axe-core com triagem de incomplete), navegação por teclado, foco visível/desobstruído, reflow 375px, alvos mínimos 24x24px e alertas em apps/web, executada em contexto isolado (fork). Usar ao criar ou alterar páginas, layouts, componentes de UI, formulários, estados de erro ou tema em apps/web/, ou ao depurar falhas de a11y/teclado. Fora de escopo: alterações puramente em apps/web/lib/ sem impacto no DOM, apps/api/ ou packages/contrato/. Fallback leve: se build ou Chromium não estiverem disponíveis, rode pnpm --filter web lint (jsx-a11y) e inspeção estática dos componentes/specs, reportando a limitação sem declarar conformidade WCAG."
context: fork
---

# Auditoria de Acessibilidade e Teclado (`apps/web`) — WCAG 2.2 AA

## Regras críticas (ler primeiro)

1. **Limite real do `axe-core`:** cobre no máximo ~53% das falhas WCAG 2.2 AA e é cega para `2.1.1` (teclado), `2.4.3` (ordem), `2.4.7`/`2.4.11` (foco visível/desobstruído), `1.4.10` (reflow), `2.5.8` (alvos) e `4.1.3` (alertas). **Nunca** declare acessibilidade olhando só `violations === 0`.
2. **Quatro estados obrigatórios:** avalie `passes` (`> 0`), `violations` (`0`), `incomplete` (triagem via `axe-incomplete-<nome>.json`) e `inapplicable` conforme `apps/web/e2e/helpers/a11y.ts`.
3. **Produção, dois viewports, dois temas:** rode sobre `pnpm --filter web build` nos projetos `mobile` (`375×812`) e `desktop` (`1280×800`) e nos temas **Claro** e **Escuro**.
4. **Postura de auditoria (`context: fork`):** devolva achados ao contexto pai sem editar código de produção nem `apps/web/e2e/holdout/**`, sem `--update-snapshots`/`--no-verify` e sem modificadores de pular ou isolar testes.
5. **Referências sem duplicação:** respeite `apps/web/AGENTS.md` e `.claude/rules/web-e2e-playwright.md` (`executarAuditoriaA11y`, `definirTema`, `[data-theme-set]`/`[data-theme-cycle]`, `a.skip-link` → `#conteudo`).

## Onde ler conforme a necessidade

| Se você precisa de... | Leia |
|---|---|
| Aplicabilidade, fallback leve (`jsx-a11y`), build e comandos da suíte | [references/executar-suite.md](references/executar-suite.md) |
| Triagem dos anexos `axe-incomplete-*.json` e traces | [references/triagem-incomplete.md](references/triagem-incomplete.md) |
| Checklist complementar para novas rotas e componentes | [references/checklist-novas-rotas.md](references/checklist-novas-rotas.md) |
| Formato de retorno ao contexto pai | [references/formato-retorno.md](references/formato-retorno.md) |
