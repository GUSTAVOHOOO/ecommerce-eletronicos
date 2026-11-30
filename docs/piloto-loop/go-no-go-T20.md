# Relatório Go / No-Go — Piloto do Self-Improving Loop (T20)

> **Escopo:** avaliação final do piloto do *self-improving loop* no front-end (`apps/web`) sobre as 18 micro-tarefas do Marco 1 (`MT-01` a `MT-18`).
> **Fontes de dados:** [`metricas-piloto.csv`](metricas-piloto.csv) (`S0`, `S1`, `S4`), [`pass3-execucoes.csv`](pass3-execucoes.csv) (`18` execuções do Lote C), [`tracos-S1.md`](tracos-S1.md), [`funil-curadoria.md`](funil-curadoria.md), [`baseline-marco1.md`](baseline-marco1.md) (§5.3) e histórico Git da branch (`MT-01`..`MT-18`, `MT-18b`, `C1`, `F1`, `F2`, `F3`).

---

## 1. Veredito: **Go com condições**

**Decisão:** manter o *self-improving loop* ativo no Marco 2 **em modo supervisionado** (preservando todo o piso determinístico — `verify:tarefa`, `verify:main`, hooks, ESLint, stub + Prism e Lighthouse CI — e a memória curada em `.claude/rules/` e `apps/web/AGENTS.md`), **sem** ligar modo autônomo irrestrito nem crítico visual VLM.

**Por que não é `Go` pleno:** pelos critérios objetivos da Seção 5.3 de [`baseline-marco1.md`](baseline-marco1.md), o piloto **estourou o gatilho de *lead time*** no Lote B (`+50,0%` na mediana, acima do teto de `+10%`), teve *flake* alto durante o Lote C (`33,3%` na mediana antes das correções `F1`–`F3`), teve `1` retrabalho em `S1` (`MT-18` → `MT-18b`) e ficou sem medir `custo_usd`, revisão humana, `lead_time_min` de `S4` e holdouts visuais em Docker.

**Por que não é `No-Go` imediato:** o loop encontrou e bloqueou **problemas reais que o modo sem loop não pegaria** (um erro `503` mascarado na camada BFF, uma regressão de bundle JS na Home, uma condição de corrida real de `useTransition` no React 19 e 3 fontes de instabilidade de testes), manteve o tamanho dos PRs dentro do teto (`≤ 250 LOC`), alcançou `5/6` tarefas com `pass^3 = 1` (`17/18` execuções aprovadas), manteve **zero escapes** para `apps/api/` ou `packages/contrato/`, e zerou o *flake* na última tarefa após `F3` (`MT-17`: `0,0%`). Além disso, o *lead time* pós-curadoria (`S4`) ainda não foi cronometrado.

### 1.1 Aplicação dos critérios da Seção 5.3 (`baseline-marco1.md`)

