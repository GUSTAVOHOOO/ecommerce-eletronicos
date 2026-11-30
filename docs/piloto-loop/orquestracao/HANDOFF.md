# Passagem para o próximo orquestrador do front

Escrito em 30/11/2026 pelo orquestrador que conduziu o piloto do self-improving loop (Marco 1 do front). Leia inteiro antes de agir.

## 1. Quem é quem e regras do dono

- O dono (usuário) faz o **front** (`apps/web`). O **Caio** faz o back (`apps/api`) e não usa o loop. Nunca editar `apps/api/**` nem `packages/contrato/**`. As propostas "PRECISA DO CAIO" em `docs/piloto-loop/` são só referência.
- Falar **sempre em português** com o dono e explicar o que vai fazer antes de agir.
- **Você só orquestra.** Quem implementa são agentes **Antigravity** no Orca:
  - tarefa complexa → `--agent antigravity --model gemini-4-neon-high`
  - tarefa simples → `--model gemini-4-hydrogen-high`
- Nenhum agente (nem você) passa de **50% de contexto**. Quebrar tarefas grandes em etapas.
- Nunca deixar um agente trabalhar **mais de 40 min** sem conferir (`git status` na worktree + `orca terminal read --screen`). Use um cron de sessão a cada 20 min enquanto houver agentes e desligue quando não houver.
- Cada agente roda numa **worktree filha** criada com `--worktree new-child --name <nome> --base-branch integracao/marcos` (sem `--base-branch` o Orca usa `main`).
- Ao integrar: cherry-pick do commit + **fechar o agente e a worktree** (o dono reclamou de ficarem abertos). Use `integrar.ps1` desta pasta.
- O loop é **só deste repositório**: nada de configuração global (`~/.claude`, `~/.codex`, `~/.gemini`, `git config --global`, `pnpm -g`).
- Commitar cada etapa concluída; **push só quando o dono pedir**.
- O hook `guard-flags` bloqueia comandos que contenham literalmente os nomes das funções de pular ou isolar teste do Vitest/Playwright. Não escreva esses nomes em specs ou comandos.

## 2. Estado atual (30/11, ~12:30)

- Branch de trabalho: `integracao/marcos`, com push feito até `af0c9b2`. Depois disso só entram os commits desta passagem e da D1.
- **Marco 1 do front:** as 18 micro-tarefas (MT-01..MT-18) estão integradas. O `verify:main` final passou: lint, typecheck, 169 unitários, build, 42 E2E e Lighthouse.
- **Piloto do loop concluído.** O veredito é **Go com condições**; veja `docs/piloto-loop/go-no-go-T20.md`.
- Pode haver uma tarefa **D1** aberta, que cria o comando `pnpm --filter web run front:stub` e documenta como rodar o front (worktree `loop-d1`). Se o `worker_done` dela chegar para você, confira, integre com `integrar.ps1` e feche.

## 3. Onde está cada coisa

| O quê | Onde |
|---|---|
| Guia visual do loop (fluxogramas) | `docs/piloto-loop/fluxo-do-loop.html` |
| Plano do loop (22 tarefas, já feitas) | `docs/plano-self-improving-loop.md` |
| Plano do e-commerce (Marcos 0–4) | `docs/plano-de-implementacao.md` |
| Micro-tarefas do Marco 1 e protocolo de métricas | `docs/piloto-loop/baseline-marco1.md` |
| Métricas | `docs/piloto-loop/metricas-piloto.csv`, `docs/piloto-loop/pass3-execucoes.csv` |
| Traços (aprendizados) e decisões de curadoria | `docs/piloto-loop/tracos-S1.md`, `docs/piloto-loop/funil-curadoria.md` |
| Níveis de verificação | `docs/piloto-loop/niveis-de-verificacao.md` |
| Memória do loop lida pelos agentes | `apps/web/AGENTS.md`, `.claude/rules/*.md`, `.claude/skills/{frontend-web,verify-web,e2e-a11y-audit}` |
| Specs comuns dos agentes | esta pasta: `spec-comum-infra.md`, `spec-comum-feature-com-loop.md`, `spec-comum-feature-sem-loop.md` |

