# Verificação nível main (`verify:main` e Cadência 2)

Use `pnpm --filter web run verify:main` **somente antes de juntar na branch de integração/`main`** (não durante cada volta da tarefa). Ele executa a verificação completa: todos os testes unitários, build de produção, E2E `mobile` + `desktop` e holdouts se houver baselines.

## Comando completo de integração

```bash
pnpm --filter web run verify:main
```

## Etapas detalhadas (Cadência 2 — Build + E2E com fronteira BFF)

1. **Build de produção obrigatório antes de E2E** (atualiza `.next/` consumido pelo `webServer` do Playwright):
   ```bash
   pnpm --filter web build
   ```
2. **Executar suíte E2E local** (`apps/web/playwright.config.ts` sobe automaticamente `pnpm run e2e:stub` — stub *stateful* na porta `4011` atrás de `prism proxy --errors` na porta `4010` — e `pnpm start -p 3000 -H 127.0.0.1`, nos projetos `mobile` `375×812` e `desktop` `1280×800`, ignorando `e2e/holdout/**`):
   ```bash
   pnpm --filter web run test:e2e
   ```
3. **Execuções focalizadas e diagnósticos:**
   - Spec específico em depuração (sem editar o spec para isolar testes):
     - `pnpm --filter web run test:e2e -- fumaca.spec.ts`
     - `pnpm --filter web run test:e2e -- teclado-reflow.spec.ts`
     - `pnpm --filter web run test:e2e -- erros-bff.spec.ts`
   - Subir o par stub + Prism manualmente ao depurar respostas HTTP: `pnpm --filter web run e2e:stub`
   - Rodar em container Linux canônico: `pnpm --filter web run test:e2e:docker`
   - Holdouts (`Cadência 3`, somente leitura, **apenas se houver baselines / quando explicitamente solicitado**): `pnpm --filter web run test:e2e:holdout`
4. **Em caso de falha E2E:**
   - Inspecione os artefatos em `apps/web/test-results/` (`trace: 'retain-on-failure'`).
   - Se a falha envolver acessibilidade, foco, teclado, contraste ou reflow, acione `/e2e-a11y-audit`.
