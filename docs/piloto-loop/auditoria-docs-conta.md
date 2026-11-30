# Auditoria de Aderência à Documentação — Marco 1 Front-end: Área Conta (`MT-01` a `MT-09`)

> **Escopo:** Auditoria somente de leitura das micro-tarefas `MT-01` a `MT-09` (`M1-FE-01` a `M1-FE-04`: camada BFF, cookies, erros RFC 9457, proxy/sessão, `/cadastro`, `/verificar-email`, `/recuperar-senha`, `/conta` e `/enderecos`) em `apps/web/`, comparadas contra `docs/piloto-loop/baseline-marco1.md`, `docs/`, `DESIGN.md`, `docs/prototipos/_base.html`, `packages/contrato/openapi.yaml` e `.claude/skills/frontend-web/references/`.
> **Commits auditados:** `08a27ce`, `a3456fe`, `a959ac1` (base `M1-FE-01`/`02`), `4400a13` (`MT-01`), `7624d10` (`MT-02`), `5e3fd5d` (`MT-03`), `2c03f76` (`MT-04`), `42e903f` (`MT-05`), `8df27ad` (`MT-06`), `be11457` (`MT-07`), `d290a1a` (`MT-08`), `29c3b1f` + `8248f90` (`MT-09`).

---

## Resumo Executivo

Foram avaliados **90 vínculos/regras** nas 9 micro-tarefas da área Conta (`MT-01` a `MT-09`): **49 CONFORME**, **4 DIVERGENTE**, **15 PARCIAL**, **7 NAO VERIFICAVEL** (regras de back-end/API real ou execução concorrente) e **15 NAO APLICAVEL** (dos quais **11** resultam diretamente de IDs trocados, invertidos ou removidos na tabela de vínculos de `docs/piloto-loop/baseline-marco1.md`).

**Veredito curto — os agentes seguiram a documentação?** **Sim, em alto grau no que foi pedido em cada micro-tarefa**, mas frequentemente seguiram o resumo do `baseline-marco1.md` e o contrato OpenAPI mais do que as especificações transversais de `docs/frontend.md` e `docs/casos-de-uso/02-conta.md`. Os achados mais graves de código são: (1) ausência de renovação reativa em `401` dentro de Server Actions (`docs/frontend.md` §5.2); (2) `/login` ignora `?redefinida=1` vindo de `/recuperar-senha`, e `/conta` não exibe aviso de e-mail não verificado pós-cadastro nem link para `/enderecos`; (3) `/conta` fixa senha mínima em 8 caracteres mesmo para `ADMINISTRADOR`/`OPERADOR_LOGISTICO` (que exigem 12 pela `RN-CON-03`); e (4) falta `loading.tsx` em `/conta` e `/enderecos`, `revalidatePath` em duas Actions e o controle de `consentimentoMarketing` (`UC-CON-07 2b`). Já a documentação apresenta problemas sérios para agentes: `UC-CON-06` e `UC-CON-07` estão invertidos em `MT-06..09`, várias RNs apontam para regras erradas (`RN-CON-06/07` no lugar de `RN-CON-11`, `RN-CON-08` no lugar de `RN-FRT-06`), os catálogos `API-*`/`AUTH-*`/`FORM-*` só existem em `.claude/skills/` (não em `docs/`) e não há protótipos HTML dedicados para as telas de Conta.

---

## Auditoria por Micro-Tarefa

### `MT-01` (`M1-FE-01`) — Camada BFF, Cookies e Erros RFC 9457 (`4400a13`, base `08a27ce`/`a959ac1`)