| Critério (Seção 5.3) | Meta | Medido | Passou? |
|---|---|---|---|
| **Lead time ponta a ponta** (`lead_time_min`) | `≤` baseline `S0` (`17 min`; meta `-15%` ou neutro com ganho de estabilidade; gatilho No-Go: `> +10%`, i.e., `> 18,7 min`) | `S0`: mediana **17 min** (`16–24`). `S1`: mediana **25,5 min** (`22–49`, **+50,0%**; sem `MT-18`: **22 min**, **+29,4%**). `S4`: **não medido** (vazio no CSV). | **Não** (`S1` acima de `+10%`; `S4` não medido) |
| **Aprovação na 1ª tentativa** (`aprovado_primeira`) | `≥` baseline `S0` (`100%`) e `≥ 80%` na Cadência 1–2 | `S0`: **6/6 (100,0%)**. `S1`: **5/6 (83,3%)** (`MT-18` barrada no LHCI). `S4`: **5/6 (83,3%)** (`MT-09` falhou em `r3`). `S1+S4`: **10/12 (83,3%)**. | **Parcial** (bateu `≥ 80%`, ficou abaixo de `S0`, mas `S0` não tinha LHCI) |
| **Retrabalho pós-merge** (`retrabalho_30d`) | `≤` baseline `S0` (`0`); piora aciona No-Go | `S0`: **0**. `S1`: **1** (`MT-18` → `MT-18b`, regressão de JS barrada antes de avançar). `S4`: **0** (medição imediata; janela de 30 dias ainda não transcorreu). | **Não / Incompleto** (`1` em `S1`, embora preventivo; 30d não medidos) |
| **Consistência `pass^3`** (`Lote C / S4`) | Estável nas 6 tarefas fixas do Lote C | **5/6 tarefas (83,3%)** com `pass^3 = 1` (`MT-04`, `MT-07`, `MT-13`, `MT-14`, `MT-17` = `3/3`; `MT-09` = `2/3`). Nas 18 execuções: **17/18 (94,4%) PASS** e **1/18 (5,6%) FAIL**. | **Sim, com ressalvas** (repetição 1× por flake alheio e mudança de prompt na `MT-13`) |
| **Tamanho do PR** (`loc_pr`) | Mediana `≤ 200–250 LOC` | `S0`: mediana **222 LOC** (`178–238`). `S1`: mediana **239,5 LOC** (`194–429`; sem `MT-12`: **237 LOC**). `S4`: mediana **219 LOC** (`200–250`). `S1+S4`: **230,5 LOC**. | **Sim** (todas as medianas `≤ 250 LOC`) |
| **Tempo de revisão humana** (`minutos_revisao`) | `≤` baseline `S0` | `S0`: mediana **3 min** (`3–3`). `S1`: mediana **3 min** (`3–8`, média `4,0 min`). `S4`: **não medido**. **Ressalva:** mediu a revisão automatizada do coordenador, não revisão humana. | **Não medido (humano)** (empatou em `3 min` na mediana do coordenador) |
| **Taxa de instabilidade** (`flake_pct`) | `< 2%` | `S0`: mediana **0,0%**. `S1`: mediana **0,0%** no CSV (traço 14 registrou EPERM no Windows em 3 de ~8 `verify:main`). `S4`: mediana **33,3%** (média **38,9%**, faixa `0,0%–66,7%`), caindo para **0,0%** na `MT-17` após `F1`–`F3`. | **Não** no Lote C (`33,3% >> 2%`; pós-F3 sinalizou `0,0%`, mas falta confirmar) |
| **Custo em USD / tokens** (`custo_usd`) | Acompanhar no Eixo 4 (evitar custo oculto) | `0,00` em todas as 18 linhas (Antigravity não expõe custo). | **Não medido** |
| **Holdouts visuais e fronteira** | Holdouts ativos em Docker + `0` escapes para `apps/api` / `packages/contrato` | **0 escapes** fora de `apps/web/`. Holdout visual (`test:e2e:holdout`): **não rodou** (sem baselines Docker). Parecer do Caio sobre CI/governança ainda aberto. | **Parcial** (fronteira 100% preservada; visual **não medido**) |

### 1.2 Como os critérios "não medidos" afetam o veredito

Quatro lacunas impedem dar `Go` pleno agora e obrigam a manter o veredito em **Go com condições**:
1. **`lead_time_min` ausente em `S4`:** o único dado de tempo com loop vem de `S1` (antes da curadoria `C1` e das correções `F1`–`F3`). Não há prova ainda de que a curadoria reduziu o tempo ponta a ponta para perto de `17 min`.
2. **`custo_usd` não medido (`0,00`):** como o Lote C teve mediana de `3` voltas nas execuções medidas e exigiu repetições por flake, não sabemos o custo financeiro/de tokens por tarefa.
3. **`minutos_revisao` humana não medida:** o valor de `3 min` reflete o coordenador automatizado, não a fadiga de revisão humana que o piloto precisava monitorar.
4. **Holdout visual e janela de 30 dias não cumpridos:** regressões puramente visuais continuam sem oráculo automático até gerar as imagens-referência no Docker, e `retrabalho_30d` ainda não passou por 30 dias reais de uso.

