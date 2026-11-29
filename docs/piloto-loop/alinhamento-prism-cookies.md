# Alinhamento `/v1` no Prism e Cookies `__Host-` em Teste Local/CI (T09b)

> **Status:** Proposta e registro de validação para revisão e aprovação de Caio Macedo (`@maiocacedo`) — **`PRECISA DO CAIO`**.
> **Escopo desta entrega:** documento de diagnóstico, proposta, diffs sugeridos e evidência empírica somente; **nenhum arquivo em `packages/contrato/**`, `apps/api/**` ou `apps/web/**` foi editado** e **nenhum PR foi aberto**.
> **Base técnica:** [`docs/plano-self-improving-loop.md`](../plano-self-improving-loop.md) (T09a, T09b, T15a), [`docs/pesquisa/05-self-improving-loop-frontend.md`](../pesquisa/05-self-improving-loop-frontend.md) (§6.3 e §6.7), [`docs/frontend.md`](../frontend.md) (§5.1), [`docs/guia-desenvolvimento.md`](../guia-desenvolvimento.md) (§1.3, §2.1 e §7.7) e o stub da T09a em [`apps/web/e2e/mocks/stub-api.mjs`](../../apps/web/e2e/mocks/stub-api.mjs).

---

## 1. Diagnóstico

### 1.1 Comportamento real do Stoplight Prism `v5.16.0` com o prefixo `/v1`

No repositório atual existem três pontos que interagem com o prefixo `/v1`:

1. **`packages/contrato/openapi.yaml`** define `servers[0].url: http://localhost:3001/v1` (linhas 27–29), enquanto `paths:` declara as rotas **sem** o prefixo `/v1` (ex.: `/auth/cadastro`, `/auth/login`, `/categorias`, `/produtos`).
2. **`apps/api/src/app.setup.ts`** (linhas 28–30) registra `app.setGlobalPrefix('v1', { exclude: [{ path: 'saude', method: RequestMethod.GET }] })`, respondendo em `/v1/*` (e `/saude` fora do contrato, conforme `RNF-MAN-01`).
3. **`apps/web/lib/api.ts`** (linha 249) monta a URL como `${normalizarBaseUrl(env.API_BASE_URL)}${montarCaminho(...)}`, onde `caminho` vem de `keyof paths` de `@loja/contrato` (sem `/v1`).

A execução empírica do `@stoplight/prism-cli` (`5.16.0`) neste repositório confirmou uma assimetria importante entre **entrada** e **saída** do `prism proxy`:

- **Na entrada (`apps/web` → Prism `:4010`):** o Prism `v5.16.0` **ignora o `basePath` (`/v1`) declarado em `servers[0].url`**. Qualquer requisição enviada com `/v1` na URL do Prism (ex.: `GET http://127.0.0.1:4010/v1/categorias`) é rejeitada pelo próprio Prism com **`404 NO_PATH_MATCHED_ERROR`** (*"The route /v1/categorias hasn't been found in the specification file"*). Para o Prism validar o contrato, o cliente (`apps/web`) deve apontar `API_BASE_URL` para a raiz do proxy (`http://127.0.0.1:4010` ou `http://localhost:4010`, **sem `/v1`**).
- **Na saída (Prism `:4010` → upstream):** o Prism **preserva o prefixo de caminho da URL de destino (*upstream*)** e anexa o caminho casado do OpenAPI. Quando o destino é `http://localhost:3001/v1` (como em `packages/contrato/package.json` script `proxy`) ou `http://127.0.0.1:4011/v1`, uma chamada de entrada `GET /categorias` no Prism chega ao *upstream* como **`GET /v1/categorias`**.
- **Risco de falso negativo / erro silencioso de configuração:**
  - `apps/web/playwright.config.ts` (linha 122) usa por padrão `API_BASE_URL ?? 'http://localhost:3001/v1'`. Se alguém trocar apenas a porta para `http://127.0.0.1:4010/v1` (mantendo `/v1` por analogia à API real), **100% das requisições ao Prism falham com `404 NO_PATH_MATCHED_ERROR`**.
  - A rota técnica `GET /saude` (`apps/api/src/app.setup.ts`) e os endpoints internos do stub (`/__health`, `/__reset`, `/__violar-proxima-resposta`) não existem em `openapi.yaml`, portanto **devem ser chamados diretamente no destino** (`:3001/saude` ou `:4011/__reset`), nunca passando pelo Prism (`404 NO_PATH_MATCHED_ERROR`).
  - O stub da T09a (`apps/web/e2e/mocks/stub-api.mjs`, linhas 341–345) já normaliza o caminho via `normalizarCaminho()` removendo `/v1`, aceitando tanto `/categorias` quanto `/v1/categorias`. Porém, hoje `stub-api.mjs --prism` passa `http://127.0.0.1:4011` (sem `/v1`) ao Prism, enquanto `packages/contrato/package.json` passa `http://localhost:3001/v1` (com `/v1`).

