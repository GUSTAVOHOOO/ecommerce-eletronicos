# Passagem para a Integração Front × Back (Pós-Revisão Geral do Back-End)

Escrito em 03/12/2026 após a conclusão dos 4 Marcos do back-end (PR #35), a auditoria completa de 6 frentes contra a documentação e a PR de correções + P-38 (`fix/revisao-backend-e-p38`). Leia inteiro antes de agir.

---

## 1. Skills obrigatórias e estilo de trabalho do dono

Antes de qualquer ação ou resposta técnica neste chat, **ative e siga estas skills**:
- **`using-superpowers`**: checar skills aplicáveis antes de agir; instruções explícitas do dono sempre têm prioridade máxima.
- **`orchestration` (Orca)**: toda delegação de código, revisão paralela ou investigação ampla por workers usa `orca orchestration` (nunca substitua por subagente local quando o trabalho for orquestrado). Carregue o guia da versão instalada com `orca skills get orchestration` antes de rodar comandos do Orca.
- **Quando aplicável:** `systematic-debugging` (bugs de integração), `verification-before-completion` (nunca afirmar que passou sem rodar e ler a saída real), `pr` (corpo de PRs).

**Regras operacionais do dono:**
- Falar **sempre em português**, de forma direta e objetiva.
- **Você coordena:** delega implementações/ajustes em worktrees filhas no Orca, revisa os diffs, roda a verificação completa na máquina quieta e integra por cherry-pick (`integrar-backend.ps1`).
- **Mix de modelos (economizando cota Google):**
  - Tarefas complexas (concorrência, transações, segurança, rate limit, SSE, integração crítica): `--agent antigravity --model gemini-4-neon-high` (**Neon**)
  - Tarefas diretas/simples (CRUD, ajustes pontuais, testes simples, leitura/mapeamento): `--agent codex --model gpt-6-luna` (**Codex Luna**)
  - Não usar Hydrogen salvo pedido explícito do dono.
- **Limites:** no máximo **2 workers em paralelo** quando rodam testes/build (e verificação `verificar-backend.ps1` com no máximo 1 worker ativo para não estourar RAM); teto de 40 min / 50% de contexto por worker.
- **Nunca leia, edite ou imprima `.env` / `.env.*`**. Se precisar de variável nova, liste para o dono incluir.
- **Contrato (`packages/contrato/**`):** fonte da verdade. Divergência tela × API se resolve pelo contrato; mudança de contrato exige aprovação dos dois devs (Caio e Gustavo).
- **Push, PR e merge:** só quando o dono autorizar explicitamente.

---

## 2. O Self-Improving Loop utilizado no projeto

Todo o desenvolvimento e a revisão seguiram o **loop de orquestração com melhoria contínua** documentado em `docs/piloto-loop/fluxo-do-loop.html`, `docs/piloto-loop/niveis-de-verificacao.md` e `docs/piloto-loop/go-no-go-T20.md`. Mantenha o mesmo ciclo durante a integração:

```text
1. Fatiar (coordenador) ──▶ spec = cabeça da tarefa + spec comum (arquivos disjuntos)
2. Executar (worker Orca em worktree filha) ──▶ TDD + até 3–5 voltas de verificação rápida
3. Reportar (`worker_done`) ──▶ 1 commit sem push + evidências reais + até 3 "traços"
4. Verificar e Integrar (coordenador) ──▶ revisão do diff + verificação completa com trava + cherry-pick + fechar worktree
5. Curadoria (com o dono) ──▶ traços recorrentes promovidos para skills/rules/ESLint/README
```

- **Por volta (worker):**
  - **Back (`apps/api`):** usa `spec-comum-backend.md` + skill `backend-api` (`.claude/skills/backend-api/SKILL.md`); roda apenas `typecheck`, `lint` e `test` unitário (fakes sem banco; **nunca** roda `test:e2e`, `migration:run` ou `db:seed`).
  - **Front (`apps/web`):** usa `spec-comum-feature-com-loop.md` (tarefas de risco/complexidade: integração real, checkout, `Idempotency-Key`/409, SSE, união de carrinhos) ou `spec-comum-feature-sem-loop.md` (telas simples), validando IDs antes com `pnpm --filter web run check:ids -- <spec>`; roda apenas `verify:tarefa` + `build`.
  - Se travar **2 vezes no mesmo erro**, aplica `systematic-debugging` ou para e pergunta ao coordenador via `ask`.
- **Antes de integrar (coordenador, máquina quieta e 1 worktree por vez):**
  - **Back:** `verificar-backend.ps1 -Caminho <worktree>` (trava `.git/verify-api.lock`) → `integrar-backend.ps1`.
  - **Front:** `verify:main` (trava `.git/verify-main.lock`, portas 3000/3100/4010/4011) → `integrar.ps1`.
  - **Contrato tocado:** sempre validar também `@loja/contrato` (`lint`, `verificar`, `typecheck`) + `apps/web` (`typecheck` e `test`).
- **Memória viva e curadoria:** toda armadilha nova descoberta na integração vira traço (registrado em `docs/piloto-loop/tracos-*.md` ou `README.md` §8) e, com o ok do dono, é promovida para `.claude/skills/**`, `.claude/rules/**`, `apps/web/AGENTS.md` ou regras automáticas (como a regra ESLint de CTE em `UPDATE ... RETURNING`).

---

## 3. Estado atual do repositório (pronto para integrar)

- **Back-end (`apps/api`) na `main`:**
  - **100% dos 4 Marcos** (98/98 operações OpenAPI) + **auditoria geral completa concluída e corrigida** (todos os 34 achados únicos: 2 críticos, 15 médios, 12 baixos e 5 de doc/OpenAPI) + **P-38** (`categoriaSlug` e `subcategoriaSlug` em `ProdutoDetalheSaida`).
  - **Baseline verificado na ponta:**
    - `api`: `lint`, `typecheck` e `build` verdes; **80 suítes / 950 unitários**; `test:rate-limit` **4/4**; `migration:run` ok; **36 suítes / 144 e2e** contra PostgreSQL 18 + 98 operações sob `prism proxy --errors`.
    - `@loja/contrato`: `lint`, `verificar` (tipos gerados sincronizados) e `typecheck` verdes.
    - `apps/web`: `typecheck` e **35 suítes / 207 unitários** verdes.
- **Decisões de contrato já fechadas (não reabrir sem pedido):**
  - **P-32:** mantido só `GET /v1/categorias` (front resolve `404` na árvore local).
  - **P-33:** confirmado que `POST /v1/frete/calcular` não tem `503` (cálculo local, `RN-FRT-05`).
  - **P-34:** mantido `404` simples em `GET /v1/produtos/{slug}` (sem similares).
  - **P-38:** **implementado** — `ProdutoDetalheSaida` já retorna `categoriaSlug` e `subcategoriaSlug` (o front da PDP pode trocar o link `/busca` do breadcrumb por `/categorias/{categoriaSlug}` e `/categorias/{subcategoriaSlug}`).
  - **K1:** encerrado sem implementar por decisão do dono (`PEDIDO_CRIADO` / expiração própria não existem).
- **Mudanças importantes da revisão que o front precisa conhecer ao integrar:**
  - **C1 (`D-52` / `RNF-SEG-14`):** agora existem limites reais de **10 aplicações de Cupom/min** (`GET /v1/carrinho` e `POST /v1/pedidos/revisao` quando `cupomCodigo` é enviado) e **10 criações de Pedido/min** (`POST /v1/pedidos`), retornando `429 LIMITE_REQUISICOES_EXCEDIDO` com `Retry-After`.
  - **C2 (`RN-PRC-01`):** `PATCH /v1/admin/produtos/{produtoId}` retorna `422 PRECO_PROMOCIONAL_INVALIDO` se tentar baixar `precoCentavos` para valor `<= precoPromocionalCentavos` de Promoção vigente ou agendada.
  - **M8:** pedido com `totalCentavos === 0` (cupom 100% + frete 0) é recusado com `422 CUPOM_INVALIDO` na revisão e na criação.
  - **M14:** `POST /v1/conta/exclusao` agora declara e retorna `429 LOGIN_BLOQUEADO` quando a conta está bloqueada por tentativas.
  - **M6:** `POST /v1/auth/verificacao-email` agora é idempotente (`200` se o e-mail já estava verificado, conforme `UC-CON-02 2b`).
  - **B2/B3:** erros de validação Zod e `NotFound` de endereços agora vêm em pt-BR.

---

## 4. Como subir o ambiente integrado (API real + Front)

1. **Infraestrutura (`docker-compose.yml`):**
   ```powershell
   docker compose up -d
   ```
   Sobe **PostgreSQL 18** (`5432`, com papéis `ecommerce_owner` e `ecommerce_app` de `infra/postgres/init/01-papeis.sql`) e **Mailpit** (SMTP `1025`, Web UI em `http://localhost:8025` para capturar links de verificação de e-mail e recuperação de senha).
2. **Banco da API (`pnpm` não está no PATH — usar `npx -y pnpm@10.19.0`):**
   ```powershell
   npx -y pnpm@10.19.0 --filter api db:migrate
   npx -y pnpm@10.19.0 --filter api db:seed
   ```
   O seed cria contas (1º Admin nasce com `troca_senha_obrigatoria = true`, `D-51`), categorias, produtos, faixas de frete, promoções, cupons e gera os arquivos `.webp` no `STORAGE_DIR`.
3. **Alinhamento dos `.env` (conferido pelo dono, nunca lido por agente):**
   - `BFF_PROXY_SHARED_SECRET`: **exatamente o mesmo valor** (>= 32 caracteres) em `apps/api/.env` e `apps/web/.env`.
   - `APP_BASE_URL=http://localhost:3000` em `apps/api/.env` (para os links enviados ao Mailpit abrirem no front).
   - `API_BASE_URL=http://127.0.0.1:3001/v1` em `apps/web/.env` (com `/v1`).
   - `GATEWAY_SIMULADO_EMITIR_WEBHOOKS=true` e `JOBS_HABILITADOS=true` em `apps/api/.env` (emite webhooks de Estorno automaticamente ~200 ms depois e liga outbox/SSE/expiração/limpeza).
4. **Subir os dois apps:**
   - API (porta `3001`): `npx -y pnpm@10.19.0 --filter api dev` (ou `build` + `start`).
   - Web (porta `3000`): `npx -y pnpm@10.19.0 --filter web dev`.
   - Para confirmar **PIX/Boleto** durante testes manuais: `npx -y pnpm@10.19.0 --filter api dev:simular-webhook`.

---

## 5. Roteiro de integração incremental (Marco por Marco)

A estratégia combinada é **integrar e isolar problemas um Marco de cada vez**:

1. **Marco 1 — Auth, Conta, Endereços, Catálogo, Imagens e Frete** *(já na `main`)*:
   - Ligar `apps/web` contra `apps/api` real e fechar os **14 itens `NAO VERIFICAVEL` do P-37** (`docs/pendencias.md`): rotação concorrente de 10 s (`D-48`), revogação imediata (`D-49`), posse Cliente A × B (`RNF-SEG-01`), recuperação de senha via Mailpit (`RN-CON-12`), ocultação de produto/avaliação (`RN-CAT-08`, `RN-AVA-04`), cálculo de frete real (`RN-FRT-01..05`), proxy `/imagens/[arquivo]` com WebPs do seed.
   - **Atenção no BFF:** em `apps/web/lib/api.ts:257-261`, `X-BFF-Proxy-Secret` só é enviado quando `BFF_TRUST_INGRESS_CLIENT_IP=true` + cabeçalho de IP. Para navegação manual não atrapalha, mas numa bateria E2E rápida contra a API real pode esbarrar nos 300 req/min por IP do BFF.
   - Aproveitar **P-38** (`categoriaSlug`/`subcategoriaSlug`) na PDP quando o front for ajustado.
2. **Marco 2 — Carrinho, Checkout, Pagamento, Webhook e SSE** *(conforme o front do Gustavo entrar)*:
   - Carrinho anônimo (`X-Carrinho-Id`) + união no login (`D-42`), cupom, revisão (`revisaoHash` + `409 VALORES_ALTERADOS`), `POST /v1/pedidos` com `Idempotency-Key`, pagamento cartão/PIX/boleto (`dev:simular-webhook`) e **SSE `/v1/notificacoes/stream`** (testar **sempre contra a API real** — o Prism quebra SSE).
3. **Marco 3 — Pós-venda, Estorno e Logística:**
   - Pedidos e histórico, cancelamento + estorno automático (webhook ~200 ms + notificação SSE), lista de desejos, avaliações, sino de notificações e área do Operador Logístico (separação, envio, entrega, ocorrências).
4. **Marco 4 — Painel Admin e LGPD:**
   - Login do 1º Admin com `TROCA_SENHA_OBRIGATORIA` (`D-51`), 12 áreas de `/v1/admin/**`, **upload multipart de imagens** (testar sempre contra API real — Prism 5.16 corrompe multipart binário), moderação, resolução de ocorrências (`409 OCORRENCIA_JA_RESOLVIDA`), indicadores do painel e LGPD em `/conta` (`exportacao` + `exclusao`).

---

## 6. Ferramentas e armadilhas já conhecidas

| Recurso / Armadilha | Referência / Como lidar |
|---|---|
| Verificação completa do back | `docs/piloto-loop/orquestracao/backend/verificar-backend.ps1 -Caminho <worktree>` (com trava `.git/verify-api.lock`) |
| Integrar fatia de worker | `docs/piloto-loop/orquestracao/backend/integrar-backend.ps1 -Nome <wt> -Dispatch <ctx_...> -Commit <hash>` |
| Liberar `apps/api` em worktree filha | Remover `Edit(/apps/api/**)` de `.claude/settings.json` e `'apps/api'` de `.claude/hooks/guard-flags.mjs`, marcando ambos com `git update-index --skip-worktree` (ver `docs/piloto-loop/orquestracao/backend/README.md` §4). |
| Codex (`gpt-6-luna`) parado no prompt vazio | No Windows, `worker-start` pode voltar `outcome_unknown` com a TUI no prompt `›` ou `[Pasted Content]`. Um `orca orchestration send --to dispatch:<id> --subject "..." --body-file <spec>` destrava o turno (sempre confira com `worker-read` antes). |
| Antigravity travado em banner de novidade | Se `worker-start` ficar em `state: starting` com `esc to dismiss` / `]7501;...` no prompt, use `worker-stop` + `worker-start --task <taskId> --retry-of <dispatchId> --worktree path:<wt>`. |
| `apps/web` typecheck com `.next/types` velho | Apagar `apps/web/.next/types` e `apps/web/.next/dev/types` antes de rodar `pnpm --filter web typecheck`. |
| Mudança de contrato mexe no front | Sempre rodar `@loja/contrato` (`lint`, `verificar`, `typecheck`) + `apps/web` (`typecheck` e `test`, especialmente `__tests__/erros-api.test.ts`). |
| Referência do back-end pós-M4 | `docs/piloto-loop/orquestracao/backend/HANDOFF-pos-marco4.md` e `docs/piloto-loop/orquestracao/backend/plano-m4.md`. |