## 4. Como disparar e integrar um agente

- **Checar IDs da spec antes de disparar:** antes de `worker-start`, rode `pnpm --filter web run check:ids -- <cabeca-da-tarefa.md>`
  (sem argumentos, confere `docs/piloto-loop/baseline-marco1.md` e `docs/plano-de-implementacao.md`).
  O script expande intervalos e valida cada ID contra `docs/indice-de-ids.md` e `.claude/skills/frontend-web/references/removidas.md`;
  se retornar código `1`, corrija a cabeça da tarefa antes de montar `tarefa.md`.

```powershell
# spec = cabeça da tarefa + spec comum
Set-Content tarefa.md ((Get-Content cabeca.md -Raw) + (Get-Content docs/piloto-loop/orquestracao/spec-comum-feature-com-loop.md -Raw)) -Encoding utf8
orca orchestration worker-start --environment local --spec-file tarefa.md --worktree new-child --name m2-xxx --base-branch integracao/marcos --agent antigravity --model gemini-4-neon-high --task-title "..." --json
# quando chegar "You have 1 orchestration message": orca orchestration check --run <run> --terminal <handle> --json
# conferir o código, rodar verify:main DENTRO da worktree (portas fixas: um de cada vez), depois:
& docs/piloto-loop/orquestracao/integrar.ps1 -Nome m2-xxx -Dispatch ctx_... -Commit <hash>
```

- Os agentes rodam só `verify:tarefa` + `build`. O **`verify:main` é do orquestrador**, porque usa as portas 3000, 3100, 4010 e 4011.
- Salve o log do `verify:main` (`*> arquivo.log`) para descobrir qual teste falhou.
- Se falhar num teste que **não é da tarefa**, repita uma vez e registre como instável (flaky). Se repetir, abra uma tarefa de correção.
- Se um agente ficar parado numa caixa de diálogo do Antigravity sem receber a instrução (aconteceu na MT-17 r3), use `worker-stop`, remova a worktree e reinicie.

## 5. Lições operacionais do piloto

- **O teto de linhas** (≤ 250 por tarefa) é o que mais faz os agentes perderem voltas. O `verify:tarefa` mostra "LOC da tarefa", mas ainda usa o teto padrão 250 em vez do `max_loc` de cada MT (traço pendente).
- **O Lighthouse** barra crescimento de JavaScript na Home (teto 185.000 B; hoje está perto disso). Componentes do layout devem carregar sob demanda.
- **Testes instáveis já corrigidos:** trava do stub no Windows (F1), axe durante transição de tema (F2) e testes de endereço com corrida real (F3).
- **Tipos velhos** em `apps/web/.next/types` quebravam o typecheck; o `verify:main` agora os apaga.
- **Máquina carregada** (3 agentes rodando testes ao mesmo tempo) gera falhas falsas. Rode o `verify:main` com a máquina livre quando o resultado for decidir algo.

## 6. Decisões em aberto para discutir com o dono

São as condições do Go/No-Go e os próximos passos:

1. **Curadoria C2:** traços 7, 14, 15, 16 e o teto de linhas de cada tarefa no `verify:tarefa`.
2. **Imagens de referência das telas:** precisam do Docker Desktop ligado; com elas os holdouts visuais entram no `verify:main`. Comando em `docs/piloto-loop/niveis-de-verificacao.md`.
3. **O que medir no Marco 2:** lead time real, tempo de revisão humana e custo. Também confirmar que os testes instáveis ficam abaixo de 2%; se não ficarem, o plano manda voltar atrás.
4. **Como usar o loop no Marco 2** (carrinho, checkout, pagamento, webhook, SSE — `docs/plano-de-implementacao.md` §7):
   - Usar o loop em todas as tarefas ou só nas de risco?
   - Manter o benchmark pass^3 ou só o modo normal?
   - Quantos agentes em paralelo?
5. **Rodar o front para olhar:** `pnpm --filter web run front:stub` (depois da D1). Login de teste do stub: `cliente.a@loja-eletronicos.local` / `ClienteADev2026!`.