### 1.2 Cookies `__Host-` em `NODE_ENV=test`, `localhost` e `127.0.0.1` HTTP

1. **Fronteira `apps/api` × `apps/web`:** `apps/api` **não emite nem lê cookies de sessão** (confirmado por busca em `apps/api/src/` — `AppLoggerService` apenas mascara cabeçalhos `cookie`/`set-cookie` nos logs). Toda a gestão dos cookies `__Host-acesso`, `__Host-renovacao` e `__Host-carrinho` vive no BFF (`apps/web/lib/cookie.ts`, `apps/web/proxy.ts`, `apps/web/app/sessao-expirada/route.ts` e Server Actions).
2. **Regra atual em `apps/web/lib/cookie.ts` (linhas 23–44):**
   ```ts
   const local =
     process.env.NODE_ENV !== 'production' && process.env.APP_BASE_URL?.startsWith('http://');
   const prefixo = local ? 'dev_' : '__Host-';
   // secure: !local
   ```
   Ou seja:
   - Com `NODE_ENV=production` **ou** `APP_BASE_URL=https://...` → emite `__Host-acesso`, `__Host-renovacao`, `__Host-carrinho` com `httpOnly: true`, `secure: true`, `sameSite: 'lax'`, `path: '/'`, sem `Domain`.
   - Com `NODE_ENV=development` **ou** `NODE_ENV=test` **e** `APP_BASE_URL=http://...` → alterna para `dev_acesso`, `dev_renovacao`, `dev_carrinho` com `secure: false`.
3. **Três riscos reais de desvio entre local, Playwright e CI (`T15a`):**
   - **Risco 1 — Vazamento de `NODE_ENV=test` para `apps/web` no CI:** em `.github/workflows/ci.yml` (linha 78), `apps/api` roda E2E com `NODE_ENV: test`. Já `apps/web/playwright.config.ts` (linha 121) sobe `next start` com `NODE_ENV: 'production'` e `APP_BASE_URL: http://127.0.0.1:3000`. Se o futuro job `web-e2e` (T15a) exportar `NODE_ENV=test` no escopo global do job em vez de isolá-lo ao passo da API, `lib/cookie.ts` rebaixa silenciosamente `__Host-*` (`secure: true`) para `dev_*` (`secure: false`), falsificando o critério `TC-CON-05`.
   - **Risco 2 — Divergência de host entre `127.0.0.1` e `localhost`:** `playwright.config.ts` define `BASE_URL = http://127.0.0.1:3000`, enquanto `ci.yml` (linha 85) e `.env.example` usam `APP_BASE_URL=http://localhost:3000`. Como `proxy.ts` (linha 43) e `app/sessao-expirada/route.ts` (linha 6) redirecionam usando `new URL('/login', process.env.APP_BASE_URL)`, se o navegador abrir `http://127.0.0.1:3000` e `APP_BASE_URL` estiver em `http://localhost:3000`, o redirect muda de host e **todos os cookies `__Host-` são perdidos** (pois `__Host-` proíbe `Domain` e fica preso ao host exato).
   - **Risco 3 — Comportamento diferente entre Chromium e WebKit/Safari sobre HTTP:** validamos empiricamente no Chromium do Playwright que `http://127.0.0.1` e `http://localhost` aceitam `__Host-` + `Secure` sobre HTTP puro. Porém, no **WebKit/Safari** (previsto em `M4-FE-05` e documentado em `docs/frontend.md` §5.1 e `docs/guia-desenvolvimento.md` §7.7), cookies `Secure` (e portanto `__Host-`) são descartados em `http://localhost` e `http://127.0.0.1`.
   - **Lacuna menor em teste unitário (`apps/web/__tests__/cookie.test.ts`):** os casos atuais cobrem apenas `NODE_ENV='production'` e `'development'`, sem fixar explicitamente `NODE_ENV='test'` + `http://127.0.0.1:3000`.

