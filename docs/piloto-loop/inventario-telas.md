# Inventário de Telas e Rotas do Front-end (`apps/web`)

## Resumo

Foram mapeadas **47 telas e rotas de UI/estado previstas** para o front-end (44 rotas `page.tsx` e 3 rotas/arquivos de estado: `not-found.tsx`, `error.tsx`/`global-error.tsx` e `/sessao-expirada`), cruzando `docs/plano-de-implementacao.md`, `docs/frontend.md`, `docs/prototipos/index.html` e `docs/casos-de-uso/README.md` contra os arquivos existentes em `apps/web/app/**`.
Desse total, **17 estão FEITAS** (4 do Marco 0 e 13 do Marco 1, correspondendo aos 14 `page.tsx` existentes mais `not-found.tsx`, `error.tsx`/`global-error.tsx` e `sessao-expirada/route.ts`), **0 estão FALTANDO** do Marco 0 ou Marco 1, e **30 são FUTURAS** (4 do Marco 2, 9 do Marco 3 e 17 do Marco 4).
Todas as 13 páginas HTML de `docs/prototipos/` (além de `_base.html`) possuem rota prevista nos Marcos, portanto não há nenhuma tela **SO NO PROTOTIPO**.
As rotas puramente técnicas sem tela (`imagens/[arquivo]/route.ts` feita no M1; `api/notificacoes/stream/route.ts` no M2; `api/admin/produtos/[id]/imagens/route.ts`, `robots.ts` e `sitemap.ts` no M4) não entram na contagem de telas.

## Inventário Completo