**Condições de saída (e gatilho de rollback para `No-Go` no Marco 2):**
1. Cronometrar `lead_time_min` e `minutos_revisao` humana real no próximo lote (pós-`C1`/`F3`); se a mediana de *lead time* seguir `> +10%` acima de `17 min` sem defeitos relevantes barrados que justifiquem o custo, **desligar o loop iterativo** e manter apenas o piso determinístico (`verify:main`, ESLint, testes BFF, Playwright a11y e holdouts).
2. Confirmar `flake_pct < 2%` em um lote completo após `F1`/`F2`/`F3`.
3. Registrar um proxy de custo por tarefa (número de voltas, duração do worker ou tokens, se disponíveis) no CSV.
4. Rodar a próxima curadoria quinzenal (traços pendentes `#7`, `#14`, `#15`, `#16` e o teto de LOC por tarefa) e gerar os baselines visuais em Docker Linux.

---

## 2. Comparação Lote A × Lote B × Lote C nos 4 Eixos

Todos os números abaixo foram recalculados diretamente de [`metricas-piloto.csv`](metricas-piloto.csv) e [`pass3-execucoes.csv`](pass3-execucoes.csv).

| Eixo | Métrica | Lote A — `S0` (`sem_loop`, n=6) | Lote B — `S1` (`com_loop`, n=6) | Lote C — `S4` (`benchmark_pass3`, n=6 tarefas / 18 exec.) | Leitura comparativa |
|---|---|---|---|---|---|
| **1. Lead time** | `lead_time_min` — **mediana** (média \| faixa) | **17 min** (`18,0` \| `16–24`) | **25,5 min** (`29,0` \| `22–49`) | **Não medido** | `S1` subiu **+50,0%** na mediana (`+29,4%` mesmo tirando `MT-18`, que ficou em `49 min` com `MT-18b`). |
| **2. Estabilidade** | `aprovado_primeira` | **6/6 (100,0%)** | **5/6 (83,3%)** | **5/6 (83,3%)** *(17/18 exec., 94,4%)* | `S1` e `S4` ficaram acima da meta `≥ 80%`, mas abaixo de `S0` (onde não havia LHCI nem 3× `pass^3`). |
| **2. Estabilidade** | `retrabalho_30d` (soma) | **0** | **1** (`MT-18` → `MT-18b`) | **0** *(imediato)* | O único `1` em `S1` foi um bloqueio preventivo do LHCI antes de seguir adiante. |
| **3. Consistência** | `pass^3` (`pass_3 = 1`) | `NA` | `NA` | **5/6 (83,3%)** | `MT-04`, `MT-07`, `MT-13`, `MT-14` e `MT-17` passaram `3/3`; apenas `MT-09` fechou `2/3`. |
| **4. Custo / Revisão** | `loc_pr` — **mediana** (média \| faixa) | **222 LOC** (`216,7` \| `178–238`) | **239,5 LOC** (`259,7` \| `194–429`) | **219 LOC** (`222,3` \| `200–250`) | Mediana `≤ 250 LOC` em todos os lotes. Em `S1`, `MT-12` teve `429 LOC` por incluir `209` linhas de remoção da `app/page.tsx` antiga (sem `MT-12`, mediana = `237 LOC`). |
| **4. Custo / Revisão** | `custo_usd` — **mediana** | **Não medido** (`0,00`) | **Não medido** (`0,00`) | **Não medido** (`0,00`) | Antigravity não expõe custo em USD/tokens. |
| **4. Custo / Revisão** | `minutos_revisao` — **mediana** (média \| faixa) | **3 min** (`3,0` \| `3–3`) | **3 min** (`4,0` \| `3–8`) | **Não medido** | Mediana empatada em `3 min` (média `+33,3%` por `MT-12` com `4 min` e `MT-18` com `8 min`), mas mede o coordenador automatizado, não revisão humana. |
| **4. Custo / Revisão** | `flake_pct` — **mediana** (média \| faixa) | **0,0%** (`0,0%` \| `0–0%`) | **0,0%** (`0,0%` \| `0–0%`) | **33,3%** (`38,9%` \| `0,0–66,7%`) | O estresse de 18 execuções no Lote C expôs 3 flakes reais (`F1`–`F3`); após `F3`, `MT-17` fechou em `0,0%`. |