---

## 2. Evidência empírica executada (sem falso negativo de caminho)

Todas as verificações abaixo foram executadas nesta worktree (`loop-t09b`) com `@stoplight/prism-cli@5.16.0`, `apps/web/e2e/mocks/stub-api.mjs` e o Chromium do `@playwright/test@1.65.1`:

### 2.1 Evidência Prism `v5.16.0` (entrada sem `/v1` × saída com/sem `/v1` × `--errors`)

| Cenário testado | Alvo do `prism proxy` | Requisição enviada | Resultado observado |
|---|---|---|---|
| Stub via `e2e/mocks/stub-api.mjs --prism` | `http://127.0.0.1:4011` | `GET http://127.0.0.1:4010/categorias` | **`200`** (`sl-violations: null`, payload válido) |
| Stub via `e2e/mocks/stub-api.mjs --prism` | `http://127.0.0.1:4011` | `POST http://127.0.0.1:4010/auth/login` | **`200`** (`usuario: cliente.a@loja-eletronicos.local`, `sl-violations: null`) |
| Stub via `e2e/mocks/stub-api.mjs --prism` | `http://127.0.0.1:4011` | `GET http://127.0.0.1:4010/conta` (Bearer) | **`200`** (`email: cliente.a@loja-eletronicos.local`, `sl-violations: null`) |
| Entrada com `/v1` no Prism (falso caminho) | `http://127.0.0.1:4011` ou `:4015/v1` | `GET http://127.0.0.1:4010/v1/categorias` | **`404`** `NO_PATH_MATCHED_ERROR` (*"The route /v1/categorias hasn't been found..."*) |
| Upstream **com `/v1`** (espelhando `apps/api`) | `http://127.0.0.1:4015/v1` (spy HTTP) | `GET http://127.0.0.1:4014/categorias` | Upstream recebeu exatamente **`GET /v1/categorias`** |
| Upstream **com `/v1`** contra stub T09a | `http://127.0.0.1:4011/v1` | `GET http://127.0.0.1:4010/categorias` | **`200`** (`sl-violations: null`) |
| Upstream **com `/v1`** contra stub T09a | `http://127.0.0.1:4011/v1` | `POST http://127.0.0.1:4010/auth/login` | **`200`** (`sl-violations: null`) |
| Validação de request inválida (`--errors`) | `http://127.0.0.1:4011/v1` | `POST /auth/login` com `campoExtra` e e-mail inválido | **`422`** `UNPROCESSABLE_ENTITY` (Prism bloqueia antes/além do stub) |
| Validação de response inválida (`--errors`) | `http://127.0.0.1:4011` | `POST /__violar-proxima-resposta` + `GET /categorias` | **`500`** `VIOLATIONS` + header `sl-violations` |
| Rota técnica fora do OpenAPI | `http://127.0.0.1:4011/v1` | `GET http://127.0.0.1:4010/saude` | **`404`** `NO_PATH_MATCHED_ERROR` (confirmando chamada direta fora do Prism) |
| Chamada direta no stub T09a (`:4011`) | — | `GET :4011/v1/categorias` e `GET :4011/categorias` | **`200`** em ambos + `POST :4011/__reset` → **`200`** |

### 2.2 Evidência Chromium Playwright com `__Host-` + `Secure` em HTTP

Testado com servidor HTTP local emitindo `Set-Cookie: __Host-acesso=jwt_teste; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=900` e `__Host-renovacao=ref_teste; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=604800`:

- **`http://127.0.0.1:4019`:** Chromium gravou ambos os cookies (`secure: true, httpOnly: true, sameSite: 'Lax'`), reenviou `Cookie: __Host-acesso=jwt_teste; __Host-renovacao=ref_teste` na navegação seguinte e manteve `document.cookie === ""`.
- **`http://localhost:4019`:** comportamento idêntico (`Cookie: __Host-acesso=jwt_teste; __Host-renovacao=ref_teste`, `document.cookie === ""`).

