---
name: e2e-a11y-audit
description: "Auditoria focada em acessibilidade WCAG 2.2 AA (4 estados da API axe-core com triagem de incomplete), navegação por teclado, foco visível/desobstruído, reflow 375px, alvos mínimos 24x24px e alertas em apps/web, executada em contexto isolado (fork). Usar ao criar ou alterar páginas, layouts, componentes de UI, formulários, estados de erro ou tema em apps/web/, ou ao depurar falhas de a11y/teclado. Fora de escopo: alterações puramente em apps/web/lib/ sem impacto no DOM, apps/api/ ou packages/contrato/. Fallback leve: se build ou Chromium não estiverem disponíveis, rode pnpm --filter web lint (jsx-a11y) e inspeção estática dos componentes/specs, reportando a limitação sem declarar conformidade WCAG."
context: fork
---

# Auditoria de Acessibilidade e Teclado (`apps/web`) — WCAG 2.2 AA

## Regras críticas (ler primeiro)

1. **Limite real do `axe-core`:** automação via `axe` cobre no máximo ~53% das falhas WCAG 2.2 AA e é cega para grande parte de `2.1.1` (teclado), `2.4.3` (ordem de foco), `2.4.7` (foco visível), `2.4.11` (foco não obstruído), `1.4.10` (reflow), `2.5.8` (tamanho de alvo) e `4.1.3` (regiões de status/alerta). **Nunca** declare uma tela acessível olhando apenas `violations === 0`.
2. **Quatro estados obrigatórios:** avalie `passes` (`> 0`), `violations` (`0`, bloqueante), `incomplete` (triagem obrigatória via anexos `axe-incomplete-<nome>.json`) e `inapplicable`, conforme `apps/web/e2e/helpers/a11y.ts`.
3. **Produção, dois viewports, dois temas:** rode sempre sobre build de produção (`pnpm --filter web build`) nos projetos `mobile` (`375×812`) e `desktop` (`1280×800`) e nos temas **Claro** e **Escuro**.
4. **Postura de auditoria (`context: fork`):** esta skill audita e devolve achados acionáveis ao contexto pai. Não altere código de produção nem `apps/web/e2e/holdout/**`, não rode `--update-snapshots`/`--no-verify` e não insira modificadores de pular ou isolar testes (`.skip`, `.only`, `.fixme`).
5. **Referências sem duplicação:** respeite `apps/web/AGENTS.md` e `.claude/rules/web-e2e-playwright.md` (ex.: `executarAuditoriaA11y`, `definirTema`, seletores `[data-theme-set]`/`[data-theme-cycle]`, `a.skip-link` → `#conteudo`).

## Contrato de aplicabilidade e fallback

- **Aplicável quando:** houver criação ou edição de rotas (`apps/web/app/**`), componentes (`apps/web/components/**`), formulários, fallbacks de erro (`error.tsx`, `not-found.tsx`), alternância de tema ou specs em `apps/web/e2e/**`.
- **Não aplicável quando:** a mudança tocar apenas lógica pura em `apps/web/lib/` sem impacto em DOM (prefira `/verify-web`), ou arquivos fora de `apps/web/`.
- **Fallback leve (sem build ou sem Chromium local):**
  1. Execute `pnpm --filter web lint` para validar regras estáticas `jsx-a11y`.
  2. Inspecione os arquivos JSX/TSX alterados contra o checklist complementar abaixo (seção 4).
  3. Reporte explicitamente que os testes E2E de navegador não rodaram (oriente `pnpm --filter web run test:e2e:docker` em Linux canônico) e **não** emita veredito de conformidade WCAG.

## Procedimento de auditoria

### 1. Build de produção (obrigatório)

```bash
pnpm --filter web build
```

### 2. Executar suíte automatizada de a11y, teclado, reflow e alertas

