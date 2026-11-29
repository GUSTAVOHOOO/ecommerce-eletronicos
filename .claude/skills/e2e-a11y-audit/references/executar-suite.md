# Aplicabilidade, fallback e execução da suíte

## Contrato de aplicabilidade e fallback

- **Aplicável quando:** houver criação ou edição de rotas (`apps/web/app/**`), componentes (`apps/web/components/**`), formulários, fallbacks de erro (`error.tsx`, `not-found.tsx`), alternância de tema ou specs em `apps/web/e2e/**`.
- **Não aplicável quando:** a mudança tocar apenas lógica pura em `apps/web/lib/` sem impacto em DOM (prefira `/verify-web`), ou arquivos fora de `apps/web/`.
- **Fallback leve (sem build ou sem Chromium local):**
  1. Execute `pnpm --filter web lint` para validar regras estáticas `jsx-a11y`.
  2. Inspecione os arquivos JSX/TSX alterados contra o [checklist complementar](checklist-novas-rotas.md).
  3. Reporte explicitamente que os testes E2E de navegador não rodaram (oriente `pnpm --filter web run test:e2e:docker` em Linux canônico) e **não** emita veredito de conformidade WCAG.

## 1. Build de produção (obrigatório)

```bash
pnpm --filter web build
```

## 2. Executar suíte automatizada de a11y, teclado, reflow e alertas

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