### 2.3 Verificação base do repositório

- `pnpm --filter @loja/contrato lint`: **PASS** (`openapi.yaml: validated in 358ms`, 0 erros, 1 aviso pré-existente `EventoSseSaida` não utilizado).
- `pnpm --filter web test`: **PASS** (13 arquivos, 83 testes passando no Vitest, incluindo `cookie.test.ts` e `api.test.ts`).
- `pnpm --filter web typecheck`: **PASS** (`tsc --noEmit` saiu com código `0`).

---

## 3. Proposta e convenção fechada

### 3.1 Convenção fechada para `/v1` + `prism proxy`

1. **Comandos canônicos validados:**
   - **Proxy contra `apps/api` real (porta `3001/v1`):**
     ```bash
     pnpm --filter @loja/contrato proxy
     # Executa: prism proxy openapi.yaml http://localhost:3001/v1 -p 4010 --errors
     ```
     Com `apps/web` configurado com `API_BASE_URL=http://localhost:4010` (ou `http://127.0.0.1:4010`, **sem `/v1`**).
   - **Proxy contra stub determinístico da T09a (`apps/web/e2e/mocks/stub-api.mjs`):**
     ```bash
     pnpm --filter web run e2e:stub
     # Executa: node e2e/mocks/stub-api.mjs --prism
     ```
     Com `apps/web` configurado com `API_BASE_URL=http://127.0.0.1:4010` (**sem `/v1`**). Sugere-se manter `http://127.0.0.1:4011/v1` como *upstream* do Prism no `stub-api.mjs` (ou adicionar `"proxy:stub"` em `packages/contrato/package.json`) para espelhar exatamente o prefixo `/v1` da API real no tráfego Prism → *upstream*, já que `stub-api.mjs` aceita `/v1/*` e `/*`.
   - **Conexão direta `apps/web` → `apps/api` sem Prism (produção e job `web-e2e` da T15a):**
     `API_BASE_URL=http://127.0.0.1:3001/v1` (ou `http://localhost:3001/v1`, **com `/v1`**).
2. **Proibição explícita:** nunca configurar `API_BASE_URL=http://...:4010/v1` quando o alvo for Prism; nunca rotear `GET /saude`, `/__health`, `/__reset` ou `/__violar-proxima-resposta` pelo Prism.
3. **Preferência por `127.0.0.1` em scripts automatizados/CI:** sempre que o processo *upstream* fizer bind apenas em IPv4 (como `stub-api.mjs`), usar `127.0.0.1` e `-h 127.0.0.1` no Prism para evitar falhas de resolução `::1` vs `127.0.0.1` no WSL2/Linux/CI.

### 3.2 Convenção fechada para cookies `__Host-` em teste local e CI

| Modo de execução | `NODE_ENV` em `apps/web` | `APP_BASE_URL` / origem Playwright | Prefixo e `Secure` emitidos por `lib/cookie.ts` | Finalidade e restrições |
|---|---|---|---|---|
| **Vitest unitário** | `test` (padrão Vitest) | `https://loja.example` (nos testes que cobrem `__Host-`) ou `http://127.0.0.1:3000` (quando testar fallback `dev_`) | `__Host-*` + `secure: true` (HTTPS / `production` stubado) ou `dev_*` + `secure: false` (HTTP + `test`) | Fixar ambos os ramos em `apps/web/__tests__/cookie.test.ts`. |
| **Dev manual HTTP (Safari/WebKit local)** | `development` (`next dev`) | `http://localhost:3000` | `dev_acesso`, `dev_renovacao`, `dev_carrinho` (`secure: false`) | Contorno documentado em `docs/frontend.md` §5.1 para Safari local sem TLS. |
| **Playwright E2E local & CI (`web-e2e` T15a) em Chromium** | **`production`** (`next build && next start`) | `http://127.0.0.1:3000` **idêntico** em `PLAYWRIGHT_BASE_URL`, `APP_BASE_URL` do `web` e `APP_BASE_URL` da `api` | **`__Host-acesso`**, **`__Host-renovacao`**, **`__Host-carrinho`** (`secure: true`, `httpOnly: true`, `sameSite: 'lax'`, `path: '/'`, sem `Domain`) | Valida `TC-CON-05` sobre build de produção real sem alterar o código do BFF. **Proibido** passar `NODE_ENV=test` para o processo `next start`. |
| **Playwright WebKit (`M4-FE-05` futuro)** | `production` sob TLS local (`https://localhost:3000`) para `TC-CON-05`; ou `development` HTTP apenas para fluxos funcionais não-cookie-seguro | `https://localhost:3000` (TLS) | `__Host-*` + `secure: true` em HTTPS | WebKit rejeita `Secure` em `http://localhost` e `http://127.0.0.1`; planejar proxy TLS local no Marco 4 ao habilitar projeto `webkit`. |

