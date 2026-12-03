# Passagem do back-end depois do Marco 4

Escrito em 03/12/2026 pelo coordenador do back-end dos Marcos 3 e 4. Serve para o próximo agente que continuar o back (ajustes, revisão do PR) ou que for integrar o front com a API real. Leia inteiro antes de agir.

## 1. Estado em uma frase

O back-end (`apps/api`) está completo nos quatro Marcos. As 98 operações do contrato estão implementadas e conferidas. O Marco 4 está no **PR #35** (`feat/backend-marco4` → `main`), sem conflito com a `main` e esperando duas coisas: o ok do segundo dev na mudança de contrato e as duas linhas do `.env.example` (seção 3). **O front na `main` só tem o Marco 1**: as telas dos Marcos 2 a 4 ainda não existem (seção 5).

## 2. O que o PR #35 entrega

| Grupo | Fatias |
|---|---|
| Base | BD1 (migração `AuditoriaEExportacoes`, auditoria imutável), AU1 (trilha de auditoria e interceptor que a exige em toda escrita sob `/admin/`) |
| Painel do Administrador | CT1 Categorias, PR1 Produtos, IM1 imagens, ES1 Estoque e Estoque Mínimo, PM1 Promoções, CP1 Cupons, FR1 Frete e configurações, CI1 contas internas, PE1 Pedidos, OC1 Ocorrências, AV1 moderação, PN1 indicadores |
| Cliente | LG1 (LGPD: exportação, exclusão da conta e auditoria do consentimento) |
| Desempenho | CG1 (seed de 10 mil Produtos e k6), DS1 (JIT do PostgreSQL desligado na conexão da API) |
| Testes | X4 a X8 (e2e do painel, segurança, auditoria e contrato das 98 operações), TL1 (`encerrar` dos testes fecha tudo mesmo com falha) |
| Contrato | `c48cd17`: 409 de `adminResolverOcorrencia` de `oneOf` para `anyOf` |

Verificação na ponta: lint, typecheck e build verdes; 892 unitários; `test:rate-limit`; 144 e2e em 36 suítes, contra o PostgreSQL 18; 98 operações sob `prism proxy --errors`; revert e reaplicação da migração do M4. Na carga (20 usuários virtuais por 2 minutos, 10 mil Produtos), os p95 ficaram em: busca 81 ms, listagem 16 ms, detalhe 6 ms e `POST /v1/pedidos` 82 ms, com zero 5xx.

O registro de cada fatia, decisão e incidente está em [`plano-m4.md`](plano-m4.md). As tarefas estão em [`tarefas/m4/`](tarefas/m4/).

## 3. Pendências para fechar o PR #35

- [ ] **Ok do segundo dev** na mudança de contrato `c48cd17`. `ProblemaOcorrenciaJaResolvida` é `allOf` de `Problema`, então a resposta "já resolvida" casava com os dois esquemas e o `oneOf` a recusava. O formato da resposta e os tipos gerados não mudam.
- [ ] **Dono inclui no `apps/api/.env.example`** (agentes não leem nem editam `.env*`):
  ```
  GATEWAY_SIMULADO_EMITIR_WEBHOOKS=true
  # GATEWAY_SIMULADO_WEBHOOK_URL=http://127.0.0.1:3001/v1/webhooks/pagamentos
  ```
- Merge: só pelos devs, nunca por agente.

**Encerrada sem implementar (decisão do dono, 02/12):** K1, os eventos `PEDIDO_CRIADO` e de expiração própria. Nenhuma regra os exige: a RN-NOT-01 notifica mudança de Status, a expiração já notifica porque cancela pela transição normal (`PEDIDO_STATUS_ALTERADO` para `CANCELADO`), e a criação não é mudança de Status. Não reabra sem pedido do dono.

## 4. O que ainda pode faltar no back

Nada obrigatório. Possíveis ajustes, só com pedido do dono:
- **Índices extras:** a carga não pediu nenhum. Se aparecer consulta lenta, meça com `EXPLAIN ANALYZE` no container de carga (seção 7) antes de criar migração nova.
- **Ajustes que o front descobrir** ao integrar (seção 5). Divergência entre tela e API se resolve pelo contrato: se a API diverge do contrato, é bug do back; se o contrato precisa mudar, os dois devs aprovam.
- **Apresentação do projeto:** o dono quer gerar depois, quando pedir. Não é tarefa do back.

## 5. Integração com o front

O front (`apps/web`, Next.js 16 com BFF) está na `main` só com o **Marco 1**: autenticação, conta, endereços, home, busca, Categoria, PDP e comparador. Falta construir, contra a API real:

| Marco | Entregas do front (`docs/plano-de-implementacao.md`) | O que a API já oferece |
|---|---|---|
| 2 | `M2-FE-01` carrinho, `M2-FE-02` checkout, `M2-FE-03` `Idempotency-Key` no BFF, `M2-FE-04` pagamento e comprovante, `M2-FE-05` SSE de notificações | carrinho, revisão (`revisaoHash`, 409 `VALORES_ALTERADOS` com `alteracoes`), `POST /v1/pedidos` idempotente, PIX/boleto/cartão pelo simulador, webhooks, `/v1/notificacoes/stream` |
| 3 | `M3-FE-01` pedidos, `M3-FE-02` lista de desejos, `M3-FE-03` avaliações, `M3-FE-04` sino de notificações, `M3-FE-05` área do Operador Logístico | pedidos e histórico, cancelamento e Estorno, lista de desejos, avaliações, notificações, separação/envio/entrega e Ocorrências |
| 4 | `M4-FE-01` a `M4-FE-03` painel `(admin)`, `M4-FE-04` LGPD em `/conta`, `M4-FE-05` CSP imposta | as 42 operações de `/v1/admin/**` e `/v1/conta/exportacao` e `/v1/conta/exclusao` deste PR |

