---
paths:
  - "apps/web/app/**/*.{ts,tsx}"
  - "apps/web/components/**/*.{ts,tsx}"
  - "apps/web/lib/**/*.{ts,tsx}"
---

# Regras Escopadas: `app/`, `components/` e `lib/` (`apps/web`)

Atualizado em: `2026-11-29` (complementa `apps/web/AGENTS.md` sem repeti-lo).

1. **DAL na linha 1 das páginas privadas e erro em `app/` e `lib/`**
   - **Gatilho:** criar ou editar `page.tsx` privada, `actions.ts` ou leituras em `lib/`.
   - **Regra:** em `page.tsx` privada, chame `verificarSessao({ retorno })` ou `exigirPapel(...)` (`apps/web/lib/dal.ts`, padrão de `apps/web/app/(cliente)/conta/page.tsx`) na primeira linha; ao tratar erros de leitura, use `tratarErroDeLeitura(erro, rotaAtual)` (`apps/web/lib/tratar-erro.ts`) sem capturar `redirect()`/`notFound()`. Em `actions.ts`, valide com `<schema>.safeParse()` (`apps/web/lib/schemas/`) e converta falhas com `resultadoDeErro()` (`apps/web/lib/erros-api.ts`) antes de `redirect()`.
   - **Modo de falha:** capturar erros de controle do Next.js aborta redirecionamentos de sessão (`401`/`403`); omitir a chamada na DAL deixa a rota protegida apenas pela checagem otimista de `apps/web/proxy.ts`.

2. **Contratos de fallback (`app/error.tsx`) e `retornoSeguro` (`lib/retorno.ts`)**
   - **Gatilho:** alterar `apps/web/app/error.tsx`, rotas de auth ou redirecionamentos pós-login.
   - **Regra:** preserve `role="alert"` e o botão `"Tentar de novo"` ligado à prop `retry` em `apps/web/app/error.tsx`; sanitize qualquer parâmetro `?retorno=` via `retornoSeguro()` (`apps/web/lib/retorno.ts` / `destinoAutenticado` em `apps/web/lib/schemas/auth.ts`).
   - **Modo de falha:** alterar `role="alert"` ou `"Tentar de novo"` quebra `apps/web/e2e/erros-bff.spec.ts`; aceitar URLs externas ou `//` abre *open redirect* (testado em `apps/web/__tests__/dal.test.ts`).

3. **Seletores e atributos contratuais de UI em `components/`**
   - **Gatilho:** editar `apps/web/components/AlternadorTema.tsx`, `CabecalhoVitrine.tsx` ou primitivos em `components/ui/`.
   - **Regra:** preserve `[data-theme-set="light"|"dark"]` (>= 768 px), `[data-theme-cycle]` (< 768 px), `data-tema` e classe `dark` em `<html>`, o link `a.skip-link` apontando para `#conteudo` e os atributos `data-slot` dos primitivos em `components/ui/`.
   - **Modo de falha:** renomear ou ocultar esses seletores quebra `apps/web/e2e/helpers/a11y.ts` e `apps/web/e2e/teclado-reflow.spec.ts`.

4. **Encaminhamento de cabeçalhos e limites em `lib/api.ts`**
   - **Gatilho:** alterar `requisitarApi` em `apps/web/lib/api.ts` ou env em `apps/web/lib/env.ts`.
   - **Regra:** repasse `cabecalhosEntrada` em leituras/mutações autenticadas para propagar `X-Correlation-Id` (e `X-Ingress-Client-IP` apenas se `BFF_TRUST_INGRESS_CLIENT_IP=true`), preservando o limite de `1 MiB`, timeout de `15 s` e rejeição de `//` ou `..` em `montarCaminho()`.
   - **Modo de falha:** omitir `cabecalhosEntrada` ou relaxar `montarCaminho()` quebra os testes em `apps/web/__tests__/api.test.ts` e `dal.test.ts`.
   - **Comando:** `pnpm --filter web run loop:c1`
