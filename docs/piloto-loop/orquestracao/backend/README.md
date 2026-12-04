# Fluxo de orquestração do back-end (apps/api) — só modelos Claude

Versão do fluxo de `docs/piloto-loop/fluxo-do-loop.html` (seção 5, "Orquestração") adaptada para o back-end. Criada em 30/11/2026. O loop do front continua como está, com as travas dele; este arquivo vale só para `apps/api`.

## 1. Papéis e modelos

- **Coordenador:** Claude Code na worktree principal (`C:/Projetos/ecommerce-eletronicos`). Fatia o trabalho, dispara workers, revisa, roda a verificação completa e integra. Não implementa as fatias.
- **Workers:** agentes **Claude** no Orca, cada um numa worktree filha com branch própria.
  - tarefa difícil (transação, concorrência, idempotência, HMAC, segurança) → `--agent claude --model claude-opus-5-5`
  - tarefa simples (GET, mapeamento, testes de leitura, docs) → `--agent claude --model claude-sonnet-5-5`
- Antigravity e Codex estão **fora** por enquanto (sem cota). Para voltar a usá-los, troque só o `--agent`/`--model`.

## 2. Branches

- **A partir do Marco 3: uma branch só por Marco**, a partir da `main`, e um PR só no fim. Hoje: **`feat/backend-marco4`** (plano em `plano-m4.md`), empilhada na `feat/backend-marco3` enquanto o #34 não entra na `main`.
  - O Marco 2 usou uma stack de 13 branches. Ela divergiu da `main` e precisou de uma integração à parte (#33, ver `resumo-integracao-marco2.md`); não repita.
- Workers: `--worktree new-child --name <nome> --base-branch feat/backend-marco4`. Sem `--base-branch`, o Orca usa `main`.
- Integração: cherry-pick do commit do worker na branch da entrega (`integrar-backend.ps1`).
- Push só quando o dono pedir.

## 3. Níveis de verificação

| Nível | Quem roda | O que roda | Quando |
|---|---|---|---|
| Por volta | worker | `npx -y pnpm@10.19.0 --filter api typecheck`, `... lint`, `... test` (Jest unitário, só fakes, sem banco) | a cada volta, 3–5 voltas no máximo |
| Antes de integrar | coordenador | `verificar-backend.ps1 -Caminho <worktree>`: lint, typecheck, unitários, `migration:run` e `test:e2e` no PostgreSQL 18 local | uma worktree por vez (trava em `.git/verify-api.lock`) |
| Gate do Marco 2 | coordenador | plano §7.6 (Prism `--errors`, `dev:simular-webhook`, Playwright do front) | no fim do Marco 2 |
| Gate do Marco 3 | coordenador | plano §8.6 (55 operações sob Prism `--errors`, matriz das 36 transições, Estorno com sentinela `99907`) | no fim do Marco 3 |
| Gate do Marco 4 | coordenador | plano §9.6 (98 operações sob Prism `--errors`, cobertura da auditoria, seed de carga e k6 em banco separado) | no fim do Marco 4 |

- O `pnpm` não está no PATH desta máquina: use sempre `npx -y pnpm@10.19.0`.
- Os e2e da API usam o mesmo banco `localhost:5432/ecommerce` (serviço Windows `postgresql-x64-18`). Por isso **workers não rodam e2e, migrações nem seed**.

## 4. Como disparar

```powershell
# spec = cabeça da tarefa + spec comum
$base = "docs/piloto-loop/orquestracao/backend"
Set-Content "$env:TEMP/tarefa.md" ((Get-Content "$base/tarefas/<id>.md" -Raw) + (Get-Content "$base/spec-comum-backend.md" -Raw)) -Encoding utf8
orca orchestration worker-start --environment local --spec-file "$env:TEMP/tarefa.md" --worktree new-child --name be-xxx --base-branch feat/backend-marco4 --agent claude --model claude-opus-5-5 --task-title "..." --json
```

**Logo depois do `worker-start`, libere `apps/api` na worktree do worker.**
- A `main` traz o bloqueio do loop do front (commit `d6d1bb1`): `deny Edit(/apps/api/**)` no `.claude/settings.json` e o prefixo `apps/api` no `.claude/hooks/guard-flags.mjs`.
- O ajuste é local e não vai para commit. Contrato e infra continuam bloqueados.

```bash
cd <worktree>
sed -i '/"Edit(\/apps\/api\/\*\*)",/d' .claude/settings.json
sed -i "/^  'apps\/api',$/d" .claude/hooks/guard-flags.mjs
git update-index --skip-worktree .claude/settings.json .claude/hooks/guard-flags.mjs
```

- Para tarefas de e2e, o mesmo hook barra o literal do gate padrão das suítes com banco (`describe` ponto `skip` no ternário de `AUTH_E2E_DATABASE`).
  - O worker pode ajustar o hook localmente, só para escrever essa linha idêntica à das suítes existentes.
  - Atenção: até mensagens de `orca` enviadas pelo coordenador com esse literal são barradas.

Quando chegar o `worker_done`: ler o relatório, revisar o diff (`git -C <worktree> show <hash>`), rodar `verificar-backend.ps1` e então:

```powershell
& docs/piloto-loop/orquestracao/backend/integrar-backend.ps1 -Nome be-xxx -Dispatch ctx_... -Commit <hash>
```

## 5. Regras

- Até **2 workers em paralelo**, com arquivos disjuntos. Mudanças em `*.module.ts` compartilhado se resolvem no cherry-pick.
- Nenhum agente passa de **40 min** ou **50% de contexto** sem parar e commitar o que estiver consistente.
- `packages/contrato/**` é só leitura. Se a tarefa precisar mudar o contrato, o worker pergunta (`ask`) e o coordenador leva ao dono (plano §3.2, `ADR-0001`).
- Migrações já aplicadas não se editam; mudança de esquema é migração nova e só quando a tarefa pedir.
- Nada de configuração global (`~/.claude`, `git config --global`, `pnpm -g`).
- Fechar worker e worktree depois de integrar (o script faz isso).

## 6. Skills que os workers devem usar

- `backend-api` (`.claude/skills/backend-api/SKILL.md`): padrões NestJS/TypeORM, erros, auth e segurança do projeto.
- `test-driven-development`: teste primeiro em toda regra de domínio.
- `verification-before-completion`: só declarar pronto com a saída dos comandos colada.
- `systematic-debugging`: quando um teste falhar duas vezes pelo mesmo motivo.

O coordenador usa `orchestration` (Orca) e, para revisar o diff de cada worker, `code-review`.

## 7. Arquivos desta pasta

| Arquivo | Para quê |
|---|---|
| `spec-comum-backend.md` | regras coladas no fim de toda spec de worker |
| `tarefas/*.md` | cabeça de cada micro-tarefa |
| `plano-m2-be-05.md` | fatias do `M2-BE-05` e a ordem das levas |
| `verificar-backend.ps1` | verificação completa (com e2e) numa worktree, com trava |
| `integrar-backend.ps1` | cherry-pick + libera o worker + remove worktree e branch |

## 8. Lições (traços promovidos)

- **`UPDATE`/`DELETE ... RETURNING` via `m.query()`** devolve `[linhas, contagem]` no TypeORM 1.1.3. Use `WITH x AS (UPDATE ... RETURNING ...) SELECT ... FROM x`. Travado pela regra `no-restricted-syntax` em `apps/api/eslint.config.mjs` (R1). Fakes de teste devem imitar esse formato.
- **`AppCoreModule` é o núcleo sem banco** dos e2e leves: módulo que usa `DataSource` fica só em `AppModule` (aconteceu com Pagamentos e Notificações).
- **Jobs periódicos** respeitam `JOBS_HABILITADOS` (os e2e desligam) e expõem `processarLote()` para o teste chamar direto.
- **Worktree nova vem sem `node_modules`:** o worker roda `npx -y pnpm@10.19.0 install --frozen-lockfile` antes do ciclo de teste (2–4 min).
- **Máquina carregada gera timeout falso** (ex.: `app.setup.spec.ts` com a suíte em 136 s). Repita uma vez antes de tratar como defeito.
- **Python no Windows** grava CRLF em modo texto e o heredoc sem string raw estraga barras invertidas como `\b` (vira backspace) e o `$`: use o Edit ou `newline=''` com r-string.
- **Mudança de contrato mexe no front:** além do `typecheck` de `apps/web`, rode `npx -y pnpm@10.19.0 --filter web test`. O `__tests__/erros-api.test.ts` conta os códigos de `CodigoErro` e quebrou o CI do #29.
- **Verificação com workers rodando dá timeout falso nos e2e.**
  - Em 01/12, com 3 workers instalando dependências e rodando suítes, 8 e2e estouraram 5 s / 60 s. Repetidos com a máquina quieta (`e2e-suites.ps1` no scratchpad do coordenador), passaram.
  - Antes de tratar um timeout como defeito, repita só a suíte com a máquina quieta.
- **O coordenador não edita `apps/api` no checkout principal:** o deny do front vale para ele também.
  - Conflito de cherry-pick (ex.: `app.module.ts`) se resolve na worktree do worker: `git rebase feat/backend-marco3`, resolver, `rebase --continue`.
  - Em seguida integre o hash novo.
  - Ajuste pequeno de código vira commit extra pedido a um worker ainda aberto.
- **Tela de aviso do Claude Code no worker** (ex.: o aviso do autocompact) segura o texto da tarefa sem enviar.
  - Feche com Esc (`orca terminal send --text $'\x1b'`). O texto digitado se perde.
  - Depois redispare com `worker-start --task <id> --retry-of <dispatch> --worktree path:<worktree>`.
- **CI pode quebrar por fora:** um advisory novo no `pnpm audit` barra todos os PRs antes do lint. Corrija com `pnpm.overrides` num PR próprio para a `main` (foi o #31) e traga para a stack por merge.
- **Esquema `estornos` liga em `pagamentos`, não direto em `pedidos`:** a tabela `estornos` usa `pagamento_id`; filtros ou indicadores por pedido (como P-45 `temEstornoComFalha`) precisam de `JOIN pagamentos pg ON pg.id = e.pagamento_id WHERE pg.pedido_id = p.id`.
- **Banco local poluído após `test:e2e` estoura rate limit ao subir a API:** rodadas sucessivas de `test:e2e` deixam centenas de `estornos`/categorias no banco `ecommerce`; ao subir a API com `JOBS_HABILITADOS=true` e `GATEWAY_SIMULADO_EMITIR_WEBHOOKS=true`, o `EnvioEstornosJob` dispara centenas de webhooks em `127.0.0.1` e esgota os 300 req/min do BFF local. Antes de sessões de integração manual/E2E, limpe as tabelas de domínio (preservando `typeorm_migrations`) e rode `db:seed`.
- **Next.js 16 `dev` (`localhost` vs `127.0.0.1`) e porta 3000:** em `next dev`, abrir por `127.0.0.1:3000` bloqueia HMR/hidratação cross-origin (formulários submetem como `GET` expondo campos na URL); acesse sempre via `http://localhost:3000` e verifique se outro container Docker não ocupa `127.0.0.1:3000`.
- **Suíte completa do front em paralelo com `verificar-backend.ps1`:** gera timeouts/502 falsos no Prism por contenção; rode `vitest run --maxWorkers=4` com a máquina quieta.
- **PowerShell 5.1 + `Start-Process` paralelo (Orca):** passar `-ArgumentList` como array quebra argumentos com espaços no PS 5.1; passe uma string única com aspas explícitas (`references/parallel-start.md`).