| MT | ID da regra | O que a regra pede (curto) | Status | Evidência código | Evidência doc |
|---|---|---|---|---|---|
| MT-01 | `API-01` | Camada de serviço `lib/<recurso>.ts` com uma função por operação | PARCIAL | `apps/web/lib/auth.ts:29-74` (3 ops); não existem `lib/conta.ts` nem `lib/enderecos.ts` — `cadastro`, `verificar-email`, `recuperar-senha`, `conta` e `enderecos` chamam `requisitarApi` direto nas `actions.ts`/`page.tsx` | `.claude/skills/frontend-web/references/dados-api/camada-servico.md:3`; `docs/frontend.md:78` |
| MT-01 | `API-02`, `API-03` | Checar resposta no cliente HTTP único e converter RFC 9457 em `ApiError` | CONFORME | `apps/web/lib/api.ts:179-237,306-308`; `apps/web/lib/api-error.ts:19-45`; `apps/web/__tests__/api.test.ts:359-495` | `.claude/skills/frontend-web/references/dados-api/cliente-http.md:37,52`; `docs/frontend.md:579` |
| MT-01 | `API-04` | Validar resposta da API com Zod após abrir o envelope | PARCIAL | Validado em `apps/web/lib/auth.ts:5-24,44,58`, `apps/web/lib/dal.ts:31`, `apps/web/app/(cliente)/enderecos/page.tsx:12-17,26` e `actions.ts:18,50,71`; sem parse Zod em `apps/web/app/(auth)/verificar-email/actions.ts:16,28` | `.claude/skills/frontend-web/references/dados-api/camada-servico.md:16-18`; `docs/frontend.md:78` |
| MT-01 | `API-05`, `API-15` | Buscar dados em Server Components, sem `useEffect`/busca no cliente | CONFORME | `apps/web/lib/dal.ts:19-32`; `apps/web/app/(cliente)/conta/page.tsx:9-10`; `apps/web/app/(cliente)/enderecos/page.tsx:19-27` | `.claude/skills/frontend-web/references/dados-api/leitura-e-cache.md:3,42` |
| MT-01 | `API-06` | Cache explícito obrigatório em todo `fetch` | CONFORME | `apps/web/lib/api.ts:36-44` (`PoliticaCacheFetch` torna omissão erro de tipo); `apps/web/lib/dal.ts:27` (`cache: 'no-store'`); `apps/web/__tests__/dal.test.ts:59-74` | `.claude/skills/frontend-web/references/dados-api/leitura-e-cache.md:20`; `docs/frontend.md:668` |
| MT-01 | `API-07` | `Promise.all` para buscas independentes | NAO APLICAVEL | Páginas da área Conta fazem no máximo 1 leitura de dados própria além da DAL | `.claude/skills/frontend-web/references/dados-api/leitura-e-cache.md:28` |
| MT-01 | `API-08` | Endereço da API apenas em env de servidor, proibindo `NEXT_PUBLIC_` | CONFORME | `apps/web/lib/env.ts:2,33-35,48-57` (valida `API_BASE_URL` e falha se `NEXT_PUBLIC_API_URL` existir) | `.claude/skills/frontend-web/references/dados-api/cliente-http.md:79` |
| MT-01 | `API-09`, `API-10`, `API-11` | Quatro estados de tela, `loading.tsx`/`Suspense` e `error.tsx` com `retry()` | PARCIAL | `apps/web/app/error.tsx:7-60` (global com `retry()`); porém `/conta` e `/enderecos` não têm `loading.tsx` nem `error.tsx` próprios e não há `components/EstadoVazio.tsx` | `.claude/skills/frontend-web/references/dados-api/estados-da-tela.md:3-32`; `docs/frontend.md:206,228,231`; `DESIGN.md:948-957` |
| MT-01 | `API-12` | Destino determinístico por status HTTP (401/403/404/429/5xx) | CONFORME | `apps/web/lib/tratar-erro.ts:10-27`; `apps/web/lib/erros-api.ts:240-290`; `apps/web/__tests__/tratar-erro.test.ts:33-67` | `.claude/skills/frontend-web/references/dados-api/erros.md:3`; `docs/frontend.md:581-594` |
| MT-01 | `API-13` | Mensagem humana na UI; detalhe técnico só no log do servidor | PARCIAL | UI oculta detalhes técnicos (`apps/web/lib/erros-api.ts:241,248-250`, `apps/web/app/error.tsx:33-36`); porém nenhuma Server Action de `(auth)`/`(cliente)` faz `console.error` com `correlationId` em erro de API | `.claude/skills/frontend-web/references/dados-api/erros.md:36`; `docs/frontend.md:421,579,594` |
| MT-01 | `API-14` | Escrita com método HTTP certo, JSON e revalidação pós-mutação | PARCIAL | Métodos/JSON corretos e `revalidatePath` presente em `conta/actions.ts:37` e `enderecos/actions.ts:36-37,78`; ausente em `verificar-email/actions.ts:12-23` e `conta/actions.ts:45-70` | `.claude/skills/frontend-web/references/dados-api/camada-servico.md:52`; `docs/frontend.md:458,464` |
| MT-01 | `API-16` | Montar URLs da API com `new URL` a partir de `API_URL` | PARCIAL | `apps/web/lib/api.ts:244-248` usa concatenação `${normalizarBaseUrl(env.API_BASE_URL)}${montarCaminho(...)}` (embora `env.ts:14` valide `API_BASE_URL` com `new URL` e `montarCaminho:69-108` bloqueie `//`, `..`, `\`, `?`, `#`, `%`) | `.claude/skills/frontend-web/references/dados-api/cliente-http.md:86` |
| MT-01 | `API-17` | Cliente HTTP único em `lib/api.ts` (`server-only`) | CONFORME | `apps/web/lib/api.ts:1-2,322-353` | `.claude/skills/frontend-web/references/dados-api/cliente-http.md:3` |
| MT-01 | `API-18` | Código estável da API mapeado em um único lugar para erro de campo ou geral | CONFORME | `apps/web/lib/erros-api.ts:31-290` (63 códigos exatos do contrato, incluindo correção `503 SERVICO_CEP_INDISPONIVEL` na linha 247); `apps/web/__tests__/erros-api.test.ts:23-76` | `.claude/skills/frontend-web/references/dados-api/erros.md:52`; `docs/frontend.md:596-662` |
| MT-01 | `API-19` | Paginação `page`/`size` conforme contrato | NAO APLICAVEL | Rotas de Conta não têm listagens paginadas (`/enderecos` tem teto fixo de 5 itens) | `.claude/skills/frontend-web/references/dados-api/camada-servico.md:37` |
| MT-01 | `AUTH-01,04,06..10,12..14` | Separação proxy otimista, DAL com `cache()`, `/acesso-negado`, escopo por papel, login/logout em Action, token só no servidor, `/sessao-expirada` | CONFORME | `apps/web/proxy.ts:1,56-99`; `apps/web/lib/dal.ts:1-62`; `apps/web/lib/sair.ts:1-25`; `apps/web/app/sessao-expirada/route.ts:1-13`; `apps/web/app/acesso-negado/page.tsx:1-20`; `apps/web/__tests__/dal.test.ts:59-140` | `.claude/skills/frontend-web/references/auth-sessao/*`; `docs/frontend.md:77-79,262-295` |
| MT-01 | `AUTH-02`, `D-03`, `ADR-0002`, `RNF-SEG-11` | Cookies `__Host-`, `HttpOnly`, `Secure`, `SameSite=Lax`, `Path=/`, sem `Domain`, prefixo `dev_` só em HTTP local não-prod, zero token no navegador | CONFORME | `apps/web/lib/cookie.ts:21-65`; `apps/web/__tests__/cookie.test.ts:15-86`; `apps/web/lib/api.ts:2`; `apps/web/lib/auth.ts:1` | `docs/decisoes.md:11`; `docs/adr/0002-next-como-bff-com-cookie.md:1-3`; `docs/requisitos/nao-funcionais.md:144`; `docs/frontend.md:262-276` |
| MT-01 | `AUTH-03`, `AUTH-11` | IDs citados no intervalo `AUTH-01..14` | NAO APLICAVEL | — (regras removidas da skill, ainda citadas no range do baseline) | `.claude/skills/frontend-web/references/removidas.md:5-9`; `docs/piloto-loop/baseline-marco1.md:44` |
| MT-01 | `AUTH-05` | Toda Server Action privada confere sessão/papel antes de agir | PARCIAL | `conta/actions.ts:20,46` e `enderecos/actions.ts:21,45,60` chamam `verificarSessao`/`exigirPapel`; `apps/web/app/(auth)/verificar-email/actions.ts:24-26` (`reenviarVerificacao`) só verifica presença do cookie `acesso` via `lerCookie` | `.claude/skills/frontend-web/references/auth-sessao/verificacao.md:54`; `docs/frontend.md:419` |
| MT-01 | `D-02`, `ADR-0010`, `frontend.md §5.2` | Sessão 15 min / 7 dias + renovação proativa no proxy + renovação reativa em `401` dentro de Server Actions | DIVERGENTE | `Max-Age` 900s/604800s (`lib/cookie.ts:21`) e renovação proativa (`proxy.ts:28-40,63-97`) estão implementados; porém **não existe renovação reativa** em `401` dentro das Server Actions (`renovarSessao` só é chamada em `proxy.ts:65` e `lib/sair.ts:16`; Actions redirecionam direto a `/sessao-expirada`) | `docs/decisoes.md:10`; `docs/adr/0010-senha-e-sessao.md:5`; `docs/frontend.md:283-287,586,604` |
| MT-01 | `D-48`, `D-49` | Janela de 10 s na renovação concorrente e checagem de `sessao_id` a cada requisição | NAO VERIFICAVEL | Implementação da janela de 10 s e conferência de `sessao_id` no banco ficam na API NestJS (`apps/api`); no BFF apenas encaminha Bearer e trata `401 SESSAO_REVOGADA` (`lib/tratar-erro.ts:14-17`) | `docs/decisoes.md:73-74`; `docs/adr/0010-senha-e-sessao.md:5` |
| MT-01 | `RNF-COM-02` | Erro RFC 9457 (`application/problem+json`, `type`, `title`, `status`, `detail`, `correlationId`, `erros[]`) | CONFORME | Consumo no cliente BFF em `apps/web/lib/api.ts:179-237` e `apps/web/lib/api-error.ts:19-41`, coberto em `apps/web/__tests__/api.test.ts:359-494` (emissão na API real é back-end) | `docs/requisitos/nao-funcionais.md:77`; `docs/contrato/dtos.md:436-441,533` |

---

### `MT-02` (`M1-FE-02`) — Proxy de Sessão, Renovação Proativa e Redirecionamentos (`7624d10`, base `08a27ce`/`a3456fe`)

| MT | ID da regra | O que a regra pede (curto) | Status | Evidência código | Evidência doc |
|---|---|---|---|---|---|
| MT-02 | `UC-CON-03` | Login com cookies, mensagem genérica em 401, troca obrigatória, renovação transparente, união de carrinho e redirecionamento por papel | PARCIAL | Login, cookies, troca obrigatória e renovação proativa funcionam e têm E2E (`apps/web/e2e/sessao-fluxos.spec.ts:51-184`, `login/actions.ts:8-24`); porém `login/actions.ts:20-23` envia todos os papéis para `/conta` (`lib/schemas/auth.ts:48-64`) em vez de redirecionar por papel (`/` Cliente, `/admin` Admin, `/operacao` Operador — Marcos 2/3), não chama `POST /v1/carrinho/uniao` (Marco 2), e `/login` não tem links para `/cadastro` nem `/recuperar-senha` | `docs/casos-de-uso/02-conta.md:101-125`; `docs/frontend.md:455` |
| MT-02 | `UC-CON-05` | Sair revoga token na API, apaga cookie mesmo se API falhar e leva à `/` | CONFORME | `apps/web/lib/sair.ts:8-25` (`try/finally` apaga cookies e redireciona para `/`); `apps/web/e2e/sessao-fluxos.spec.ts:130-140` | `docs/casos-de-uso/02-conta.md:199-216` |
| MT-02 | `RN-CON-05`, `D-51` | Conta interna com senha temporária (incl. 1º Admin do seed) obriga troca de senha antes de qualquer outra tela | CONFORME | `apps/web/lib/dal.ts:43-44`; `apps/web/app/(auth)/login/actions.ts:21-22`; `apps/web/app/(auth)/trocar-senha-obrigatoria/actions.ts:14-43`; `apps/web/e2e/sessao-fluxos.spec.ts:161-184` | `docs/regras-de-negocio.md:167`; `docs/decisoes.md:76`; `docs/frontend.md:294` |
| MT-02 | `RN-CON-09` | Logout encerra a sessão atual | CONFORME | `apps/web/lib/sair.ts:17,22` chama `POST /v1/auth/logout` e limpa cookies; revogação efetiva no banco é responsabilidade da API | `docs/regras-de-negocio.md:171` |
| MT-02 | `AUTH-01` | `proxy.ts` faz checagem otimista de cookie e renovação proativa entregando novo cookie à DAL na mesma renderização | CONFORME | `apps/web/proxy.ts:56-98`; `apps/web/e2e/sessao-fluxos.spec.ts:108-128` | `.claude/skills/frontend-web/references/auth-sessao/verificacao.md:3`; `docs/frontend.md:283-286` |
| MT-02 | `AUTH-06` | `403` redireciona para `/acesso-negado` (sem `experimental.authInterrupts`) | CONFORME | `apps/web/lib/dal.ts:59-60`; `apps/web/app/acesso-negado/page.tsx:1-20`; `apps/web/e2e/sessao-fluxos.spec.ts:142-159`; `apps/web/next.config.ts:36-57` | `.claude/skills/frontend-web/references/auth-sessao/permissoes.md:3`; `docs/frontend.md:293` |
| MT-02 | `AUTH-09` | `sair()` via Server Action que apaga cookies e redireciona | CONFORME | `apps/web/lib/sair.ts:1,8-25`; `apps/web/e2e/sessao-fluxos.spec.ts:130-140` | `.claude/skills/frontend-web/references/auth-sessao/sessao-e-login.md:50`; `docs/frontend.md:277` |
| MT-02 | `AUTH-13` | `/sessao-expirada` limpa cookies, sanitiza open redirect no `retorno` e redireciona 303 para `/login?expirou=1&retorno=...` | CONFORME | `apps/web/app/sessao-expirada/route.ts:5-13`; `apps/web/lib/retorno.ts:24-75`; `apps/web/e2e/sessao-fluxos.spec.ts:66-106` | `.claude/skills/frontend-web/references/auth-sessao/sessao-e-login.md:67`; `docs/frontend.md:292` |
| MT-02 | `D-48` | Janela de 10 s na renovação concorrente | NAO VERIFICAVEL | `apps/web/e2e/sessao-fluxos.spec.ts:108-128` testa renovação proativa sequencial contra o stub, não corrida concorrente com janela de 10 s na API real | `docs/decisoes.md:73`; `docs/frontend.md:285` |
| MT-02 | `RNF-SEG-11` | Cookies `HttpOnly`, `SameSite=Lax`, sem exposição de token no JS (`__Host-`/`Secure` em HTTPS) | CONFORME | `apps/web/e2e/sessao-fluxos.spec.ts:61-63` valida `httpOnly` em E2E local e `apps/web/__tests__/cookie.test.ts:15-41` valida `__Host-`, `Secure`, `SameSite=Lax`, `Path=/` e ausência de `Domain` em produção | `docs/requisitos/nao-funcionais.md:144` |
| MT-02 | `RNF-SEG-12` | Mutações BFF conferem `Origin` vs `Host` (`403` em origem externa) e Actions revalidam sessão/papel | PARCIAL | Server Actions contam com a checagem nativa de `Origin` do Next.js (`docs/frontend.md:79`), mas `apps/web/e2e/sessao-fluxos.spec.ts` não tem teste enviando `Origin: https://evil.example` verificando `403` conforme o critério de verificação da `RNF-SEG-12` | `docs/requisitos/nao-funcionais.md:145`; `docs/frontend.md:79` |

---

### `MT-03` (`M1-FE-03`) — Página `/cadastro` (`5e3fd5d`)

| MT | ID da regra | O que a regra pede (curto) | Status | Evidência código | Evidência doc |
|---|---|---|---|---|---|
| MT-03 | `UC-CON-01` | Cadastro com nome/CPF/e-mail/telefone/senha/marketing, erro genérico com link recuperar senha, abre sessão, une carrinho e mostra aviso para confirmar e-mail | PARCIAL | Campos, validação, erro genérico com link `/recuperar-senha` (`cadastro/formulario.tsx:54-59`) e gravação de sessão (`cadastro/actions.ts:25`) OK; **falta** o aviso pós-cadastro pedindo confirmação de e-mail (passo 7), pois redireciona para `/conta` (`actions.ts:31`) e `conta/page.tsx:9-49` não exibe aviso quando `!usuario.emailVerificado` (união de carrinho é Marco 2) | `docs/casos-de-uso/02-conta.md:7-32` |
| MT-03 | `RN-CON-01` | Cada Usuário tem exatamente um papel (cadastro cria `CLIENTE`) | NAO VERIFICAVEL | Atribuição do papel `CLIENTE` ocorre na API `POST /v1/auth/cadastro`; o front corretamente não envia campo `papel` (`apps/web/lib/schemas/auth.ts:39-46`) | `docs/regras-de-negocio.md:163` |
| MT-03 | `RN-CON-02` | Nome (2–120), CPF com dígitos verificadores válidos, e-mail (≤254), telefone (10–11 dígitos), senha | CONFORME | `apps/web/lib/schemas/auth.ts:28-46`; `apps/web/app/(auth)/cadastro/formulario.tsx:17-23` (unicidade de CPF/e-mail é garantida pela API) | `docs/regras-de-negocio.md:164`; `docs/contrato/dtos.md:137-145` |
| MT-03 | `RN-CON-03`, `RNF-SEG-08` | Senha 8–64 chars em Unicode NFC, sem regra de composição, trata lista de vazadas | CONFORME | `apps/web/lib/schemas/auth.ts:44` (`.normalize('NFC')`, `min(8).max(64)`, sem regex de composição); `apps/web/lib/erros-api.ts:256-263` mapeia `SENHA_VAZADA` ao campo `senha` (checagem na lista ocorre na API) | `docs/regras-de-negocio.md:165`; `docs/requisitos/nao-funcionais.md:141` |
| MT-03 | `RN-CON-04` | Cliente precisa verificar o e-mail antes do primeiro Pedido | NAO APLICAVEL | Bloqueio pertence ao fluxo de Pedido/Checkout (Marco 2); no cadastro apenas dispara o aviso de confirmação (`UC-CON-01` passo 7) | `docs/regras-de-negocio.md:166` |
| MT-03 | `RN-LEG-06` | Consentimento de marketing opcional e desmarcado por padrão | CONFORME | `apps/web/lib/schemas/auth.ts:45` (`default(false)`); `apps/web/app/(auth)/cadastro/formulario.tsx:31,72-75` | `docs/regras-de-negocio.md:195`; `docs/requisitos/nao-funcionais.md:103` |
| MT-03 | `FORM-01..19` | RHF + `zodResolver`, schema em `lib/schemas/`, `defaultValues`, `mode: 'onBlur'`, `handleSubmit`, `noValidate`, desabilitado só durante envio, a11y de campo, `safeParse`, `z.flattenError` | CONFORME | `apps/web/app/(auth)/cadastro/formulario.tsx:28-78`; `apps/web/app/(auth)/cadastro/actions.ts:15-16` (detalhes menores: `reValidateMode` usa o padrão `'onChange'` do RHF sem declarar explicitamente, e erro geral usa `useState` em vez de `setError('root')`) | `.claude/skills/frontend-web/references/formularios/*`; `docs/frontend.md:406-424` |
| MT-03 | `RNF-INT-04` | Mensagens de erro citam o campo e como corrigir | CONFORME | `apps/web/lib/schemas/auth.ts:38-44` (ex.: `"Informe um telefone com DDD (10 ou 11 dígitos)."`, `"A senha deve ter entre 8 e 64 caracteres."`) | `docs/requisitos/nao-funcionais.md:92` |
| MT-03 | `RNF-INT-05` | Validação ao sair do campo (`onBlur`) e erro do servidor preserva valores digitados | CONFORME | `apps/web/app/(auth)/cadastro/formulario.tsx:30,34-50` (não reseta o formulário em erro — ver contradição na doc com `UC-CON-01 4a`) | `docs/requisitos/nao-funcionais.md:93` |
| MT-03 | `RNF-INT-06` | `<label>` associado, `inputMode="numeric"` (CPF/telefone) e `autoComplete` semântico | CONFORME | `apps/web/app/(auth)/cadastro/formulario.tsx:18-22,65-66` | `docs/requisitos/nao-funcionais.md:94` |
| MT-03 | `DESIGN.md` + `_base.html` | Tokens visuais, `main#conteudo`, `Volt Eletrônicos`, `code`, `tap`, metadados | PARCIAL | Tokens, card hairline, `.code` no CPF, `.tap` no checkbox e branding `"Volt Eletrônicos"` seguem `_base.html:12-59`; porém `cadastro/page.tsx` não exporta `metadata` nem usa cabeçalho/rodapé de `_base.html` (segue o layout minimalista adotado em `/login`) | `DESIGN.md:936,959-968`; `docs/prototipos/_base.html:16-66` |

---

### `MT-04` (`M1-FE-03`) — Página `/verificar-email` (`2c03f76`)

| MT | ID da regra | O que a regra pede (curto) | Status | Evidência código | Evidência doc |
|---|---|---|---|---|---|
| MT-04 | `UC-CON-02` | Confirmar token, tratar `410` (expirado/usado) oferecendo novo envio, tratar `409` (já verificado), reenvio com cooldown 60s e revalidação | PARCIAL | `verificar-email/page.tsx:7-17`, `formulario.tsx:13-76`, `actions.ts:12-35` cobrem token, `410`, `409`, `?pendente=1` e cooldown 60s; **falta** `revalidatePath('/conta')` e `revalidatePath('/checkout')` após confirmar (`docs/frontend.md:458`), e `reenviarVerificacao()` não passa por `verificarSessao()` (`AUTH-05`); retorno ao Carrinho é Marco 2 | `docs/casos-de-uso/02-conta.md:57-78`; `docs/frontend.md:458-459` |
| MT-04 | `RN-CON-06` *(vínculo errado)* | Contas nunca são excluídas fisicamente; desativação de contas internas | NAO APLICAVEL | — (**Erro de vínculo em `baseline-marco1.md:80`**: citou `RN-CON-06` no lugar de `RN-CON-11`) | `docs/regras-de-negocio.md:168`; `docs/piloto-loop/baseline-marco1.md:80` |
| MT-04 | `RN-CON-07` *(vínculo errado)* | Admin não desativa própria conta; manter ao menos 1 Admin ativo | NAO APLICAVEL | — (**Erro de vínculo em `baseline-marco1.md:80`**: citou `RN-CON-07` no lugar de `RN-CON-11`) | `docs/regras-de-negocio.md:169`; `docs/piloto-loop/baseline-marco1.md:80` |
| MT-04 | `RN-CON-11` *(regra real)* | Link vale 24h e 1 vez; novo envio no máx. 1x a cada 60s | CONFORME | `apps/web/app/(auth)/verificar-email/formulario.tsx:13,22,25-29,39-50,74-75` (cooldown 60s, bloqueio via `useRef`, `aria-live="polite"`) e `actions.ts:33` (respeita `Retry-After`); validade de 24h/uso único é da API | `docs/regras-de-negocio.md:173`; `docs/casos-de-uso/02-conta.md:78` |
| MT-04 | `FORM-01..19` | RHF + `zodResolver`, `lib/schemas/auth.ts:74`, `mode: 'onBlur'`, `noValidate`, `isSubmitting`, `aria-invalid`, `safeParse`, `z.flattenError`, `setError('root')` | CONFORME | `apps/web/app/(auth)/verificar-email/formulario.tsx:23-70`; `apps/web/app/(auth)/verificar-email/actions.ts:13-14`; `apps/web/lib/schemas/auth.ts:74` | `.claude/skills/frontend-web/references/formularios/*`; `docs/frontend.md:406-424` |
| MT-04 | `RNF-INT-15` | Zero padrões enganosos / zero checkboxes pré-marcadas | CONFORME | Fluxo transparente, sem checkboxes pré-marcadas (`apps/web/app/(auth)/verificar-email/formulario.tsx:51-78`) | `docs/requisitos/nao-funcionais.md:103` |
| MT-04 | `DESIGN.md` + `_base.html` | Tokens (`bg-success-soft`, `bg-warning-soft`, `bg-destructive-soft`, `.num`, `.code`, `.tap`), `metadata` | CONFORME | `apps/web/app/(auth)/verificar-email/page.tsx:6-22` e `formulario.tsx:53-75` (detalhe menor: `metadata.title` inclui `"— Volt Eletrônicos"` e será concatenado com `\| Loja de Eletrônicos` pelo template de `app/layout.tsx:26`) | `DESIGN.md:936,959-968`; `docs/prototipos/_base.html:20,45-58` |

---

### `MT-05` (`M1-FE-03`) — Página `/recuperar-senha` (`42e903f`)

| MT | ID da regra | O que a regra pede (curto) | Status | Evidência código | Evidência doc |
|---|---|---|---|---|---|
| MT-05 | `UC-CON-04` | Solicitação com resposta neutra + redefinição com token e senha 2x + erro de token com link para novo pedido + levar ao login com confirmação | DIVERGENTE | `recuperar-senha/formulario.tsx:24-85` e `actions.ts:11-41` implementam ambas as etapas e redirecionam para `/login?redefinida=1` (`actions.ts:40`); porém `apps/web/app/(auth)/login/page.tsx:8-27` **ignora** `?redefinida=1` e não mostra nenhuma confirmação ao usuário (quebrando o passo 6); além disso, `actions.ts:21-24` exibe erro visível em `429` em vez de manter resposta neutra caso a API retorne 429 | `docs/casos-de-uso/02-conta.md:152-175`; `docs/frontend.md:461` |
| MT-05 | `RN-CON-10` *(vínculo errado)* | Bloqueio por 15 min após 5 tentativas de login erradas | NAO APLICAVEL | — (**Erro de vínculo em `baseline-marco1.md:90`**: pertence ao login/`UC-CON-03`, não à recuperação) | `docs/regras-de-negocio.md:172`; `docs/piloto-loop/baseline-marco1.md:90` |
| MT-05 | `RN-CON-11` *(vínculo errado)* | Link de verificação de e-mail (24h, cooldown 60s) | NAO APLICAVEL | — (**Erro de vínculo em `baseline-marco1.md:90`**: pertence à verificação/`UC-CON-02`) | `docs/regras-de-negocio.md:173`; `docs/piloto-loop/baseline-marco1.md:90` |
| MT-05 | `RN-CON-12` | Link de recuperação vale 30 min, 1 vez, máx. 3 links/15 min, invalida outros links abertos | NAO VERIFICAVEL | Validade de 30 min, rate limit e invalidação de links são regras da API; no front, `actions.ts:36` e `formulario.tsx:74-78` tratam `410 TOKEN_EXPIRADO_OU_USADO` com link `"Solicitar novo link"` | `docs/regras-de-negocio.md:174` |
| MT-05 | `RN-CON-13`, `RNF-SEG-13` | Resposta neutra sem revelar conta, `Referrer-Policy: no-referrer`, encerrar sessões após troca | CONFORME | `apps/web/app/(auth)/recuperar-senha/actions.ts:11,20,34` (resposta neutra + `apagarSessao`); `apps/web/next.config.ts:54` e `recuperar-senha/page.tsx:6` (`Referrer-Policy: no-referrer`); diferença de tempo ≤50 ms e revogação no banco dependem da API real | `docs/regras-de-negocio.md:175`; `docs/requisitos/nao-funcionais.md:146` |
| MT-05 | `FORM-01..19` | RHF + `zodResolver`, `lib/schemas/auth.ts:66-73` (NFC, `.refine` com `path`, `z.email()`), `mode: 'onBlur'`, `noValidate`, `safeParse`, `z.flattenError` | CONFORME | `apps/web/lib/schemas/auth.ts:66-73`; `apps/web/app/(auth)/recuperar-senha/formulario.tsx:13-85`; `actions.ts:16-17,27-30` (detalhe menor: erro geral em `useState` vs `setError('root')`) | `.claude/skills/frontend-web/references/formularios/*`; `docs/frontend.md:406-424` |
| MT-05 | `RNF-INT-04` | Mensagens de erro específicas explicando campo e correção | CONFORME | `apps/web/lib/schemas/auth.ts:38,67,70-73` | `docs/requisitos/nao-funcionais.md:92` |
| MT-05 | `RNF-INT-05` | Validação `onBlur` e preservação dos dados em erro | CONFORME | `apps/web/app/(auth)/recuperar-senha/formulario.tsx:28,54` (sem `reset()` em erro) | `docs/requisitos/nao-funcionais.md:93` |
| MT-05 | `RNF-INT-06` | `<label>` associado e `autoComplete` semântico (`email`, `new-password`) | CONFORME | `apps/web/app/(auth)/recuperar-senha/formulario.tsx:17-18,45,80-81` | `docs/requisitos/nao-funcionais.md:94` |
| MT-05 | `DESIGN.md` + `_base.html` | Tokens, card, alertas acessíveis, `Volt Eletrônicos` | CONFORME | `apps/web/app/(auth)/recuperar-senha/page.tsx:6-23` e `formulario.tsx:43-44,74-78` (mesma nota de duplicação do nome da loja no `<title>` com `layout.tsx:26`) | `DESIGN.md:959-968`; `docs/prototipos/_base.html:20` |

---

### `MT-06` (`M1-FE-04`) — Edição de nome e telefone em `/conta` (`8df27ad`)

| MT | ID da regra | O que a regra pede (curto) | Status | Evidência código | Evidência doc |
|---|---|---|---|---|---|
| MT-06 | `UC-CON-06` *(vínculo invertido)* | Gerenciar Endereços de Entrega | NAO APLICAVEL | — (**Erro de vínculo em `baseline-marco1.md:104`**: `UC-CON-06` e `UC-CON-07` estão invertidos; o UC correto de `/conta` é `UC-CON-07`) | `docs/casos-de-uso/02-conta.md:232`; `docs/piloto-loop/baseline-marco1.md:104` |
| MT-06 | `UC-CON-07` *(UC real de `/conta`)* | Alterar nome, telefone e consentimento de marketing; e-mail e CPF bloqueados para edição | PARCIAL | `conta/page.tsx:10-35`, `perfil-form.tsx:12-62`, `conta/actions.ts:19-39` editam nome e telefone, chamam `revalidatePath('/conta')` e mantêm e-mail/CPF não editáveis (ext. `2a`); **falta** o controle de `consentimentoMarketing` (ext. `2b` + `RN-LEG-06` + `PATCH /v1/conta` em `dtos.md:179`), também omitido do texto de escopo de `baseline-marco1.md:105`; e `/conta` não possui link para `/enderecos` nem aviso de e-mail pendente | `docs/casos-de-uso/02-conta.md:290-314`; `docs/contrato/dtos.md:174-179` |
| MT-06 | `RN-CON-08` | Cliente só vê e altera os próprios dados | CONFORME | `conta/page.tsx:10` e `conta/actions.ts:20` chamam `verificarSessao()` e consultam/atualizam `/conta` sem ID de usuário (posse real garantida pela API via JWT) | `docs/regras-de-negocio.md:170` |
| MT-06 | `D-33` | Dados cadastrais: nome (2–120) e telefone (10–11 dígitos com DDD) | CONFORME | `apps/web/lib/schemas/conta.ts:3-10`; `apps/web/app/(cliente)/conta/perfil-form.tsx:41-58` | `docs/decisoes.md:51`; `docs/contrato/dtos.md:174-178` |
| MT-06 | `RNF-CON-10` *(vínculo errado)* | Falta do ViaCEP não impede cadastro de Endereço | NAO APLICAVEL | — (**Erro de vínculo em `baseline-marco1.md:104`**: `RNF-CON-10` é exclusiva de CEP/Endereços na `MT-09`) | `docs/requisitos/nao-funcionais.md:122`; `docs/piloto-loop/baseline-marco1.md:104` |
| MT-06 | `RNF-SEG-01` | Rotas conferem se recurso pertence ao Cliente autenticado (A × B → 403/404) | NAO VERIFICAVEL | Isolamento entre Clientes A e B é validado na API real; no front a rota `/conta` não aceita ID externo | `docs/requisitos/nao-funcionais.md:134` |
| MT-06 | `DESIGN.md` + `_base.html` | Tokens, `CabecalhoVitrine`, `inputMode="numeric"`, `autoComplete`, estados de tela (`loading.tsx`) | PARCIAL | `perfil-form.tsx:35-60` segue tokens, `inputMode="numeric"`, `autoComplete="name"`/`tel-national` e `role="alert"`/`status`; porém falta `loading.tsx` em `apps/web/app/(cliente)/conta/` (`docs/frontend.md:231`, `DESIGN.md:954`) e `conta/page.tsx` não exporta `metadata` | `DESIGN.md:954,959-968`; `docs/frontend.md:231` |

---

### `MT-07` (`M1-FE-04`) — Alteração de senha em `/conta` mantendo sessão (`be11457`)

| MT | ID da regra | O que a regra pede (curto) | Status | Evidência código | Evidência doc |
|---|---|---|---|---|---|
| MT-07 | `UC-CON-06` *(vínculo invertido)* | Gerenciar Endereços de Entrega | NAO APLICAVEL | — (**Erro de vínculo em `baseline-marco1.md:114`**: invertido com `UC-CON-07`) | `docs/casos-de-uso/02-conta.md:232`; `docs/piloto-loop/baseline-marco1.md:114` |
| MT-07 | `UC-CON-07` + `RN-CON-03` *(UC real)* | Trocar senha (atual + nova 2x) para qualquer Usuário logado: 8–64 chars para Cliente e **12–64** para Administrador/Operador Logístico | DIVERGENTE | `conta/page.tsx:10` libera `/conta` para qualquer papel via `verificarSessao()`, mas `apps/web/lib/schemas/conta.ts:12-17` e `apps/web/app/(cliente)/conta/senha-form.tsx:57` validam e orientam mínimo fixo de **8** caracteres para todos, ignorando o mínimo de **12** caracteres para contas internas (`RN-CON-03`/`RNF-SEG-08`); no restante (senha atual, NFC, `CREDENCIAIS_INVALIDAS` em `senhaAtual`, `SENHA_VAZADA` em `novaSenha`) está correto | `docs/casos-de-uso/02-conta.md:3,290-314`; `docs/regras-de-negocio.md:165`; `docs/requisitos/nao-funcionais.md:141` |
| MT-07 | `RN-CON-09` | Troca de senha mantém a sessão atual e encerra as outras | CONFORME | `apps/web/app/(cliente)/conta/actions.ts:45-70` mantém a sessão no BFF; encerramento das demais sessões no banco é da API real | `docs/regras-de-negocio.md:171` |
| MT-07 | `D-41` | Troca de senha não derruba a sessão atual (nem chama `sair()` ou redireciona a `/login`), propagando renovação se devolvida | CONFORME | `apps/web/app/(cliente)/conta/actions.ts:53-69` (não chama `sair()`/`redirect('/login')`, grava novos cookies se API retornar `accessToken`/`refreshToken`, e na linha 62 trata `401 CREDENCIAIS_INVALIDAS` sem redirecionar para `/sessao-expirada`); detalhe menor: não chama `revalidatePath('/conta')` (`docs/frontend.md:464`) | `docs/decisoes.md:66`; `docs/frontend.md:464` |
| MT-07 | `RNF-SEG-01` | Revalidação de sessão/posse na mutação | CONFORME | `apps/web/app/(cliente)/conta/actions.ts:46` chama `verificarSessao()` na linha 1; posse na API via JWT | `docs/requisitos/nao-funcionais.md:134` |
| MT-07 | `FORM-01..19` | RHF + `zodResolver`, schema em `lib/schemas/conta.ts`, `.refine` com `path`, `mode: 'onBlur'`, `noValidate`, `safeParse`, `z.flattenError`, `setError('root')`, preservar valores em erro | CONFORME | `apps/web/lib/schemas/conta.ts:13-17`; `apps/web/app/(cliente)/conta/senha-form.tsx:28-62` (`reset()` só no `resultado.ok` linha 41, `setError('root')` linha 49); `conta/actions.ts:47-48` | `.claude/skills/frontend-web/references/formularios/*`; `docs/frontend.md:406-424` |
| MT-07 | `DESIGN.md` + `_base.html` | Tokens, `role="alert"`, `aria-live="polite"`, `autoComplete="current-password"`/`new-password` | CONFORME | `apps/web/app/(cliente)/conta/senha-form.tsx:14-26,54-59` | `DESIGN.md:959-968`; `docs/requisitos/nao-funcionais.md:94` |

---

### `MT-08` (`M1-FE-04`) — `/enderecos`: listagem (limite 5), padrão e remoção (`d290a1a`)

| MT | ID da regra | O que a regra pede (curto) | Status | Evidência código | Evidência doc |
|---|---|---|---|---|---|
| MT-08 | `UC-CON-07` *(vínculo invertido)* | Alterar dados e senha | NAO APLICAVEL | — (**Erro de vínculo em `baseline-marco1.md:124`**: invertido com `UC-CON-06`) | `docs/casos-de-uso/02-conta.md:290`; `docs/piloto-loop/baseline-marco1.md:124` |
| MT-08 | `UC-CON-06` + `RN-FRT-06` *(regras reais)* | Listar até 5 Endereços de Entrega, bloquear criação ao atingir 5, destacar padrão, trocar padrão, pedir confirmação antes de excluir e promover outro se era padrão | CONFORME | `apps/web/app/(cliente)/enderecos/page.tsx:19-38`; `lista-enderecos.tsx:10,27,37-55,60-99` (`LIMITE_ENDERECOS = 5`, bloqueio de botão + aviso, badge padrão, confirmação em 2 cliques para excluir); `enderecos/actions.ts:20-42` (`revalidatePath('/enderecos')` e `'/checkout'`) | `docs/casos-de-uso/02-conta.md:232-257`; `docs/regras-de-negocio.md:57` |
| MT-08 | `RN-CON-08` | Apenas Cliente autenticado vê e altera os próprios Endereços | CONFORME | `apps/web/app/(cliente)/enderecos/page.tsx:20` e `enderecos/actions.ts:21` exigem `exigirPapel('CLIENTE')` (posse por titular na API) | `docs/regras-de-negocio.md:170` |
| MT-08 | `RN-CON-09` *(vínculo errado)* | Revogação de sessões em logout/troca/recuperação | NAO APLICAVEL | — (**Erro de vínculo em `baseline-marco1.md:124`**: não se aplica à listagem de endereços) | `docs/regras-de-negocio.md:171`; `docs/piloto-loop/baseline-marco1.md:124` |
| MT-08 | `D-24` | ViaCEP + Região de Frete local | NAO APLICAVEL | Escopo de busca ViaCEP pertence à `MT-09` | `docs/decisoes.md:37` |
| MT-08 | `RNF-SEG-01` | Rotas de Endereço conferem posse (Cliente A × B → 403/404) | NAO VERIFICAVEL | Validação de posse sobre `enderecoId` entre Clientes A e B exige a API real | `docs/requisitos/nao-funcionais.md:134` |
| MT-08 | `DESIGN.md` + `_base.html` | Tokens, glossário `"Endereços de Entrega"`, CEP `.code` (`00000-000`), `EstadoVazio` com CTA, `loading.tsx`/`error.tsx` | PARCIAL | Glossário, `.code` no CEP (`lista-enderecos.tsx:15-18,86`), `Badge` e `MapPin size-6` seguem `DESIGN.md`; porém: (a) falta `loading.tsx` em `apps/web/app/(cliente)/enderecos/` (`docs/frontend.md:228`); (b) estado vazio (`lista-enderecos.tsx:68-72`) não usa `components/EstadoVazio.tsx` nem traz CTA dentro do card (`DESIGN.md:955`); (c) sem `metadata`; (d) nenhuma página/cabeçalho linka para `/enderecos` | `DESIGN.md:936,945,954-955`; `docs/frontend.md:228` |

---

### `MT-09` (`M1-FE-04`) — Formulário de endereço com ViaCEP e fallback `503` (`29c3b1f`, `8248f90`)

| MT | ID da regra | O que a regra pede (curto) | Status | Evidência código | Evidência doc |
|---|---|---|---|---|---|
| MT-09 | `UC-CON-07` *(vínculo invertido)* | Alterar dados e senha | NAO APLICAVEL | — (**Erro de vínculo em `baseline-marco1.md:134`**: invertido com `UC-CON-06`) | `docs/casos-de-uso/02-conta.md:290`; `docs/piloto-loop/baseline-marco1.md:134` |
| MT-09 | `UC-CON-06` *(UC real)* | Criar/editar endereço, buscar CEP via ViaCEP, preencher logradouro/bairro/cidade/UF, liberar manual em erro/não encontrado (`3a`), validar campos e UF (`5a`) | CONFORME | `apps/web/lib/schemas/endereco.ts:3-19` (todos os 10 campos e limites exatos de `dtos.md:187-199`); `endereco-form.tsx:15-93`; `enderecos/actions.ts:44-80` | `docs/casos-de-uso/02-conta.md:232-257`; `docs/contrato/dtos.md:187-199` |
| MT-09 | `RN-FRT-05` | Região de Frete calculada localmente a partir do CEP sem depender de consulta externa | NAO VERIFICAVEL | Cálculo da Região de Frete ocorre na API; o formulário permite salvar endereço manualmente sem ViaCEP, viabilizando a regra | `docs/regras-de-negocio.md:56` |
| MT-09 | `RN-FRT-06` | Até 5 Endereços de Entrega, um deles padrão | CONFORME | `lista-enderecos.tsx:27,61`, checkbox `padrao` em `endereco-form.tsx:87` e tratamento de `LIMITE_ENDERECOS_ATINGIDO` em `lib/erros-api.ts:100-102` | `docs/regras-de-negocio.md:57` |
| MT-09 | `D-24`, `RNF-CON-10` | ViaCEP via Server Action com liberação automática para edição manual em `503 SERVICO_CEP_INDISPONIVEL` (e `404`/falha) | CONFORME | `apps/web/app/(cliente)/enderecos/actions.ts:44-57` (retorna `manual: true` em `404`, `5xx`/`503` e erro de rede); `endereco-form.tsx:44-50,73` (destrava campos e exibe aviso); timeout de 3 s no ViaCEP é da API | `docs/decisoes.md:37`; `docs/requisitos/nao-funcionais.md:122`; `docs/frontend.md:662` |
| MT-09 | `docs/frontend.md:483` (op. #25) | `GET /v1/cep/{cep}` deve usar `next: { revalidate: 86400 }` (CEP público estável) | DIVERGENTE | `apps/web/app/(cliente)/enderecos/actions.ts:49` chama `/cep/{cep}` com `cache: 'no-store'` em vez de `next: { revalidate: 86400 }` | `docs/frontend.md:483` |
| MT-09 | `D-33` | Até 5 Endereços de Entrega, um padrão | CONFORME | `apps/web/lib/schemas/endereco.ts:14`; `apps/web/app/(cliente)/enderecos/lista-enderecos.tsx:10,27` | `docs/decisoes.md:51` |
| MT-09 | `DESIGN.md` + `_base.html` | CEP `.code`, `inputMode="numeric"`, `autoComplete` padronizados, banner `bg-warning-soft text-warning` em `503`, a11y de formulário | CONFORME | `apps/web/app/(cliente)/enderecos/endereco-form.tsx:73,75-87` (`postal-code`, `street-address`, `address-level2`, `address-level1`, `bg-warning-soft text-warning`; detalhe menor: usa `<select>` nativo para UF em vez de Base UI `Select` + `Controller`) | `DESIGN.md:936,967`; `docs/requisitos/nao-funcionais.md:94`; `docs/prototipos/_base.html:57-58` |

---

## Divergências que Importam

1. **Ausência de renovação reativa em `401` dentro de Server Actions (`MT-01`/`MT-06..09`)**
   - **O que há:** `renovarSessao` só existe em `apps/web/proxy.ts:65` e `apps/web/lib/sair.ts:16`. Quando o JWT expira entre o carregamento da página e o clique no botão de salvar em `/conta` ou `/enderecos`, `conta/actions.ts:31,62` e `enderecos/actions.ts:30,73` redirecionam imediatamente para `/sessao-expirada`, fazendo o usuário perder a submissão.
   - **O que deveria ser (`docs/frontend.md:287,586,604`):** em `401 NAO_AUTENTICADO` dentro de uma Server Action, o BFF deve tentar **uma** renovação com `__Host-renovacao`, atualizar os cookies e repetir a chamada original; só redirecionar para `/login?expirou=1` se a renovação falhar com `401`.

2. **Fluxos quebrados nas costuras entre telas (`/recuperar-senha` → `/login`, `/cadastro` → `/conta`, `/conta` → `/enderecos`, `/login` → `/cadastro`/`/recuperar-senha`)**
   - **O que há:**
     - `recuperar-senha/actions.ts:40` redireciona para `/login?redefinida=1`, mas `apps/web/app/(auth)/login/page.tsx:8-27` ignora `redefinida` e não exibe confirmação (`UC-CON-04` passo 6, `docs/frontend.md:461`).
     - `cadastro/actions.ts:31` redireciona para `/conta`, e `apps/web/app/(cliente)/conta/page.tsx:9-49` não exibe aviso quando `!usuario.emailVerificado` nem link para `/verificar-email` (`UC-CON-01` passo 7).
     - `login/page.tsx` não oferece links para `/cadastro` nem `/recuperar-senha`, e `conta/page.tsx` + `CabecalhoVitrine.tsx` não oferecem link para `/enderecos` (embora `/enderecos` linke de volta para `/conta`).
   - **O que deveria ser:** `/login` exibir banner positivo em `?redefinida=1` e links para `/cadastro` e `/recuperar-senha`; `/conta` exibir banner condicional quando `!usuario.emailVerificado` com link para `/verificar-email` e link de navegação para `/enderecos`.

3. **Política de senha mínima de 12 caracteres ignorada em `/conta` para contas internas (`MT-07`)**
   - **O que há:** `conta/page.tsx:10` permite `ADMINISTRADOR` e `OPERADOR_LOGISTICO` via `verificarSessao()`, mas `apps/web/lib/schemas/conta.ts:15` e `conta/senha-form.tsx:57` fixam mínimo de 8 caracteres e texto `"Use de 8 a 64 caracteres."`.
   - **O que deveria ser (`RN-CON-03`, `RNF-SEG-08`, `UC-CON-07` linha 3):** mínimo de 8 caracteres para `CLIENTE` e 12 caracteres para `ADMINISTRADOR` e `OPERADOR_LOGISTICO` (passando o papel da sessão para o formulário/validação ou diferenciando a mensagem).

4. **Consentimento de marketing ausente na edição de `/conta` (`MT-06`)**
   - **O que há:** `conta/perfil-form.tsx` e `lib/schemas/conta.ts:3-10` editam apenas `nome` e `telefone`, sem expor `consentimentoMarketing`.
   - **O que deveria ser (`UC-CON-07` ext. `2b`, `RN-LEG-06`, `docs/contrato/dtos.md:179`):** permitir que o Cliente conceda ou retire `consentimentoMarketing` a qualquer momento em `/conta` via `PATCH /v1/conta`. (Obs.: o próprio escopo de `MT-06` em `baseline-marco1.md:105` omitiu esse campo.)

5. **Falta de `loading.tsx`, `revalidatePath` incompleto e `cache: 'no-store'` na consulta de CEP (`MT-01`, `MT-04`, `MT-06..09`)**
   - **O que há:** não há `loading.tsx` em `app/(cliente)/conta/` nem `app/(cliente)/enderecos/` (`docs/frontend.md:228,231`, `DESIGN.md:954`); `verificar-email/actions.ts` não chama `revalidatePath('/conta')`/`'/checkout'` (`docs/frontend.md:458`); `enderecos/actions.ts:49` usa `cache: 'no-store'` em `GET /v1/cep/{cep}` em vez de `next: { revalidate: 86400 }` (`docs/frontend.md:483`); e nenhuma Server Action de `(auth)`/`(cliente)` faz `console.error` com `correlationId` em falha de API (`docs/frontend.md:421`).
   - **O que deveria ser:** adicionar `loading.tsx` nas rotas dinâmicas de `(cliente)`, chamar `revalidatePath` nas Actions conforme a tabela §8.1 de `docs/frontend.md`, aplicar `next: { revalidate: 86400 }` em `/cep/{cep}` e logar falhas inesperadas de API no servidor sem dados sensíveis.

6. **A11y legada no formulário de `/login` (base `M1-FE-02`/`03`)**
   - **O que há:** `apps/web/app/(auth)/login/formulario.tsx:56,74` renderiza erros de campo sem `role="alert"` (`FORM-10`), e `login/actions.ts:10` + `trocar-senha-obrigatoria/actions.ts:21` ainda usam `.flatten()` em vez de `z.flattenError()` (`FORM-18`).
   - **O que deveria ser:** adicionar `role="alert"` nos erros inline de `/login` e padronizar `z.flattenError()` como já foi feito em `MT-03..09`.

---

## Problemas da Documentação

1. **Inversão sistemática entre `UC-CON-06` e `UC-CON-07` em `docs/piloto-loop/baseline-marco1.md:104,114,124,134`**
   - Em `docs/casos-de-uso/02-conta.md`, `UC-CON-06` é **Gerenciar Endereços de Entrega** (linha 232) e `UC-CON-07` é **Alterar dados e senha** (linha 290). Em `docs/frontend.md:228,231,462-468` está certo, mas `baseline-marco1.md` inverteu os dois em `MT-06`, `MT-07`, `MT-08` e `MT-09`.
   - **Sugestão:** corrigir `MT-06`/`MT-07` para `UC-CON-07` e `MT-08`/`MT-09` para `UC-CON-06`.

2. **Vínculos de RNs e RNFs apontando para regras erradas em `docs/piloto-loop/baseline-marco1.md`**
   - `MT-04` (linha 80): cita `RN-CON-06` e `RN-CON-07` (desativação de contas internas) no lugar de **`RN-CON-11`** (verificação de e-mail 24h + cooldown 60s).
   - `MT-05` (linha 90): cita `RN-CON-10..13`, mas `RN-CON-10` é bloqueio de login e `RN-CON-11` é verificação de e-mail; deveria citar `RN-CON-03`, `RN-CON-09`, `RN-CON-12`, `RN-CON-13`.
   - `MT-06` (linha 104): cita `RNF-CON-10` (fallback do ViaCEP!), que pertence a `MT-09`.
   - `MT-08` (linhas 124–125): cita `RN-CON-08` como sendo o limite de 5 endereços (`"até 5 Endereços de Entrega (RN-CON-08)"`) e cita `RN-CON-09` (sessões); o limite de 5 endereços é **`RN-FRT-06`** (`docs/regras-de-negocio.md:57`).
   - `MT-01` (linha 45): diz `"mapeamento dos 63 códigos RFC 9457 em lib/tratar-erro.ts"`, quando o dicionário de 63 códigos fica em `lib/erros-api.ts` (e `lib/tratar-erro.ts` só roteia status em RSC).
   - **Sugestão:** criar um script simples de checagem de rastreabilidade (ou revisar a tabela da Seção 3 do `baseline-marco1.md` contra `regras-de-negocio.md` e `02-conta.md`).

3. **Catálogos `API-01..19`, `AUTH-01..14` e `FORM-01..19` não existem em `docs/`, e há IDs removidos e numeração trocada**
   - `baseline-marco1.md`, `docs/frontend.md`, `docs/pre-implementacao.md` e `docs/plano-de-implementacao.md` citam dezenas de vezes `API-01..19`, `AUTH-01..14` e `FORM-01..19`, mas as definições dessas regras **não estão em `docs/`** — vivem apenas em `.claude/skills/frontend-web/references/`. Agentes que não carregam `.claude/skills/` (ou que buscam só em `docs/`) não encontram o texto da regra.
   - Além disso, `AUTH-03` e `AUTH-11` foram removidos (`.claude/skills/frontend-web/references/removidas.md:5-9`), mas continuam incluídos no range `AUTH-01..14` de `baseline-marco1.md:44` e `plano-de-implementacao.md:235`.
   - Em `docs/frontend.md:414`, há uma referência errada: cita `FORM-07` para uso de `Controller` em Base UI, mas na skill `FORM-07` é `noValidate no form` e o uso de `Controller` é **`FORM-16`** (`rhf-basico.md:51,84`).
   - **Sugestão:** publicar um índice curto (ou espelho) dos IDs `API-*`/`AUTH-*`/`FORM-*` dentro de `docs/` (ou referenciar explicitamente `.claude/skills/frontend-web/references/resumo-regras.md`), remover `AUTH-03`/`AUTH-11` dos ranges e corrigir `FORM-07` → `FORM-16` em `docs/frontend.md:414`.

4. **Contradição direta entre `UC-CON-01 4a` e `RNF-INT-05` sobre preservar o campo de senha**
   - `docs/casos-de-uso/02-conta.md:27` (`UC-CON-01` ext. `4a`): `"sem apagar o que foi digitado, exceto a senha"`.
   - `docs/requisitos/nao-funcionais.md:93` (`RNF-INT-05`): `"Depois de um erro do servidor, 100% dos campos do formulário mantêm os valores digitados."`
   - **Sugestão:** alinhar ambos os textos (se a senha deve ser mantida ou limpa em erro).

5. **Ausência de protótipos HTML dedicados para todas as telas de Conta (`MT-03` a `MT-09`)**
   - Em `docs/prototipos/` há protótipos detalhados de vitrine/catálogo/checkout/admin, mas **nenhum** para `/login`, `/cadastro`, `/verificar-email`, `/recuperar-senha`, `/conta` ou `/enderecos`. Por isso `baseline-marco1.md` aponta apenas para `DESIGN.md + _base.html` (que é um molde genérico de vitrine com card de produto e input de CEP). Sem protótipo de navegação da área do cliente, cada agente construiu telas isoladas sem costuras (ex.: `/login` sem links para cadastro/recuperação, `/conta` sem link para `/enderecos` nem aviso de e-mail não verificado).
   - **Sugestão:** adicionar um protótipo simples (ou wireframe textual no `docs/frontend.md`) cobrindo a navegação entre `/login`, `/cadastro`, `/recuperar-senha`, `/verificar-email`, `/conta` e `/enderecos`.

6. **Inconsistência no nome da loja entre `_base.html` (`"Volt Eletrônicos"`) e `apps/web/app/layout.tsx` (`"Loja de Eletrônicos"`)**
   - `docs/prototipos/_base.html:20,64` usa `"Volt Eletrônicos"`, enquanto `apps/web/lib/env.ts:47` e `apps/web/app/layout.tsx:21` usam `"Loja de Eletrônicos"` como default. Com `title.template: '%s | Loja de Eletrônicos'`, páginas que definiram `title: 'Recuperar senha — Volt Eletrônicos'` geram títulos duplicados e conflitantes.
   - **Sugestão:** padronizar o nome oficial da loja em `DESIGN.md` e `docs/frontend.md` e documentar que `metadata.title` de páginas filhas deve ser curto (sem sufixo da marca).

7. **Escopo de `MT-06` em `baseline-marco1.md:105` omite requisito de `UC-CON-07` (`consentimentoMarketing`) e documentos centrais muito grandes (`80–120 KB`)**
   - `baseline-marco1.md:105` restringe `MT-06` a "editar nome e telefone", deixando `consentimentoMarketing` (`UC-CON-07 2b` + `RN-LEG-06`) fora de qualquer MT do Marco 1 (sem indicar em qual marco entrará).
   - `docs/frontend.md` (~100 KB), `docs/plano-de-implementacao.md` (~105 KB) e `DESIGN.md` (~90 KB) concentram dezenas de regras transversais sem índice por ID — agentes que não sabem exatamente a seção acabam perdendo detalhes como `revalidate: 86400` em `GET /v1/cep/{cep}` (`frontend.md:483`) ou `revalidatePath('/conta')` pós-verificação (`frontend.md:458`).
   - **Sugestão:** manter um mapa compacto de âncoras por rota/MT (ou indicar a linha/seção exata de `frontend.md` na linha `Vínculos` de cada MT) e explicitar quando uma extensão de UC (como `consentimentoMarketing` ou união de carrinho) foi adiada para outro marco.

---

## Como Saber se o Agente Leu a Documentação

### Sinais claros de que os agentes LERAM e USARAM a documentação

- **`Referrer-Policy: no-referrer` em `/recuperar-senha` (`MT-05`):** o agente adicionou `{ source: '/recuperar-senha', headers: [{ key: 'Referrer-Policy', value: 'no-referrer' }] }` em `apps/web/next.config.ts:54` **e** `referrer: 'no-referrer'` em `recuperar-senha/page.tsx:6` — requisito escondido no meio da coluna de critérios de `RNF-SEG-13` (`docs/requisitos/nao-funcionais.md:146`), não mencionado no resumo da MT em `baseline-marco1.md:90-97`.
- **Normalização Unicode NFC em senhas (`MT-03`, `MT-05`, `MT-07`):** `lib/schemas/auth.ts:44,71` e `lib/schemas/conta.ts:15` aplicam `.normalize('NFC')` sem remover espaços e sem regra de composição — exigência específica de `ADR-0010`, `RNF-SEG-08` e `docs/contrato/dtos.md:133`, ausente do texto curto do `baseline-marco1.md`.
- **Catálogo exato dos 63 códigos de erro RFC 9457 e copy literal (`MT-01`, `MT-05`, `MT-09`):** `apps/web/lib/erros-api.ts:31-290` contém exatamente os 63 códigos do `openapi.yaml` e frases idênticas a `docs/frontend.md:596-662`, como `"Não foi possível consultar o CEP agora. Preencha o endereço manualmente."` (`erros-api.ts:82` = `frontend.md:662`), `"Não foi possível concluir o cadastro com os dados informados."` (`erros-api.ts:89` = `frontend.md:653`) e `"Sua sessão expirou. Entre novamente para continuar."` (`login/page.tsx:24` = `frontend.md:292`).
- **Parâmetros de redirecionamento e query strings exatas de `docs/frontend.md`:** `recuperar-senha/actions.ts:40` usa `redirect('/login?redefinida=1')` (`frontend.md:461`), `verificar-email/page.tsx:16` trata `?pendente=1` (`frontend.md:295,610`) e `enderecos/actions.ts:37,78` chama `revalidatePath('/checkout')` mesmo sem `/checkout` existir ainda no Marco 1 (`frontend.md:466-467`).
- **Link `"Recuperar acesso"` no erro de cadastro (`MT-03`):** `cadastro/formulario.tsx:57` oferece link para `/recuperar-senha` no banner de erro geral — detalhe exclusivo de `UC-CON-01` ext. `5a` (`docs/casos-de-uso/02-conta.md:29`), que não estava no `baseline-marco1.md`.
- **Nomes exatos de campos do contrato e limites de DTO (`MT-03` a `MT-09`):** todos os schemas Zod (`cadastroSchema`, `perfilContaSchema`, `alterarSenhaSchema`, `enderecoSchema` com 27 UFs e limites `40`/`120`/`200`/`20`/`100`) espelham fielmente `docs/contrato/dtos.md:137-199` e `packages/contrato/openapi.yaml`.
- **Branding, classes e glossário de `DESIGN.md` e `_base.html`:** `"Volt Eletrônicos"`, `"Endereços de Entrega"`, `bg-warning-soft text-warning` no fallback de CEP (`endereco-form.tsx:73` = `DESIGN.md:967`), `MapPin size-6 text-muted-foreground` (`lista-enderecos.tsx:69` = `DESIGN.md:955`), `.code` em CPF/CEP e `.num` nos contadores.
- **Preservação explícita de sessão em `CREDENCIAIS_INVALIDAS` (`MT-07`):** `conta/actions.ts:62` (`erro.status === 401 && erro.codigo !== 'CREDENCIAIS_INVALIDAS'`) impede que senha atual errada dispare `/sessao-expirada`, respeitando `docs/frontend.md:586,605` e `D-41`.

### Sinais de partes da documentação que os agentes IGNORARAM ou NÃO ALCANÇARAM

- **Operação #5 e #25 na tabela §8 de `docs/frontend.md`:** `verificar-email/actions.ts` omitiu `revalidatePath('/conta')`/`'/checkout'` (`frontend.md:458`), e `enderecos/actions.ts:49` usou `cache: 'no-store'` em `/cep/{cep}` em vez de `revalidate: 86400` (`frontend.md:483`).
- **Seção §5.2 item 2 de `docs/frontend.md`:** nenhum agente implementou a renovação reativa em `401` dentro de Server Actions.
- **Árvore de arquivos de `docs/frontend.md:228,231` e `API-01`/`API-10`/`API-13`:** não foram criados `loading.tsx` em `/conta` e `/enderecos`, nem serviços `lib/conta.ts`/`lib/enderecos.ts`, nem `console.error` com `correlationId` nas Server Actions.
- **Integração entre telas vizinhas:** agentes trabalharam estritamente dentro dos arquivos previstos na MT (pressionados pelo teto de 200–250 LOC), deixando `/login` sem ler `?redefinida=1` (gerado pela `MT-05`) e `/conta` sem aviso de e-mail não verificado (esperado pela `MT-03`) e sem link para `/enderecos` (criado pela `MT-08`).