**Invariante adicional para `apps/api` × `apps/web` no CI (`T15a`):**
- O passo/processo de `apps/api` no job `web-e2e` pode rodar com `NODE_ENV=test` (exigido para os testes E2E da API no `ci.yml`), desde que essa variável seja **restrita ao comando da API** e **nunca** herdada pelo `next start` do Playwright (que fixa `NODE_ENV: 'production'` em `apps/web/playwright.config.ts`).
- O valor de `APP_BASE_URL` passado para `apps/api` e para `apps/web` no mesmo cenário E2E deve usar exatamente o mesmo host (`http://127.0.0.1:3000` ou `http://localhost:3000`), evitando perda de cookies `__Host-` em redirecionamentos ou links de verificação de e-mail (`RNF-SEG-13`).

---

## 4. Diffs sugeridos (somente para aprovação — não aplicados nesta branch)

### 4.1 `packages/contrato/package.json` *(opcional — somente se o Caio aprovar em PR separado)*

O script `"proxy"` atual (`prism proxy openapi.yaml http://localhost:3001/v1 -p 4010 --errors`) já funciona para encaminhar `/v1/*` à `apps/api`. Caso o time queira um atalho explícito para rodar o Prism apontando ao stub da T09a com `/v1` simétrico e bind IPv4 determinístico:

```diff
--- a/packages/contrato/package.json
+++ b/packages/contrato/package.json
@@ -19,6 +19,7 @@
     "mock": "prism mock openapi.yaml -p 4010",
     "mock:dinamico": "prism mock openapi.yaml -p 4010 -d",
     "proxy": "prism proxy openapi.yaml http://localhost:3001/v1 -p 4010 --errors",
+    "proxy:stub": "prism proxy openapi.yaml http://127.0.0.1:4011/v1 -h 127.0.0.1 -p 4010 --errors",
     "verificar": "pnpm run gerar && git diff --exit-code -- src/gerado/api.d.ts",
     "typecheck": "tsc --noEmit"
   },
```

### 4.2 `apps/web/e2e/mocks/stub-api.mjs` *(opcional — front-end, PR de acompanhamento pós-alinhamento)*

Alinhar o *upstream* padrão do `--prism` para `http://127.0.0.1:4011/v1`, espelhando o `/v1` de `http://localhost:3001/v1`:

```diff
--- a/apps/web/e2e/mocks/stub-api.mjs
+++ b/apps/web/e2e/mocks/stub-api.mjs
@@ -2333,7 +2333,7 @@
   const instancia = criarServidorStub({ host: stubHost, port: stubPort });
   await instancia.iniciar(stubPort, stubHost);
   const upstreamUrl = `http://${stubHost}:${stubPort}`;
