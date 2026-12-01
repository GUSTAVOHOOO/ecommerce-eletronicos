TAREFA M4-FIX-08 (Marco 4 do front) — Corrigir os defeitos 1, 3 e 4 do teste exploratorio do Cliente. Modo: COM loop (envolve SSE). Modelo: gemini-4-neon-high.

FONTE: leia inteiro `docs/piloto-loop/testes-exploratorios/cliente.md` desta worktree (secao "Defeitos"). ATENCAO: o teste rodou ANTES do redesenho do Marco 1 entrar (M4-FIX-03, ja integrado nesta base). Reproduza cada defeito nesta base antes de corrigir; se algum ja nao acontecer, registre no worker_done e nao mexa. O defeito 2 (links de navegacao) NAO entra: vai para a M4-FIX-04.

1. [Alta] Defeito 1: `/enderecos` mostra "0 de 5" e esconde os enderecos que a conta ja tem, enquanto `GET /conta/enderecos` devolve 2 e o `/checkout` mostra "Casa" e "Trabalho". Depois de 3 cadastros pela UI, o 4o toma 409 de limite.
   - Ache a causa real: leitura do BFF, cache, a lista renderizada pelo redesenho ou o stub/Prism.
   - Corrija para que a pagina mostre todos os enderecos da conta e conte o limite de 5 certo (`UC-CON-06`, `TC-CON-11`).
   - Autorizacao do coordenador: esta tarefa PODE editar `apps/web/app/(cliente)/enderecos/**` e `apps/web/lib/enderecos*.ts`, so para este defeito, preservando o redesenho.
2. [Media] Defeito 3: na Etapa 4 do checkout, o botao "Confirmar Pedido" fica habilitado enquanto a revisao carrega (`components/checkout/EtapaRevisao.tsx`, ~linha 109). Desabilite (`disabled` + `aria-disabled`) enquanto `estado.status !== 'pronto'` e mostre o estado de carregamento acessivel. O alerta "Aguarde o carregamento..." deixa de ser necessario.
3. [Media] Defeito 4: `components/notificacoes/SinoAoVivo.tsx` descarta uma notificacao SSE que chega durante o `revalidatePath` de uma Server Action. A referencia nova de `itensIniciais` zera `recebidas`, e `vistosRef`/`ultimaSequencia` impedem reprocessar o evento.
   - Corrija a reconciliacao: ao chegar `itensIniciais` novo, mescle com o que veio por SSE e ainda nao esta nele, deduplicando por id, em vez de zerar.
   - Mantenha o padrao das ilhas SSE (`router` em ref, assinatura com dependencias vazias, primeira abertura ignorada; traco M3-T7).
   - Outro agente (M4-FIX-07) pode mexer em `SinoNotificacoes.tsx` (so no mapeamento do ADMINISTRADOR): NAO mexa nesse arquivo.

TESTES:
- unitarios: a reconciliacao do `SinoAoVivo` (evento SSE durante a troca de `itensIniciais` nao se perde nem duplica), o botao da `EtapaRevisao` e a contagem de `/enderecos`;
- E2E: estenda `e2e/enderecos.spec.ts` com uma conta que ja tem enderecos (a lista aparece e o limite conta certo). Para o sino, se possivel, um E2E que dispara uma Server Action e um evento SSE quase juntos. NUNCA use `MutationObserver` para pegar alerta (traco M4-T5).

VERIFICACAO:
- loop: `pnpm --filter web run verify:tarefa -- --base-ref $(git merge-base HEAD integracao/marco4) --max-loc 230`;
- antes do commit: `pnpm --filter web build`;
- E2E em portas proprias, NUNCA 3000/3100/4010/4011: `e2e/enderecos.spec.ts`, `e2e/checkout*.spec.ts`, `e2e/notificacoes*.spec.ts` e o que voce criar, nos projetos `desktop`, `mobile` e `firefox`, com N sorteado. Antes, confira com `Get-NetTCPConnection` que a porta esta livre.

Arquivos (lista fechada):
- `apps/web/app/(cliente)/enderecos/**` e `apps/web/lib/enderecos*.ts` (so o defeito 1);
- `apps/web/components/checkout/EtapaRevisao.tsx`;
- `apps/web/components/notificacoes/SinoAoVivo.tsx`;
- stub em `apps/web/e2e/mocks/**`, se a causa do defeito 1 estiver la;
- testes em `apps/web/__tests__/**` e `apps/web/e2e/**`.

Teto: 230 LOC.

ENTREGA: UM commit (`fix(web): corrigir enderecos, revisao do checkout e sino ao vivo do teste exploratorio`), sem push. No worker_done informe:
- o hash do commit e os arquivos alterados;
- a causa de cada defeito;
- as voltas do `verify:tarefa`;
- os resultados por projeto;
- a secao "traco".