### 2.1 Detalhamento do Benchmark `pass^3` (Lote C — 18 execuções)

Das `18` execuções registradas em [`pass3-execucoes.csv`](pass3-execucoes.csv): **9** foram `PASS` limpos, **2** foram `PASS` com nota (`MT-14 r2` antes da `F3` e `MT-17 r3b` após trava do Antigravity), **6** foram `PASS-flaky` (repetidas uma vez por flake de teste alheio/preexistente) e **1** foi `FAIL` (`MT-09 r3`). Nos `16/18` casos com LOC anotado, a mediana foi **221,5 LOC** (`200–250`); nos `10/18` casos com voltas anotadas, a mediana foi **3 voltas** (`7` com 3 voltas, `2` com 2 voltas, `1` com 1 volta).

| Tarefa | Resultado (`pass^3`) | `loc_pr` (integrado) | `flake_pct` (CSV) | Ocorrências registradas em `pass3-execucoes.csv` |
|---|---|---|---|---|
| `MT-04` (`/verificar-email`) | **3/3 (`pass_3 = 1`)** | `214` | `33,3%` | `r1` e `r2` `PASS` (3 voltas); `r3` `PASS-flaky` (E2E falhou 1×, passou `42/42` na repetição). |
| `MT-07` (alterar senha `/conta`) | **3/3 (`pass_3 = 1`)** | `200` | `66,7%` | `r1` `PASS-flaky` (E2E 1× → `42/42`); `r2` `PASS-flaky` (`EPERM` lock do stub em `sessao-fluxos.spec`); `r3` `PASS`. |
| `MT-09` (form `/enderecos` + CEP) | **2/3 (`pass_3 = 0`)** | `244` | `66,7%` | `r1` `PASS-flaky` (`enderecos-lista` 1× sob carga + `fumaca` dark preexistente); `r2` `PASS-flaky` (`endereco-cep` 1× → `160/160`); **`r3` `FAIL`** (`endereco-cep` falhava sempre na suíte completa por dependência de tempo). |
| `MT-13` (`/busca` facetada) | **3/3 (`pass_3 = 1`)** | `250` | `33,3%` | `r1` e `r3` `PASS`; `r2` `PASS-flaky` (`endereco-cep` da `MT-09` falhou 1× sob carga). A partir daqui passou a exigir suíte inteira verde. |
| `MT-14` (`/categorias/[slug]`) | **3/3 (`pass_3 = 1`)** | `202` | `33,3%` | `r1` e `r3` `PASS`; `r2` `PASS` (antes da `F3`, falhou `2×` só nos testes instáveis de endereço). |
| `MT-17` (PDP frete/specs/avaliações) | **3/3 (`pass_3 = 1`)** | `224` | `0,0%` | `r1`, `r2` e `r3b` `PASS` sem flake (`r3` original travou num diálogo do Antigravity e foi reiniciada como `r3b`). |

---

## 3. O que o loop pegou que o modo sem loop não pegaria

Mesmo com a amostra pequena de 12 tarefas com loop (`S1` + `S4`), o processo capturou problemas concretos de código, performance e confiabilidade que não teriam sido notados no modo sem loop (`S0`):