-  console.log(`[stub-api] Marco 1 stateful ativo em ${upstreamUrl} (reset: POST ${upstreamUrl}/__reset)`);
+  const prismUpstreamUrl = `${upstreamUrl}/v1`;
+  console.log(`[stub-api] Marco 1 stateful ativo em ${upstreamUrl} (reset: POST ${upstreamUrl}/__reset)`);
 
   let processoPrism = null;
   if (comPrism) {
     console.log(
-      `[stub-api] Iniciando Prism proxy (--errors) em http://${prismHost}:${prismPort} -> ${upstreamUrl}`,
+      `[stub-api] Iniciando Prism proxy (--errors) em http://${prismHost}:${prismPort} -> ${prismUpstreamUrl}`,
     );
-    processoPrism = iniciarPrismProxy({ upstreamUrl, prismHost, prismPort });
+    processoPrism = iniciarPrismProxy({ upstreamUrl: prismUpstreamUrl, prismHost, prismPort });
```

### 4.3 `apps/web/__tests__/cookie.test.ts` *(front-end, PR de acompanhamento)*

Cobrir explicitamente `NODE_ENV='test'` e `http://127.0.0.1:3000` na matriz de testes unitários:

```diff
--- a/apps/web/__tests__/cookie.test.ts
+++ b/apps/web/__tests__/cookie.test.ts
@@ -12,8 +12,11 @@ afterEach(() => vi.unstubAllEnvs());
 describe('cookies do BFF', () => {
   it.each([
     ['production', 'http://localhost:3000', '__Host-', true],
+    ['production', 'http://127.0.0.1:3000', '__Host-', true],
     ['development', 'https://localhost:3000', '__Host-', true],
     ['development', 'http://localhost:3000', 'dev_', false],
+    ['test', 'http://localhost:3000', 'dev_', false],
+    ['test', 'http://127.0.0.1:3000', 'dev_', false],
   ])('usa o prefixo e Secure corretos em %s com %s', (nodeEnv, base, prefixo, secure) => {
     vi.stubEnv('NODE_ENV', nodeEnv);
     vi.stubEnv('APP_BASE_URL', base);
```

### 4.4 Referência para o futuro job `web-e2e` no CI (T15a — `PRECISA DO CAIO`)

No job `web-e2e` de `.github/workflows/ci.yml` (que será proposto na T15a), isolar `NODE_ENV=test` apenas no processo da API e alinhar `APP_BASE_URL` ao mesmo host do Playwright (`http://127.0.0.1:3000`):

```yaml
# Trecho ilustrativo para a T15a (não aplicado agora):
# API sobe em background com NODE_ENV=test e APP_BASE_URL=http://127.0.0.1:3000
# Playwright/webServer sobe next start com NODE_ENV=production, APP_BASE_URL=http://127.0.0.1:3000 e API_BASE_URL=http://127.0.0.1:3001/v1
```

---

## 5. Mensagem curta pronta para mandar ao Caio

> Fala Caio! Tudo certo?
>
> Fechei a verificação da **T09b** (`docs/piloto-loop/alinhamento-prism-cookies.md`) testando o Prism `v5.16.0` contra o contrato e o Chromium do Playwright para cookies `__Host-`. Não editei `packages/contrato/**`, `apps/api/**` nem abri PR.
>
> **Resumo do que confirmamos na prática:**
> 1. **Prism `/v1`:** o Prism `v5.16.0` ignora `servers[0].url` (`/v1`) na **entrada** (`GET :4010/v1/categorias` dá `404 NO_PATH_MATCHED_ERROR`), mas preserva o `/v1` do **upstream** (`http://localhost:3001/v1` em `packages/contrato/package.json` já encaminha `/v1/categorias` certinho para a API, e `GET /saude` deve bater direto em `:3001/saude`). Logo, `apps/web` com Prism usa `API_BASE_URL=http://127.0.0.1:4010` (sem `/v1`), e direto na API usa `http://127.0.0.1:3001/v1` (com `/v1`).
> 2. **Cookies `__Host-`:** a API não mexe nesses cookies (só mascara nos logs), e no Chromium `http://127.0.0.1:3000` / `http://localhost:3000` aceita `__Host-` + `Secure` com `next start` (`NODE_ENV=production`). Só precisamos garantir no futuro job `web-e2e` (T15a) que `NODE_ENV=test` fique restrito ao processo da API (sem vazar pro Next) e que `APP_BASE_URL` da API e do `apps/web` usem o mesmo host (`127.0.0.1` ou `localhost`) para não perder `__Host-` em redirect.
>
> **Preciso só do teu ok em 2 pontos:**
> 1. Concorda com essa convenção de `/v1` (inclusive adicionarmos opcionalmente `"proxy:stub"` em `packages/contrato/package.json` apontando para `http://127.0.0.1:4011/v1`)?
> 2. Topa manter a assimetria `apps/api` (`NODE_ENV=test`) × `apps/web` (`NODE_ENV=production` no `next start`) + `APP_BASE_URL` alinhada no futuro PR da T15a?
