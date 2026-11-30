# Passagem para o orquestrador do Marco 2 do front

Escrito em 30/11/2026 pelo orquestrador do Marco 1. Leia este arquivo e depois o [`HANDOFF.md`](HANDOFF.md) inteiro, que traz as regras do dono, as ferramentas (`integrar.ps1`, specs comuns) e as lições do piloto. Quando os dois disserem coisas diferentes, vale este arquivo.

## 1. Seu papel

- Você é o **orquestrador do Marco 2 do front** (`apps/web`): carrinho, checkout, pagamento, webhook e SSE. A lista está em [`docs/plano-de-implementacao.md`](../../plano-de-implementacao.md) §7, com as entregas `M2-FE-01` a `M2-FE-05` e os 27 testes de aceite.
- Fale **sempre em português** com o dono e explique o que vai fazer antes de agir.
- **Você só orquestra.** Quem implementa são agentes Antigravity no Orca:
  - tarefa complexa → `--agent antigravity --model gemini-4-neon-high`
  - tarefa simples → `--model gemini-4-hydrogen-high`
- Nunca edite `apps/api/**` nem `packages/contrato/**`, que são do Caio.
- Commite cada etapa concluída e só faça push quando o dono pedir.
- Ao mesmo tempo, **outro orquestrador cuida do Marco 1** na worktree principal (`C:/Users/Windows 11/Documents/Ecomerce-Trabalho`, branch `integracao/marcos`). Veja a seção 5.

## 2. Sua worktree e branch

- Worktree: `marco2`. Branch de integração: **`integracao/marco2`**, criada a partir da `main` depois do merge do PR #26 (Marco 1 + loop).
- Cada agente seu roda numa worktree filha da sua: `--worktree new-child --name m2-xxx --base-branch integracao/marco2`. Sem `--base-branch`, o Orca usa `main`.
- Integre com cherry-pick na `integracao/marco2`, como faz o `integrar.ps1`. A cópia em `docs/piloto-loop/orquestracao/` assume a pasta de worktrees `orca/workspaces/Ecomerce-Trabalho/<nome>`; confira o caminho antes de usar.
- De tempo em tempo, traga a `main` para a sua branch (`git merge origin/main`), porque o Marco 1 continua recebendo correções.

## 3. Decisões do dono para o Marco 2

1. **Loop só onde há risco ou complexidade:** pagamento, checkout, `Idempotency-Key` e conflitos 409, SSE e a união de carrinhos. Telas simples rodam sem loop. A spec comum com loop é `spec-comum-feature-com-loop.md`; a sem loop é `spec-comum-feature-sem-loop.md`.
2. **Mais agilidade e paralelismo:** o dono pediu mais agentes ao mesmo tempo. Use **até 4 agentes em paralelo**, com arquivos disjuntos. No piloto, 3 agentes rodando testes juntos geraram falhas falsas. Se aparecer falha instável por carga, baixe para 3.
3. **Medir** em `docs/piloto-loop/metricas-marco2.csv`, uma linha por tarefa:
   - lead time (do início do agente até a integração com `verify:main` verde);
   - voltas do `verify:tarefa`;
   - duração do agente;
   - LOC;
   - aprovado de primeira (sim/não);
   - testes instáveis.

   São as condições do Go/No-Go (`docs/piloto-loop/go-no-go-T20.md` §3). Regra de rollback: se a mediana do lead time passar de 18,7 min sem o loop barrar defeitos relevantes, avise o dono.
4. **Benchmark pass^3:** não como rotina. No máximo uma tarefa de pagamento, se o dono pedir.

## 4. Como começar

1. Leia o `HANDOFF.md`, o plano §7 (Marco 2) e `docs/piloto-loop/baseline-marco1.md` §3, que é o formato das micro-tarefas.
2. **Quebre o Marco 2 em micro-tarefas** de ≤ 250 LOC, no mesmo formato: objetivo, vínculos (IDs), arquivos, critério, teto de LOC, com ou sem loop e Neon ou Hydrogen. Para não gastar o seu contexto, você pode mandar um agente Neon escrever esse plano em `docs/piloto-loop/plano-marco2.md`.
3. Rode `pnpm --filter web run check:ids -- <arquivo>` no plano e em cada cabeça de tarefa antes de disparar, para que todo ID citado exista.
4. Mostre o plano ao dono em poucas linhas: a ordem das levas e o que roda em paralelo. Ele já autorizou começar o Marco 2; não espere aprovação item por item.
5. Ligue um cron de sessão a cada 20 min enquanto houver agentes, para ler `git status` e `worker-read` de cada um, e desligue quando não houver.

## 5. Convivência com o orquestrador do Marco 1

- **Portas do `verify:main` (3000, 3100, 4010, 4011): uma worktree por vez.** Use a trava compartilhada `C:/Users/Windows 11/Documents/Ecomerce-Trabalho/.git/verify-main.lock`; a pasta `.git` é comum às duas worktrees.

  ```powershell
  $trava = "C:/Users/Windows 11/Documents/Ecomerce-Trabalho/.git/verify-main.lock"
  # pegar: falha se já existir; então espere e tente de novo
  New-Item -ItemType File -Path $trava -Value "marco2 $(Get-Date -Format s)" -ErrorAction Stop
  # ... rodar verify:main ...
  Remove-Item $trava
  ```

  - Uma trava com mais de 30 min é velha: confira o conteúdo e pergunte ao dono antes de apagar.
  - O comando `front:stub`, usado para o dono ver o front, também ocupa 3000 e 4010; quem o sobe também pega a trava.
- **Arquivos:** o Marco 1 vai redesenhar `apps/web/app/(cliente)/conta/**` e `apps/web/app/(cliente)/enderecos/**` a partir do protótipo novo `docs/prototipos/conta.html`. Não mexa nessas pastas. O checkout reaproveita endereços: use os componentes e as Actions existentes sem alterar a tela de `/enderecos`.
  - Se precisar mudar o cabeçalho (`components/CabecalhoVitrine.tsx`, por exemplo o contador do carrinho), avise o dono, porque o redesenho da conta também pode mexer no menu.
- **Memória do loop:** a curadoria de `apps/web/AGENTS.md`, `.claude/rules/**` e `.claude/skills/**` fica com o orquestrador do Marco 1. Os traços dos seus agentes vão para `docs/piloto-loop/tracos-M2.md`. Não edite as regras; o dono decide a curadoria.

## 6. Armadilhas já conhecidas

- **JS da Home perto do teto:** 184.267 B de 185.000 B. O contador do carrinho no cabeçalho entra em todas as páginas. Carregue sob demanda e prefira Server Components. O Lighthouse agora audita a Home real com o stub (`scripts/front-loop/rodar-lhci-stub.mjs`).
- **`loading.tsx` numa rota com `notFound()`:** o streaming troca o 404 por 200.
- **`executarAcaoComSessao`** (`apps/web/lib/sessao-action.ts`): a operação passada a ele não pode chamar `redirect()` por dentro, senão o redirect é engolido.
- **Suspense/async no layout:** o fallback precisa ter o mesmo tamanho do conteúdo final, ou dá CLS.
- **Antigravity:**
  - inicie os agentes um de cada vez;
  - se o brief ficar parado no campo de texto, mande `terminal send --enter`; se chegar embaralhado, use `worker-stop` e `--retry-of`;
  - se o Orca reiniciar, os agentes caem: confira o que ficou sem commit na worktree e continue com um agente novo na mesma worktree.
- **Pendências front × contrato** P-32 a P-42 em `docs/pendencias.md`; a do 503 em `/frete/calcular` afeta o carrinho e o checkout.
