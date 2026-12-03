# Marco 4: status em 01/12/2026

Atualizado às 16:25 pelo 6º orquestrador dos Marcos 3 e 4.

## Atualização das 16:25: correções dos testes exploratórios integradas

- **Redesenho do Marco 1 trazido do `origin/main`** (M4-FIX-03, merge `ea797af`): `/conta` e as outras telas agora seguem o protótipo novo, com Privacidade e LGPD e os itens do M3/M4 encaixados na `AreaConta`.
- **Testes exploratórios por papel** (relatórios em `docs/piloto-loop/testes-exploratorios/`) e as correções de cada defeito achado:
  - M4-FIX-05 (`e374d61`): menu lateral fixo e largura total no Admin;
  - M4-FIX-06 (`d21ec9c`): operador (sino em `/operacao`, 409 que não some, filtros, paginação);
  - M4-FIX-07 (`28f41f8`): admin (filtro por período e por produto, sino no `/admin`, "Limpar", clique perdido nos formulários, upload de PNG no stub);
  - M4-FIX-08 (`dc8d6d6`): cliente (Confirmar do checkout só habilita com a revisão pronta, sino ao vivo não perde evento SSE, regressão do "0 de 5" em `/enderecos`);
  - M4-FIX-04 (`3786977`): navegação por papel (admin vai para `/admin` e operador para `/operacao/pedidos` depois do login; atalhos "Painel", "Operação" e "Meus pedidos" no cabeçalho; botão para o painel em `/conta`; "Minhas avaliações" no menu; volta correta depois da troca de senha obrigatória; `/carrinho` fechado para papel interno).
- **`verify:main` m4-fixes VERDE** às 16:17 em `3786977`: 491/491 unitários, **216 E2E** (desktop, mobile e Firefox) e LHCI com a Home em **180.316 B** (teto 185.000 B).
- Recado novo ao Caio: **P-46** (card da fila do operador sem itens e destino; falta no contrato `PedidoOperacaoResumoSaida`).
- Métricas em `metricas-marco4.csv` e traços M4-T15..T19 em `tracos-M4.md`.
- **Esperando você:** o merge da `integracao/marco4` em `main` e o push (é o que leva os recados P-43..P-46 ao Caio). WebKit continua sem autorização.

## Atualização das 13:45: Marco 4 COMPLETO no front

- **32 de 32 tarefas integradas.** Depois do OK do dono entraram:
  - M4-27 (`20023bf`): seção Privacidade e LGPD em `/conta`;
  - M4-32 (`9611b4a`): projeto Firefox no Playwright;
  - M4-29 (`cb32fa1`): E2E do fluxo LGPD.
- **`verify:main` m4-final2 VERDE** às 13:43 em `cb32fa1`:
  - 471/471 unitários;
  - **177 E2E** com axe (Chromium desktop, Chromium mobile e Firefox);
  - LHCI com a Home em 181.323 B e LCP de ~0,8 s em todas as rotas.
- **Pendente:**
  - **WebKit (Safari):** não foi autorizado baixar. O projeto entra no `playwright.config.ts` quando o binário for instalado.
  - **Recados ao Caio:** P-45, P-43 e P-44 estão em `docs/mensagens-para-o-caio.md`, com aviso no topo do `README.md`, do `AGENTS.md` e do `CLAUDE.md`. Só chegam a ele depois do merge e do push.
  - **Merge e push:** decisão do dono.

## Histórico: o que ficou pronto de madrugada (05:40)

## Pronto e verificado

- **Marco 3 fechado.** `verify:main` m3-final2 ficou verde às 03:29 e o Marco 3 já foi mergeado na `integracao/marco4`.
- **Marco 4:** 29 de 32 tarefas integradas na `integracao/marco4`:
  - Fase A inteira (painel do Administrador, M4-01..24);
  - M4-25, M4-26 e M4-28 da Fase B;
  - M4-30 e M4-31 da Fase C;
  - correções M4-FIX-01 e M4-FIX-02.
- **`verify:main` m4-final VERDE** às 05:37 em `a581d6e`:
  - lint, typecheck e build verdes;
  - 469/469 unitários e 110 E2E;
  - LHCI mobile com 5 execuções em 4 rotas (tabela abaixo).

| Rota | JS (LHCI) | LCP | CLS |
|---|---|---|---|
| `/` | 181.311 B (teto 185.000 B) | 0,83 s | 0 |
| `/design-system` | 182.104 B (teto 191.000 B) | 0,91 s | 0 |
| `/categorias/informatica` | 182.755 B | 0,81 s | 0 |
| `/produtos/notebook-eletronico-pro-14-16gb` | 253.680 B | 0,83 s | 0 |

O TBT passou de 200 ms em `/`, `/design-system` e `/produtos/…`. É só aviso: o `verify:main` não falha por isso.

- **CSP imposta com nonce** (M4-30):
  - `script-src 'self' 'nonce-…' 'strict-dynamic'`, sem `unsafe-eval` em produção;
  - `style-src 'unsafe-inline'` mantido, porque o `next/image` e os portais do Base UI usam estilo inline (default da pergunta 4);
  - o Zod roda em modo `jitless` para não violar a CSP.
- Métricas em `metricas-marco4.csv` e traços M4-T1..T11 em `tracos-M4.md`.

## Esperando você

1. **M4-27 (aba LGPD em `/conta`) e M4-29 (E2E LGPD):** precisam do seu OK para editar `apps/web/app/(cliente)/conta/**` e da escolha de UX. É a pergunta 2 de `perguntas-dono-marco4.md`.
2. **M4-32 (Chromium, Firefox e WebKit):** só o Chromium está instalado. Para liberar, rode `pnpm --filter web exec playwright install firefox webkit`, que baixa os navegadores (algumas centenas de MB), e diga OK.
3. **Perguntas 1, 3 e 4** de `perguntas-dono-marco4.md`: os defaults já foram aplicados. Confirme ou mude.
4. **Reavaliar o loop:**
   - a mediana do lead time ficou acima de 18,7 min, inflada pela espera dos verify em lote;
   - o loop barrou o defeito WCAG 2.5.3 (M3-25);
   - o E2E da M4-24 revelou o defeito do 409 efêmero (M4-T5).
5. **Curadoria do M4-T8:** a contagem "Estornos com falha" da `/admin/pedidos` lê campos que não estão no contrato. Falar com o Caio.
6. **Merge e push:** o merge do Marco 4 em `main`/`integracao/marcos` e o push são decisão sua. Nada foi enviado ao remoto.