REGRAS COMUNS (Marco 4 — tarefa COM loop):
- Voce roda numa WORKTREE FILHA (branch propria) criada a partir de integracao/marco4. Trabalhe e escreva SO nela.
- ANTES de codar, siga a memoria do loop: leia apps/web/AGENTS.md inteiro; as regras de .claude/rules/ cujo `paths:` cobre os arquivos que voce vai mexer; e o roteador .claude/skills/frontend-web/SKILL.md, abrindo SO as references/ do assunto da sua tarefa (para testes E2E/a11y, .claude/skills/e2e-a11y-audit/SKILL.md).
- Fontes da tarefa: docs/piloto-loop/plano-marco4.md (secao 1 e a descricao da SUA tarefa na secao 3: escopo, caminhos, criterio, teto de LOC); docs/plano-de-implementacao.md secao 9.2 (linha da sua entrega M4-FE-0X); DESIGN.md e o prototipo citado em docs/prototipos/ (admin.html, home.html); docs/frontend.md por trechos (secao 7.3 para upload multipart, secao 8.4 para o Painel do Administrador, secao 10.2 para CSP); docs/frontend-cache.md; packages/contrato/openapi.yaml (so leitura) para as operacoes usadas. Ao implementar um caso de uso (UC-*), leia o fluxo principal E todas as extensoes e os fluxos de ligacao com outras telas.
- A API real do Marco 4 nao existe: o front roda contra o stub (apps/web/e2e/mocks/). Nos unitarios, simule fetch; so use o stub em E2E.
- CICLO DO LOOP: no inicio guarde a base da sua worktree com `git merge-base HEAD integracao/marco4` (um hash). A cada volta de edicao rode `pnpm --filter web run verify:tarefa -- --base-ref $(git merge-base HEAD integracao/marco4) --max-loc <teto da sua tarefa>` (ou passe o hash salvo). Sem --base-ref o script mede contra integracao/marcos e conta linhas de outras tarefas. Se falhar, corrija e repita (no maximo 5 voltas; se a mesma falha repetir 2 voltas seguidas, pare e explique no worker_done). NAO rode `verify:main` (o coordenador roda ao integrar; ha ate 3 agentes em paralelo). Antes do commit rode tambem `pnpm --filter web build`.
- Se a tarefa pedir teste E2E, rode so o arquivo novo e SEMPRE em portas proprias, nunca nas fixas 3000/3100/4010/4011 (sao do `verify:main` dos orquestradores; usa-las derruba a verificacao de outra worktree). Antes do comando, sorteie um numero N entre 1 e 89 e defina, no mesmo shell: `$env:PLAYWRIGHT_PORT = 3200 + N; $env:PRISM_PORT = 5000 + 2*N; $env:STUB_API_PORT = 5001 + 2*N; $env:STUB_API_URL = "http://127.0.0.1:$env:STUB_API_PORT"` (os specs E2E chamam o stub por STUB_API_URL; sem ela o /__reset cai no stub de outra worktree). Depois: `pnpm --filter web exec playwright test <arquivo> --project=desktop` e diga o resultado e as portas usadas. Se alguma porta estiver ocupada, sorteie outro N; nunca mate processos alheios.
- Escopo: so apps/web/ (fora apps/web/e2e/holdout/** e apps/web/e2e/__screenshots__/**). NUNCA edite apps/api/**, packages/contrato/**, infra/**, .github/**, .claude/**, pnpm-lock.yaml, apps/web/app/(cliente)/enderecos/**, nem instale dependencias. apps/web/app/(cliente)/conta/** e components/CabecalhoVitrine.tsx so se a sua tarefa disser explicitamente (e apps/web/app/(cliente)/conta/** exige OK previo do dono).
- SO ESTE REPOSITORIO: nada de configuracao global (~/.claude, ~/.codex, ~/.gemini, agy, git config --global, npm/pnpm -g).
- Se node_modules faltar: `pnpm install --frozen-lockfile` na raiz da worktree.
- Respeite o teto de LOC da sua tarefa. Nao implemente nada de outras tarefas; se faltar algo de uma tarefa anterior, registre no worker_done.
- APRENDIZADO: se voce errou algo que uma regra teria evitado, NAO edite regras; descreva o erro e a regra sugerida numa secao "traco" do worker_done (o coordenador faz a curadoria).
- LIMITES: no maximo ~40 minutos e 50% da sua janela de contexto. Se chegar perto, pare, commite o que estiver consistente e mande worker_done dizendo o que falta.
- No fim: UM commit (Conventional Commits em portugues, ex.: "feat(web): ..."), sem push. worker_done com: hash, arquivos alterados, `git diff --shortstat HEAD~1 -- apps/web`, quantas voltas de verify:tarefa (e quais falharam), resultado do build, desvios e o "traco".