1. **Bug real de contrato BFF — `503` de CEP mascarado (`MT-01`, commit `4400a13`):**
   - Ao ampliar a cobertura de borda do cliente BFF (`apps/web/__tests__/erros-api.test.ts`), descobriu-se que `resultadoDeErro()` em `apps/web/lib/erros-api.ts` escondia o código contratual `503 SERVICO_CEP_INDISPONIVEL` atrás do desvio genérico `status >= 500`. Os testes anteriores só conferiam a contagem das 63 chaves sem invocar a função pública com o status HTTP real. O bug foi corrigido no próprio `4400a13` e virou regra em `.claude/rules/web-testes-vitest.md` na curadoria `C1` (`960a045`).
2. **Regressão real de tamanho de JavaScript na Home (`MT-18` → `MT-18b`, commits `316ddab` e `41494ba`):**
   - A primeira entrega do comparador (`316ddab`) passou em lint, tipos, unitários e build, mas foi **barrada no `verify:main` pelo Lighthouse CI**: colocar a barra do comparador no layout `(loja)` e manter `CardProduto` inteiro como `'use client'` subiu o JS inicial de `/` para **189.324 B**, ultrapassando o teto de **185.000 B**. A correção `MT-18b` (`41494ba`) separou `BarraComparacao.tsx` com carregamento sob demanda (`React.lazy` + `Suspense`) e extraiu apenas as ações interativas do card (`AcoesCardProduto.tsx`), baixando `/` para **184.173 B** sem relaxar o teto. No modo `S0` (sem `verify:main`/LHCI), essa regressão teria entrado direto.
3. **Condição de corrida real de `useTransition` no React 19 (`MT-09` → `F3`, commits `29c3b1f` e `8248f90`):**
   - A reprovação de `MT-09 r3` (`1013553`) e o flake sob carga em `apps/web/__tests__/endereco-cep.test.tsx` levaram à investigação `F3` (`8248f90`). Não era só teste frágil: em `apps/web/app/(cliente)/enderecos/endereco-form.tsx`, `setManual(true)` e `setAvisoCep(...)` após `await consultarCep()` rodavam na *lane* urgente enquanto `buscando` (`isPending` de `useTransition`) ainda permanecia `true`, mantendo `Logradouro` bloqueado no exato render em que o aviso `role="alert"` já aparecia. Um único teste isolado sem carga não pegava essa corrida.
4. **Duas falhas intermitentes de infraestrutura/a11y corrigidas na raiz (`F1` `9abe276` e `F2` `e9385f2`):**
   - **`F1` (`9abe276`):** no Windows, a trava de arquivo do stub E2E falhava com `EPERM` no NTFS (`3` de `~8` execuções do `verify:main`), sofria *starvation* com vários workers e removia trava alheia no `afterEach`. Foi centralizada em `apps/web/e2e/helpers/trava-stub.ts` com fila FIFO, verificação de posse por token e retentativa para `EPERM`/`EBUSY`/`EACCES`.
   - **`F2` (`e9385f2`):** `fumaca.spec.ts` no tema Escuro acusava falso erro de contraste (`1,02–2,54:1`) porque o `axe-core` auditava o texto enquanto a transição CSS de `120 ms` ainda interpolava as cores. Corrigido em `apps/web/e2e/helpers/a11y.ts` aguardando `document.getAnimations()` antes de rodar o `axe`.
5. **Aprendizado convertido em código antes de prosa (`C1`, commit `960a045`):**
   - Na 1ª curadoria sobre os `13` traços iniciais de [`tracos-S1.md`](tracos-S1.md), `11` foram aplicados seguindo a hierarquia de [`funil-curadoria.md`](funil-curadoria.md): `3` viraram automação em scripts (`cadencia1-check.mjs` passou a reportar LOC da tarefa contra o teto; `verify-main.mjs` passou a limpar `apps/web/.next/types` antes do `typecheck` para evitar falsos erros após remover rotas) e `8` viraram deltas curtos em `.claude/rules/web-bff-e-estilo.md` e `.claude/rules/web-testes-vitest.md`.

---

## 4. Custos do loop

Os ganhos de qualidade acima vieram com custos concretos que explicam por que o veredito ainda não é `Go` pleno:

1. **Mais tempo por tarefa:** no Lote B (`S1`), o *lead time* mediano saltou de **17 min** para **25,5 min** (**+50,0%**; média de `18,0` para `29,0 min`, **+61,1%**). Mesmo retirando a `MT-18` (`49 min`), a mediana das outras 5 tarefas foi **22 min** (**+29,4%**). Parte desse tempo é fixa: cada `verify:main` consome `~3 min` (`2 min 57 s`, dos quais `~1 min 33 s` são do Lighthouse CI).
2. **Mais voltas internas e retrabalho de portão:** nas `10` execuções do Lote C com contagem registrada em [`pass3-execucoes.csv`](pass3-execucoes.csv), **7** precisaram de **3 voltas**, **2** de **2 voltas** e só **1** fechou em **1 volta** (mediana de **3 voltas**). Na `MT-18`, corrigir a regressão do Lighthouse (`MT-18b`) levou o *lead time* a `49 min` e o tempo de revisão do coordenador a `8 min`.
3. **Investimento de estabilização de testes instáveis:** o estresse das 18 rodadas do Lote C fez o *flake* saltar para mediana **33,3%** (`6` execuções `PASS-flaky` com repetição + `2` falhas pré-`F3` na `MT-14 r2`) e exigiu **3 commits extras de manutenção** (`F1` `9abe276`, `F2` `e9385f2`, `F3` `8248f90`) fora do backlog de produto. É um custo inicial que tende a se amortizar (como mostrou `MT-17` em `0,0%`), mas pesou no piloto.
4. **Custo em USD/tokens desconhecido:** com `custo_usd = 0,00` por limitação da ferramenta, cada volta adicional e cada repetição por flake tem um custo real de tokens que ainda não aparece na planilha.

---

## 5. Ressalvas de método

As conclusões deste relatório precisam ser lidas com as seguintes limitações registradas durante o piloto:

1. **`custo_usd` não medido:** o Antigravity não expõe o custo de tokens/USD por tarefa, então a coluna ficou em `0.00` em todas as 18 linhas do CSV.
2. **`minutos_revisao` não é revisão humana:** os números de `S0` (`3 min`) e `S1` (`3–8 min`) representam a revisão automatizada do coordenador, não o tempo de um humano lendo o diff. Em `S4`, a coluna ficou vazia.
3. **Definição e lacuna de `lead_time_min`:** em `S0` e `S1`, o tempo foi medido do início do worker até a integração + `verify`; em `S4`, não foi registrado no CSV.
4. **Mudança de condição no meio do benchmark (`Lote C`):** a partir da `MT-13`, a instrução enviada aos workers passou a exigir explicitamente "testes passando na suíte inteira" (lição da `MT-09 r3`), o que altera a condição experimental entre a primeira metade (`MT-04`, `MT-07`, `MT-09`) e a segunda (`MT-13`, `MT-14`, `MT-17`).
5. **Política de repetição para flake alheio:** no Lote C, execuções que falharam apenas por teste instável alheio/preexistente foram repetidas uma vez (registradas como `PASS-flaky` em [`pass3-execucoes.csv`](pass3-execucoes.csv)). Sem essa política, a taxa bruta de `pass^3` teria sido muito menor antes das correções `F1`–`F3`.
6. **Interrupção operacional na `MT-17 r3`:** a execução `MT-17 r3` original travou num diálogo do Antigravity e precisou ser reiniciada como `MT-17 r3b` (`b0cc2b7`).
7. **Holdout visual não executado:** `test:e2e:holdout` deu *skip* durante todo o piloto porque as imagens-referência `.png` ainda não foram geradas em Docker Linux.
8. **Teto de LOC no `verify:tarefa`:** o script `cadencia1-check.mjs` usou o teto padrão de `250 LOC` em vez do `max_loc` específico de cada micro-tarefa (ex.: `180`, `200`, `220`, `240` definidos em [`baseline-marco1.md`](baseline-marco1.md)) — traço pendente de correção.
9. **Comparação entre conjuntos diferentes de tarefas:** conforme previsto no protocolo (`baseline-marco1.md` §2), Lote A (`S0`) e Lote B (`S1`) são tarefas disjuntas, não as mesmas tarefas repetidas. Diferenças de complexidade (ex.: `MT-12` com remoção de `209` linhas legadas; `MT-18` mexendo no layout global e disparando LHCI) afetam diretamente a comparação de tempo e LOC.
10. **Janela de 30 dias e revisão com Caio:** todo o piloto foi executado entre `29/11/2026` e `30/11/2026`, então `retrabalho_30d` ainda não reflete 30 dias reais pós-merge; a revisão conjunta com Caio (`@maiocacedo`) sobre `oasdiff`, fila cruzada e propostas de CI/governança permanece pendente.