| Rota/tela | Marco | Status | Prototipo | Fonte (doc:linha) |
|---|---|---|---|---|
| `/design-system` (`(interno)/design-system/page.tsx`) | Marco 0 (`M0-FE-05`) | FEITA | `index.html` | `docs/plano-de-implementacao.md:131,165` |
| `not-found.tsx` (global e `produtos/[slug]`) | Marco 0 (`M0-FE-04`) | FEITA | SEM PROTOTIPO | `docs/plano-de-implementacao.md:164`; `docs/frontend.md:108` |
| `error.tsx` / `global-error.tsx` (global e `(loja)`) | Marco 0 (`M0-FE-04`) | FEITA | SEM PROTOTIPO | `docs/plano-de-implementacao.md:164`; `docs/frontend.md:109-110` |
| `/acesso-negado` (`page.tsx`) | Marco 0 (`M0-FE-04`) | FEITA | SEM PROTOTIPO | `docs/plano-de-implementacao.md:164`; `docs/frontend.md:115-116,253` |
| `/sessao-expirada` (`route.ts` → `/login?expirou=1`) | Marco 1 (`M1-FE-02`) | FEITA | SEM PROTOTIPO | `docs/plano-de-implementacao.md:236`; `docs/frontend.md:113-114,252` |
| `/login` | Marco 1 (`M1-FE-03`) | FEITA | SEM PROTOTIPO | `docs/plano-de-implementacao.md:237`; `docs/frontend.md:143,217` |
| `/cadastro` | Marco 1 (`M1-FE-03`) | FEITA | SEM PROTOTIPO | `docs/plano-de-implementacao.md:237`; `docs/frontend.md:144,218` |
| `/verificar-email` | Marco 1 (`M1-FE-03`) | FEITA | SEM PROTOTIPO | `docs/plano-de-implementacao.md:237`; `docs/frontend.md:145,219` |
| `/recuperar-senha` | Marco 1 (`M1-FE-03`) | FEITA | SEM PROTOTIPO | `docs/plano-de-implementacao.md:237`; `docs/frontend.md:146,220` |
| `/trocar-senha-obrigatoria` | Marco 1 (`M1-FE-03`) | FEITA | SEM PROTOTIPO | `docs/plano-de-implementacao.md:237`; `docs/frontend.md:147,221` |
| `/conta` *(base M1; aba LGPD no M4)* | Marco 1 (`M1-FE-04`) / Marco 4 (`M4-FE-04`) | FEITA *(base M1)* | SEM PROTOTIPO *(`conta.html` em andamento)* | `docs/plano-de-implementacao.md:238,554`; `docs/frontend.md:162,231` |
| `/enderecos` | Marco 1 (`M1-FE-04`) | FEITA | SEM PROTOTIPO *(`conta.html` em andamento)* | `docs/plano-de-implementacao.md:238`; `docs/frontend.md:159,228` |
| `/` (`(loja)/page.tsx`) | Marco 1 (`M1-FE-05`) | FEITA | `home.html` | `docs/plano-de-implementacao.md:239`; `docs/frontend.md:131,210` |
| `/busca` | Marco 1 (`M1-FE-05`) | FEITA | `listagem.html` | `docs/plano-de-implementacao.md:239`; `docs/frontend.md:133,211` |
| `/categorias/[slug]` | Marco 1 (`M1-FE-05`) | FEITA | `listagem.html` | `docs/plano-de-implementacao.md:239`; `docs/frontend.md:135,212` |
| `/produtos/[slug]` | Marco 1 (`M1-FE-06`) | FEITA | `pdp.html` | `docs/plano-de-implementacao.md:240`; `docs/frontend.md:137,213` |
| `/comparar` | Marco 1 (`M1-FE-06`) | FEITA | `comparar.html` | `docs/plano-de-implementacao.md:240`; `docs/frontend.md:138,214` |
| `/carrinho` | Marco 2 (`M2-FE-01`) | FUTURA | `carrinho.html` | `docs/plano-de-implementacao.md:344`; `docs/frontend.md:139,215` |
| `/checkout` | Marco 2 (`M2-FE-02`, `M2-FE-03`) | FUTURA | `checkout.html` | `docs/plano-de-implementacao.md:345-346`; `docs/frontend.md:153,222` |
| `/checkout/[pedidoId]/pagamento` | Marco 2 (`M2-FE-04`) | FUTURA | `confirmacao.html` | `docs/plano-de-implementacao.md:347`; `docs/frontend.md:156,223` |
| `/pedidos/[id]/comprovante` | Marco 2 (`M2-FE-04`) | FUTURA | `confirmacao.html` | `docs/plano-de-implementacao.md:138,347`; `docs/frontend.md:157,226` |
| `/pedidos` | Marco 3 (`M3-FE-01`) | FUTURA | `pedidos.html` | `docs/plano-de-implementacao.md:449`; `docs/frontend.md:157,224` |
| `/pedidos/[id]` | Marco 3 (`M3-FE-01`, `M3-FE-03`) | FUTURA | `pedido-detalhe.html` | `docs/plano-de-implementacao.md:449,451`; `docs/frontend.md:157,225` |
| `/lista-desejos` | Marco 3 (`M3-FE-02`) | FUTURA | `pedidos.html` | `docs/plano-de-implementacao.md:450`; `docs/frontend.md:158,227` |
| `/avaliacoes` | Marco 3 (`M3-FE-03`) | FUTURA | `pedidos.html` | `docs/plano-de-implementacao.md:451`; `docs/frontend.md:160,229` |
| `/notificacoes` | Marco 3 (`M3-FE-04`) | FUTURA | `notificacoes.html` | `docs/plano-de-implementacao.md:452`; `docs/frontend.md:161,230` |
| `/operacao/notificacoes` | Marco 3 (`M3-FE-04`) | FUTURA | `notificacoes.html` | `docs/plano-de-implementacao.md:452`; `docs/frontend.md:181,251` |
| `/admin/notificacoes` | Marco 3 (`M3-FE-04`) | FUTURA | `notificacoes.html` | `docs/plano-de-implementacao.md:452`; `docs/frontend.md:175,248` |
| `/operacao/pedidos` | Marco 3 (`M3-FE-05`) | FUTURA | `operador.html` | `docs/plano-de-implementacao.md:453`; `docs/frontend.md:179,249` |
| `/operacao/pedidos/[id]` | Marco 3 (`M3-FE-05`) | FUTURA | `operador.html` | `docs/plano-de-implementacao.md:453`; `docs/frontend.md:180,250` |
| `/admin` | Marco 4 (`M4-FE-01`) | FUTURA | `admin.html` | `docs/plano-de-implementacao.md:551`; `docs/frontend.md:166,232` |
| `/admin/categorias` | Marco 4 (`M4-FE-01`) | FUTURA | `admin.html` | `docs/plano-de-implementacao.md:551`; `docs/frontend.md:167,233` |
| `/admin/produtos` | Marco 4 (`M4-FE-01`) | FUTURA | `admin.html` | `docs/plano-de-implementacao.md:551`; `docs/frontend.md:168,234` |
| `/admin/produtos/novo` | Marco 4 (`M4-FE-01`) | FUTURA | `admin.html` | `docs/plano-de-implementacao.md:551`; `docs/frontend.md:168,235` |
| `/admin/produtos/[id]` | Marco 4 (`M4-FE-01`) | FUTURA | `admin.html` | `docs/plano-de-implementacao.md:551`; `docs/frontend.md:168,236` |
| `/admin/produtos/[id]/estoque` | Marco 4 (`M4-FE-02`) | FUTURA | `admin.html` | `docs/plano-de-implementacao.md:552`; `docs/frontend.md:168,237` |
| `/admin/produtos/[id]/promocoes` | Marco 4 (`M4-FE-02`) | FUTURA | `admin.html` | `docs/plano-de-implementacao.md:552`; `docs/frontend.md:168,238` |
| `/admin/cupons` | Marco 4 (`M4-FE-02`) | FUTURA | `admin.html` | `docs/plano-de-implementacao.md:552`; `docs/frontend.md:169,239` |
| `/admin/cupons/[id]` | Marco 4 (`M4-FE-02`) | FUTURA | `admin.html` | `docs/plano-de-implementacao.md:552`; `docs/frontend.md:169,240` |
| `/admin/frete` | Marco 4 (`M4-FE-02`) | FUTURA | `admin.html` | `docs/plano-de-implementacao.md:552`; `docs/frontend.md:170,241` |
| `/admin/contas-internas` | Marco 4 (`M4-FE-03`) | FUTURA | `admin.html` | `docs/plano-de-implementacao.md:553`; `docs/frontend.md:171,242` |
| `/admin/pedidos` | Marco 4 (`M4-FE-03`) | FUTURA | `admin.html` | `docs/plano-de-implementacao.md:553`; `docs/frontend.md:172,243` |
| `/admin/pedidos/[id]` | Marco 4 (`M4-FE-03`) | FUTURA | `admin.html` | `docs/plano-de-implementacao.md:553`; `docs/frontend.md:172,244` |
| `/admin/ocorrencias` | Marco 4 (`M4-FE-03`) | FUTURA | `admin.html` | `docs/plano-de-implementacao.md:553`; `docs/frontend.md:173,245` |
| `/admin/ocorrencias/[id]` | Marco 4 (`M4-FE-03`) | FUTURA | `admin.html` | `docs/plano-de-implementacao.md:553`; `docs/frontend.md:173,246` |
| `/admin/avaliacoes` | Marco 4 (`M4-FE-03`) | FUTURA | `admin.html` | `docs/plano-de-implementacao.md:553`; `docs/frontend.md:174,247` |
| `/contato` | Marco 4 (`M4-FE-04`) | FUTURA | SEM PROTOTIPO *(herda rodapé de `home.html`)* | `docs/plano-de-implementacao.md:132,145,554`; `docs/frontend.md:140,216` |

## Faltando do Marco 0/1

Nenhuma tela ou rota de estado do Marco 0 ou Marco 1 está faltando em `apps/web/app/**`.

## Telas sem prototipo

Conforme `docs/plano-de-implementacao.md:145`, as telas abaixo não possuem arquivo HTML isolado em `docs/prototipos/` e seguem `_base.html` + `DESIGN.md` + `docs/frontend.md`:

- **Área da Conta (Marco 1 + LGPD no Marco 4) — em andamento:** `/conta` e `/enderecos` estão recebendo protótipo dedicado em `docs/prototipos/conta.html` por outro agente.
- **Autenticação (Marco 1):** `/login`, `/cadastro`, `/verificar-email`, `/recuperar-senha` e `/trocar-senha-obrigatoria`.
- **Estado / Técnicas (Marco 0 e Marco 1):** `/acesso-negado`, `not-found.tsx`, `error.tsx` / `global-error.tsx` e `/sessao-expirada` (`route.ts`, cujo estado visual aparece no banner de `/login?expirou=1`).
- **Institucional (Marco 4):** `/contato` (herda o layout `_base.html` e o rodapé institucional de `home.html`).