Execute os specs dedicados (ambos rodam `mobile` `375×812` e `desktop` `1280×800` sobre `pnpm start` + `e2e:stub` conforme `apps/web/playwright.config.ts`):

```bash
pnpm --filter web run test:e2e -- fumaca.spec.ts
pnpm --filter web run test:e2e -- teclado-reflow.spec.ts
```

Se a mudança envolver respostas de erro BFF (`error.tsx`, `not-found.tsx`, alertas `429`/`500` em `role="alert"`), inclua também:

```bash
pnpm --filter web run test:e2e -- erros-bff.spec.ts
```

Para validação em container Linux canônico: `pnpm --filter web run test:e2e:docker`.

### 3. Triagem dos anexos `axe-incomplete-*.json` e traces

- `executarAuditoriaA11y(page, testInfo, nome)` em `apps/web/e2e/helpers/a11y.ts` anexa `axe-incomplete-<nome>.json` com o resumo dos 4 estados (`violations`, `incomplete`, `passes`, `inapplicable`) e nós pendentes.
- Quando houver falhas, inspecione traces e anexos em `apps/web/test-results/`. Para inspecionar anexos mesmo em execuções verdes sem alterar `playwright.config.ts`, passe `-- --reporter=json` ao comando `test:e2e` e leia os `attachments` gerados.
- Classifique cada item em `incomplete`:
  - **Defeito real:** contraste insuficiente ou atributo ARIA ambíguo confirmado → reportar como **Bloqueante**.
  - **Falso positivo confirmado:** ex.: texto sobre gradiente/imagem com contraste verificado → documentar justificativa curta.
  - **Requer checagem manual:** marcar explicitamente para verificação visual/leitor de tela pelo humano.

### 4. Checklist complementar para novas rotas e componentes

Para cada rota ou componente novo/alterado no diff, verifique explicitamente (no código e nos specs em `apps/web/e2e/`):

- **Teclado e skip link (`2.1.1`, `2.4.3`):** 1º `Tab` alcança `a.skip-link` apontando para `#conteudo`; toda ação interativa opera só com `Tab`/`Shift+Tab`/`Enter`/`Space`/`Esc` sem armadilha de foco.
- **Foco visível e desobstruído (`2.4.7`, `2.4.11`):** indicador `outline`/`box-shadow` visível em Claro e Escuro; headers `sticky` ou banners não encobrem o elemento focado (`verificarNavegacaoTecladoEFocoVisivel`).
- **Reflow e alvos (`1.4.10`, `2.5.8`):** `scrollWidth <= innerWidth` em `375×812` (`verificarSemOverflowHorizontal`); todo controle interativo visível ≥ `24×24 px` (`verificarAlvosMinimos`).
- **Formulários e status (`3.3.1`, `3.3.3`, `4.1.3`):** `<label>` associado, `aria-invalid`, `aria-describedby` ligado à mensagem específica do erro, `role="alert"` / `aria-live` em alertas dinâmicos e em `app/error.tsx`.
- **Tema por breakpoint e movimento (`CSS-15`):** alternância funcional em desktop (`[data-theme-set]`) e mobile (`[data-theme-cycle]`) via `definirTema()`, e respeito a `prefers-reduced-motion`.

## Formato de retorno ao contexto pai

Devolva uma resposta enxuta contendo:

1. **Cobertura executada:** comandos rodados (com exit code), rotas auditadas, projetos (`mobile`/`desktop`) e temas (`Claro`/`Escuro`).
2. **Tabela de achados:**

| Severidade | Critério WCAG | Rota / Componente | Viewport / Tema | Evidência (seletor, `axe-incomplete-*` ou trace) | Correção recomendada |
|---|---|---|---|---|---|
| Bloqueante / Triagem / Melhoria | ex.: `2.4.11` | ... | ... | ... | ... |

3. **Itens pendentes de validação manual:** liste o que não pôde ser provado automaticamente (ex.: leitura em leitor de tela ou item `incomplete` sobre gradiente).