Regras do lado do front estão em [`../HANDOFF.md`](../HANDOFF.md) e [`../HANDOFF-marco2.md`](../HANDOFF-marco2.md) (agentes Antigravity, branch de integração própria, `verify:main` do orquestrador). Quem conduz o front não edita `apps/api/**` nem `packages/contrato/**`.

O que o front precisa saber da API:
- **Fonte da verdade:** `packages/contrato/openapi.yaml` e os tipos gerados (`@loja/contrato`). Erros são RFC 9457 (`application/problem+json`, com `codigo` e `correlationId`). O catálogo de códigos do front fica em `apps/web` (hoje com 64).
- **BFF:** toda chamada sai do servidor Next com `x-bff-proxy-secret` (`BFF_PROXY_SHARED_SECRET`, o mesmo valor nos dois `.env`) e `x-forwarded-for` do cliente real. Sem o segredo, o limite global de 300 req/min vale por IP do BFF, e não por usuário.
- **Rodar a API para o front:** PostgreSQL com os papéis do `infra/postgres/init`, `npx pnpm@10.19.0 --filter api db:migrate`, `db:seed` e `dev` (ou `build` e `start`), na porta 3001. Com `GATEWAY_SIMULADO_EMITIR_WEBHOOKS=true`, o simulador emite os webhooks de Estorno sozinho.
- **Sem API real:** `pnpm --filter web run front:stub` sobe o front contra o Prism.
- **Imagens:** servidas em `/imagens/<arquivo>` (WebP), também para Produto inativo.
- **SSE:** `/v1/notificacoes/stream`. Pelo Prism em proxy, o SSE inutiliza a conexão; teste o SSE contra a API real.

## 6. Regras para quem mexer no back

- `packages/contrato/**` e `infra/**` são só leitura. Mudança de contrato pede a aprovação dos dois devs.
- Variável de ambiente nova: liste para o dono incluir no `apps/api/.env.example`. Nunca leia nem imprima `.env`; a senha do banco nunca vai para o chat.
- Fluxo do Marco 3 e do Marco 4: workers Claude no Orca, uma fatia por commit, integração por cherry-pick com [`integrar-backend.ps1`](integrar-backend.ps1), e [`verificar-backend.ps1`](verificar-backend.ps1) antes de integrar (uma worktree por vez, com a trava em `.git/verify-api.lock`). Detalhes em [`README.md`](README.md) e [`spec-comum-backend.md`](spec-comum-backend.md).
- Em cada worktree de worker, libere `apps/api` sem commitar (o `sed` do `README.md` e `skip-worktree`). Worker de e2e também ajusta localmente o `guard-flags.mjs` para aceitar a linha de gate igual à de `test/pedidos.e2e-spec.ts:11`. Não escreva esse literal em mensagens do `orca`, porque o hook barra.
- Push e PR só quando o dono pedir.

## 7. Como verificar

| O quê | Como |
|---|---|
| Verificação completa | `docs/piloto-loop/orquestracao/backend/verificar-backend.ps1 -Caminho <worktree>`: lint, typecheck, unit, build, `test:rate-limit`, `migration:run` e e2e. A suíte de contrato sobe o próprio Prism. |
| Contrato | `pnpm --filter @loja/contrato run lint` e `run verificar` (tipos gerados iguais) |
| Migração ida e volta | `migration:revert` e `migration:run` com as URLs do `.env` |
| Carga | [`rodar-carga.ps1`](rodar-carga.ps1) `-Docker` com o Docker Desktop aberto: sobe o container `loja-carga-pg` (porta 5433), roda seed e seed de carga, builda, sobe a API e roda o `grafana/k6`. Os p95 aparecem no fim. |

## 8. Armadilhas que já custaram tempo

- **JIT do PostgreSQL:** o Postgres nativo do Windows não tem JIT, mas a imagem `postgres:18-alpine` tem. Consultas com custo estimado alto gastavam 600 ms compilando. A API agora abre as conexões com `-c jit=off` (DS1). Problemas desse tipo só aparecem na carga em container.
- **Memória:** dois workers Opus mais uma verificação esgotam a RAM, e o processo é morto. Verifique com no máximo 1 worker ativo. Uma trava velha (mais de 30 min, sem `node` vivo) pode ser apagada.
- **Limpeza dos e2e:** `auditoria` é imutável e `fk_auditoria_autor` é RESTRICT, então quem foi autor de auditoria não pode ser apagado. Use `removerUsuariosDeTeste` (`test/apoio-usuarios.ts`), que apaga os dados de todos e anonimiza e desativa os autores.
- **Prism 5.16:** corrompe multipart binário. O upload de imagem nunca passa pelo Prism, e muitos 400 viram 422 dele (lista `FORA_DO_PRISM` na suíte de contrato).
- **PowerShell 5.1:** um aviso do npm no stderr vira erro fatal com `$ErrorActionPreference = 'Stop'`. Os scripts usam `Continue` e conferem `$LASTEXITCODE`.
- **Orca:** um worker reaberto por `send` pode parar no diálogo "Resume this conversation?" e engolir a tarefa. Responda com `orca terminal send --terminal <handle> --enter` e digite a tarefa pelo `terminal send --text ... --enter`.
- **TypeORM 1.1.3:** `UPDATE ... RETURNING` vai por CTE. Módulos que usam DataSource ficam só no `AppModule`.