---

## 6. Próximos passos recomendados

Para fechar as condições do veredito no início do Marco 2 (em ordem prática):

1. **Rodar a próxima curadoria quinzenal (`C2`) seguindo [`funil-curadoria.md`](funil-curadoria.md):**
   - **Traços `#14`, `#15` e `#16` de [`tracos-S1.md`](tracos-S1.md)** (já corrigidos em código por `F1`, `F2` e `F3`): promover em deltas de 1–3 linhas para `.claude/rules/web-e2e-playwright.md` (uso obrigatório de `trava-stub.ts` e de `definirTema()`/`executarAuditoriaA11y()` aguardando transições CSS), `.claude/rules/web-bff-e-estilo.md` (não misturar `setState` urgente pós-`await` com `isPending` de `useTransition`) e `.claude/rules/web-testes-vitest.md` (`findBy*`/`waitFor` + evitar `vi.resetAllMocks()` com mocks de módulo).
   - **Traço `#7` (quarentena):** reavaliar na próxima quinzena se o empate de `iat` em segundos no stub reaparecer; se não repetir, descartar.
   - **Novo traço do teto de LOC (Camada 0 / script):** ajustar `scripts/front-loop/cadencia1-check.mjs` (e a chamada de `verify:tarefa`) para aplicar o `max_loc` específico de cada tarefa (ou parâmetro explícito da tarefa) em vez de cair no padrão fixo `250`.
   - Rodar `pnpm --filter web run test:mutation` (StrykerJS incremental) como parte do ritual quinzenal.
2. **Gerar os baselines visuais em Docker Linux:** executar `scripts/front-loop/playwright-docker.sh` para criar as imagens-referência de `apps/web/e2e/holdout/visual-design-system.spec.ts`, ativando de fato o holdout visual no `verify:main`.
3. **Fechar a telemetria de custo, tempo e revisão humana no Marco 2:**
   - Voltar a preencher `lead_time_min` em todas as tarefas pós-`C1`/`F3` para checar se a mediana converge para `≤ 18,7 min` (`+10%` sobre `17 min`).
   - Medir `minutos_revisao` humana real (separado do tempo de execução do coordenador).
   - Enquanto o Antigravity não expuser `custo_usd`, registrar um proxy consistente (número de voltas + duração do worker) junto à planilha do piloto.
4. **Confirmar `flake_pct < 2%` e aplicar a regra de rollback se necessário:** acompanhar o primeiro lote completo do Marco 2 pós-`F3`. Se *flake* voltar acima de `2%` ou *lead time* continuar `> +10%` sem ganho líquido de defeitos barrados, acionar o rollback para **No-Go** (desligar o loop iterativo e manter intacto o piso determinístico).
5. **Alinhar governança/CI com Caio (`PRECISA DO CAIO`) e testar sandbox em Linux/WSL2:** validar com `@maiocacedo` o particionamento de `CODEOWNERS` e as propostas de CI (`oasdiff`, `web-e2e`, `web-agent-pr.yml`) já documentadas em `docs/piloto-loop/`, e testar `scripts/front-loop/run-autonomous-wsl.sh` em WSL2 real antes de qualquer rodada autônoma.
