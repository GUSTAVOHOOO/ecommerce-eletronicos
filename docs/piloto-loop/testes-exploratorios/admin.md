# Relatório Exploratório — Papel Administrador (Marco 4)

- **Papel testado:** Administrador (`admin@loja-eletronicos.local`)
- **Ambiente:** `apps/web` (Next.js 16.4.6 build de produção) + stub API stateful (`apps/web/e2e/mocks/stub-api.mjs --prism`)
- **Projetos e portas usados:**
  - `desktop` (`1280×800`, Chromium): `PLAYWRIGHT_PORT=3283`, `PRISM_PORT=5166`, `STUB_API_PORT=5167` — **13/13 specs executados**
  - `mobile` (`375×812`, Chromium mobile touch): `PLAYWRIGHT_PORT=3281`, `PRISM_PORT=5162`, `STUB_API_PORT=5163` — **13/13 specs executados**
- **Roteiro automatizado:** [`admin.spec.ts.txt`](admin.spec.ts.txt)

---

## Resumo

- **Total de fluxos avaliados:** 13
- **OK (sem divergência relevante):** 7 (`03`, `04`, `07`, `08`, `09`, `11`, `13`)
- **FALHA (com defeito funcional, de contrato/especificação ou de UX):** 6 (`01`, `02`, `05`, `06`, `10`, `12`)
- **BLOQUEADO:** 0 *(observação: dentro do fluxo `05`, o upload E2E de PNG/JPEG ficou contingenciado pelo proxy Prism que corrompe bytes `> 0x7F`, validado com fallback WebP)*

> **Observação sobre defeitos já conhecidos (não re-reportados como novos):**
> - Layout antigo em `/conta`, `/enderecos`, `/login`, `/cadastro`, telas de senha e erro (`M4-FIX-03`).
> - Admin cai em `/conta` após login comum e não há link para `/admin` no cabeçalho (`M4-FIX-04`).
> - Contagem e filtro `"Estornos com falha"` em `/admin/pedidos` dependentes de contrato (`P-45`).

---

## Tabela por fluxo

| # | Fluxo | UC / TC | Passos executados | Esperado | Obtido | Status | Evidência |
|---|---|---|---|---|---|---|---|
| 01 | Primeiro acesso e troca obrigatória de senha | `UC-CON-03` (ext. 3a), `TC-CON-08` | Login com `AdminTempDev2026!` partindo de `/admin`; tentativa de ir a `/admin` e `/admin/produtos` antes da troca; senha de 11 chars; divergência na confirmação; senha válida >= 12 chars | Bloquear navegação até trocar; recusar < 12 chars; salvar sem senha atual e retornar ao destino (`/admin`) | Bloqueou `/admin` e `/admin/produtos`; recusou 11 chars e divergência; salvou nova senha, mas redirecionou para `/conta` porque `dal.ts` descartou `?retorno=%2Fadmin` | **FALHA** | [`01-troca-senha-obrigatoria.png`](admin/01-troca-senha-obrigatoria.png) |
| 02 | RBAC e acesso negado em rotas de Operador e Cliente | `RN-CON-01`, `TC-CON-05`, `UC-CAT-01` | Acessar `/operacao/pedidos`, `/operacao/notificacoes`, `/pedidos`, `/enderecos`, `/lista-desejos`, `/avaliacoes`, `/notificacoes`, `/checkout`, `/conta`, `/carrinho` logado como Admin; sair e tentar `/admin` | Negar acesso (`/acesso-negado`) em rotas exclusivas de Operador e Cliente; redirecionar visitante para `/login` | Negou `/operacao/*`, `/pedidos`, `/enderecos`, `/lista-desejos`, `/avaliacoes`, `/notificacoes`, `/checkout`; permitiu `/conta` (`M4-FIX-04`) e permitiu acesso completo a `/carrinho` (em vez de restringir ou isolar papel administrativo) | **FALHA** | [`02-acesso-negado-operacao.png`](admin/02-acesso-negado-operacao.png) |
| 03 | Dashboard `/admin` (KPIs) | `UC-ADM-11`, `TC-ADM-13` | Abrir `/admin` sem pedidos; clicar nos links de atrasados, ocorrências e status; criar 2 pedidos pagos (1 cancelado com estorno concluído, 1 atrasado + ocorrência) e 1 pedido pago no mês; recarregar `/admin` | Sem pedidos: R$ 0,00 sem divisão por zero, 6 status, alertas de estoque mínimo; com pedidos: receita líquida, ticket médio, atrasados e ocorrências atualizados; zero overflow no mobile | KPIs vazios e populados exatos (`R$ 4.499,00`, ticket `R$ 2.249,50`, `1` atrasado, `1` ocorrência); links de drill-down funcionando em desktop e mobile | **OK** | [`03-dashboard-vazio.png`](admin/03-dashboard-vazio.png), [`04-dashboard-populado.png`](admin/04-dashboard-populado.png), [`mobile-01-dashboard.png`](admin/mobile-01-dashboard.png) |
| 04 | Categorias (2 níveis, edição, reordenação, exclusão e vitrine) | `UC-ADM-01`, `TC-ADM-01` | Validar ausência de 3º nível no select; tentar duplicata `"informática"`; criar Categoria e Subcategoria; tentar irmã `"webcams"`; criar homônima em outro pai; renomear/reordenar; tentar excluir `"Notebooks"` e `"Informática"`; criar e excluir subcategoria vazia; conferir `/` | Máximo 2 níveis; recusa duplicatas entre irmãs (case-insensitive); permite em pais distintos; bloqueia exclusão não vazia com contagem (incl. desativados); reflete na vitrine | Todos os passos e bloqueios funcionaram exatamente como especificado; nome e ordem refletidos na vitrine `/` *(obs.: UC-ADM-01 prevê exclusão se vazia, não há "desativar" categoria)* | **OK** | [`05-categorias.png`](admin/05-categorias.png), [`mobile-04-categorias.png`](admin/mobile-04-categorias.png) |
| 05 | Produtos (CRUD, upload, ativar/desativar e reflexo na vitrine) | `UC-ADM-02`, `TC-ADM-02..04` | Filtrar e clicar `"Limpar"`; validar criação com preço/peso `0`; criar produto (inicia Desativado, estoque 0); tentar ativar sem imagem; enviar SVG inválido, PNG e WebP; definir principal; editar; ativar; dar entrada de estoque; conferir `/busca` e `/produtos/[slug]`; desativar e revalidar vitrine | Filtros limpos por `"Limpar"`; validação clara; bloqueio sem imagem; aceitar JPEG/PNG/WebP; aparecer na loja quando ativo e sumir ao desativar | Criação, ativação, bloqueio sem imagem, SVG, WebP, edição e reflexo/ocultação na loja OK. **Falhas:** (1) `"Limpar"` não reseta o `<select>` Situação; (2) no mobile, erro `onBlur` desloca `"Cadastrar produto"` e engole o clique; (3) upload PNG retornou 400 via BFF/Prism | **FALHA** | [`07-produto-ativo-galeria.png`](admin/07-produto-ativo-galeria.png), [`08-produto-desativado-vitrine.png`](admin/08-produto-desativado-vitrine.png), [`mobile-03-produtos.png`](admin/mobile-03-produtos.png) |
| 06 | Estoque (entrada, ajuste, bloqueio negativo, ledger e notificação) | `UC-ADM-03`, `TC-ADM-05` | Testar quantidade `0` e motivo vazio; tentar ajuste `-20` (saldo 15); registrar entrada `+5`; registrar ajuste `-15` cruzando mínimo `5`; checar ausência de edição/exclusão no ledger e notificação `ESTOQUE_MINIMO` | Recusa saldo negativo e campos inválidos; ledger imutável; dispara notificação ao cruzar estoque mínimo para baixo | Ledger imutável, bloqueio negativo e notificação de estoque mínimo OK. **Falha UX:** ao corrigir o último campo com erro `onBlur` e clicar direto em `"Gravar movimentação"`, o colapso do erro desloca o botão e anula o clique | **FALHA** | [`09-estoque-movimentacao.png`](admin/09-estoque-movimentacao.png) |
| 07 | Promoções (criar, conflito 409, futura, encerrar e vitrine) | `UC-ADM-04`, `TC-ADM-06` | Tentar preço >= normal; criar promoção vigente; tentar sobreposta (409); criar futura e excluir; validar preço promocional e original riscado na PDP; encerrar antecipadamente e revalidar PDP | Recusa preço inválido e sobreposição mostrando conflito; futura pode ser excluída; encerrar volta ao preço normal na vitrine | Todos os fluxos e validações funcionaram; PDP refletiu preço promocional e voltou ao normal após encerramento | **OK** | [`10-promocao-vitrine.png`](admin/10-promocao-vitrine.png), [`11-promocoes-admin.png`](admin/11-promocoes-admin.png) |
| 08 | Cupons (criar, duplicado, trava pós-uso e histórico de usos) | `UC-ADM-05`, `TC-ADM-07` | Criar pedidos com `PERC10` e `FIXO50` (cancelado); testar código duplicado (`fixo50`) e `101%`; criar `EXPLORA15`; abrir `PERC10` e validar trava pós-uso; editar validade/limite e desativar; conferir devolução em `FIXO50` | Unicidade case-insensitive; trava pós-uso (`RN-PRC-15`) bloqueando código/tipo/valor/regras; histórico mostra usos e devoluções | Todas as regras e histórico funcionaram corretamente em desktop e mobile | **OK** | [`12-cupons-lista.png`](admin/12-cupons-lista.png), [`13-cupom-trava-pos-uso.png`](admin/13-cupom-trava-pos-uso.png) |
| 09 | Frete e Limites da loja | `UC-ADM-06`, `TC-ADM-08` | Conferir 10 regiões (`0`–`9`); tentar parâmetro `0`; salvar limites positivos; testar faixa iniciando em `100 g` e buraco `500–600 g`; salvar região `0` válida com prazo `3` dias | Validar valores positivos, início em `0 g`, continuidade e última faixa aberta; persistir alterações | Validações e gravação das regiões e limites globais funcionaram corretamente | **OK** | [`14-frete-limites.png`](admin/14-frete-limites.png) |
| 10 | Pedidos e Estornos (filtros, detalhe, estorno, cancelamento admin) | `UC-ADM-08`, `TC-ADM-11` | Verificar filtros disponíveis; buscar por CPF; filtrar `atrasado=true` e `estornoComFalha=true`; abrir detalhe com tentativa recusada + aprovada; tentar cancelar sem motivo; cancelar com motivo; verificar pedido `ENVIADO` | Filtrar por Status, **período**, Cliente (nome/e-mail/CPF), número e atrasado; detalhe completo; motivo obrigatório; ocultar cancelamento em Enviado/Entregue | Busca por CPF/número, filtros de status/atrasado/estorno, detalhe com tentativas de pagamento e cancelamento OK. **Falha:** não existe filtro por **período** (`criadoDe`/`criadoAte`) em `/admin/pedidos` | **FALHA** | [`15-pedidos-filtros.png`](admin/15-pedidos-filtros.png), [`16-pedido-detalhe.png`](admin/16-pedido-detalhe.png), [`mobile-02-pedidos.png`](admin/mobile-02-pedidos.png) |
| 11 | Ocorrências (lista, resolução e conflito 409) | `UC-ADM-09`, `TC-ADM-12` | Listar e filtrar Abertas/Resolvidas; validar observação obrigatória; liberar separação; cancelar pedido por ocorrência; simular 409 `OCORRENCIA_JA_RESOLVIDA` concorrente | Exigir observação/motivo; atualizar histórico e pedido; impedir resolução dupla exibindo decisão anterior no 409 | Todos os fluxos de ocorrência e tratamento de conflito 409 funcionaram | **OK** | [`17-ocorrencias-lista.png`](admin/17-ocorrencias-lista.png), [`18-ocorrencia-conflito-409.png`](admin/18-ocorrencia-conflito-409.png) |
| 12 | Avaliações (moderação) e Notificações do Admin | `UC-ADM-10`, `UC-COM-08`, `UC-SIS-04` | Verificar filtros de `/admin/avaliacoes`; filtrar por visibilidade/nota; ocultar com motivo e conferir recálculo na PDP (`4,5 -> 5,0`); reexibir e conferir retorno (`4,5`); checar sino no cabeçalho do `/admin` e central `/admin/notificacoes` | Filtrar por nota, **Produto** e período; ocultar/reexibir recalculando média; sino em tempo real no cabeçalho e marcação como lida | Ocultação, recálculo da nota média, reexibição e `/admin/notificacoes` OK. **Falhas:** (1) `/admin/avaliacoes` não tem filtro visível por Produto (só `<input type="hidden">`); (2) cabeçalho do `/admin` não possui o sino de notificações | **FALHA** | [`20-avaliacao-oculta.png`](admin/20-avaliacao-oculta.png), [`21-admin-notificacoes.png`](admin/21-admin-notificacoes.png) |
| 13 | Contas internas (criar, papel, desativar, reativar, redefinir e 1º acesso) | `UC-ADM-07`, `TC-ADM-09`, `TC-ADM-10` | Tentar e-mail duplicado; criar Operador e 2º Admin capturando senha única; bloquear auto-desativação; mudar papel do 2º Admin; desativar e reativar Operador; redefinir senha; logar com senha temporária do Operador e trocar senha | E-mail único; senha temporária exibida uma única vez; proteção do último admin/própria conta; encerramento de sessões; troca obrigatória no 1º acesso | Todo o ciclo de contas internas e primeiro acesso da conta criada funcionou em desktop e mobile | **OK** | [`22-contas-internas-senha-temp.png`](admin/22-contas-internas-senha-temp.png), [`mobile-05-contas.png`](admin/mobile-05-contas.png) |

---

## Defeitos

### DEF-01 — Ausência de filtro por período em `/admin/pedidos`
- **Severidade:** Média
- **Passos para reproduzir:**
  1. Autenticar como Administrador e acessar `/admin/pedidos`.
  2. Inspecionar o formulário `"Filtros de pedidos"`.
- **Esperado:** Campos para filtrar Pedidos por período (data inicial e final), além de Status, Cliente (nome, e-mail ou CPF), número do Pedido e "atrasado".
- **Obtido:** O formulário exibe apenas busca (`q`), `status`, e os checkboxes `atrasado`, `ocorrenciaAberta` e `estornoComFalha` (zero campos `date`/`datetime`). A função `listarPedidosAdmin` no BFF também não expõe parâmetros `criadoDe`/`criadoAte`, embora o stub da API já suporte ambos.
- **Fonte do esperado:** [`docs/casos-de-uso/04-administracao.md`](../../casos-de-uso/04-administracao.md#L333) (`UC-ADM-08`, passo 1) e [`docs/requisitos/casos-de-teste.md`](../../requisitos/casos-de-teste.md#L748) (`TC-ADM-11`, passo 1).
- **Arquivo suspeito (somente leitura):** [`apps/web/app/(admin)/admin/pedidos/page.tsx`](../../../apps/web/app/(admin)/admin/pedidos/page.tsx#L26-L31) e [`apps/web/lib/admin-pedidos.ts`](../../../apps/web/lib/admin-pedidos.ts#L16-L30).

### DEF-02 — Ausência de filtro visível por Produto em `/admin/avaliacoes`
- **Severidade:** Média
- **Passos para reproduzir:**
  1. Autenticar como Administrador e acessar `/admin/avaliacoes`.
  2. Tentar filtrar as avaliações por um Produto específico pelo formulário da tela.
- **Esperado:** Campo visível (select ou busca) para filtrar Avaliações por Produto, além de nota e período.
- **Obtido:** O formulário possui apenas `visibilidade`, `nota`, `criadoDe` e `criadoAte`; `produtoId` existe apenas como `<input type="hidden" name="produtoId" />`, impossibilitando o Administrador de selecionar um Produto pela interface.
- **Fonte do esperado:** [`docs/casos-de-uso/04-administracao.md`](../../casos-de-uso/04-administracao.md#L419) (`UC-ADM-10`, passo 1: *"O Administrador abre 'Avaliações' e filtra por nota, Produto e período."*).
- **Arquivo suspeito (somente leitura):** [`apps/web/app/(admin)/admin/avaliacoes/page.tsx`](../../../apps/web/app/(admin)/admin/avaliacoes/page.tsx#L23-L30).

### DEF-03 — Cabeçalho do Painel Administrativo sem Sino de Notificações em tempo real
- **Severidade:** Média
- **Passos para reproduzir:**
  1. Autenticar como Administrador e navegar para `/admin` (ou qualquer rota `/admin/*`).
  2. Observar o cabeçalho superior.
- **Esperado:** Em qualquer página, o usuário logado (inclusive Administrador, que recebe notificações de `ESTOQUE_MINIMO` e `OCORRENCIA_ABERTA`) vê o sino de notificações no cabeçalho com contador de não lidas atualizado em tempo real via SSE.
- **Obtido:** `SinoNotificacoes` é montado apenas em `CabecalhoVitrine.tsx`, não no layout administrativo `(admin)/layout.tsx`. O Administrador tem apenas o item de menu `"Notificações"` na barra lateral, sem contador nem atualização em tempo real no cabeçalho.
- **Fonte do esperado:** [`docs/casos-de-uso/03-compra-e-pos-venda.md`](../../casos-de-uso/03-compra-e-pos-venda.md#L371) (`UC-COM-08`, passo 1: *"Em qualquer página, o sino do cabeçalho mostra o número de Notificações não lidas e se atualiza em tempo real."*) e [`docs/casos-de-uso/06-sistema.md`](../../casos-de-uso/06-sistema.md#L211-L214) (`UC-SIS-04`, passos 3 e 6).
- **Arquivo suspeito (somente leitura):** [`apps/web/app/(admin)/layout.tsx`](../../../apps/web/app/(admin)/layout.tsx#L12-L22).

### DEF-04 — Troca obrigatória de senha perde o parâmetro `?retorno` ao interceptar navegação protegida
- **Severidade:** Média
- **Passos para reproduzir:**
  1. Acessar `/admin` deslogado (redireciona para `/login?retorno=%2Fadmin`).
  2. Entrar com a senha temporária do Admin (`AdminTempDev2026!`) -> redireciona para `/trocar-senha-obrigatoria?retorno=%2Fadmin`.
  3. Antes de trocar a senha, tentar acessar `/admin` (ou `/admin/produtos`) diretamente.
  4. Em seguida, concluir a troca de senha na tela para a qual foi redirecionado.
- **Esperado:** Após concluir a troca obrigatória de senha, retornar ao destino original pretendido (`/admin`) — ou preservar `retorno` nos redirecionamentos de guarda.
- **Obtido:** `obterUsuarioOpcional()` em `dal.ts` executa `redirect('/trocar-senha-obrigatoria')` sem repassar `opcoes.retorno`, descartando `?retorno=%2Fadmin` da URL; ao salvar a nova senha, o Admin é enviado para `/conta`.
- **Fonte do esperado:** [`docs/requisitos/casos-de-teste.md`](../../requisitos/casos-de-teste.md#L246-L249) (`TC-CON-08`) e [`docs/casos-de-uso/04-administracao.md`](../../casos-de-uso/04-administracao.md#L455) (`UC-ADM-11`, passo 1).
- **Arquivo suspeito (somente leitura):** [`apps/web/lib/dal.ts`](../../../apps/web/lib/dal.ts#L43-L44) e [`apps/web/app/(auth)/trocar-senha-obrigatoria/actions.ts`](../../../apps/web/app/(auth)/trocar-senha-obrigatoria/actions.ts#L44).

### DEF-05 — Botão `"Limpar"` em `/admin/produtos` não limpa visualmente o `<select>` de filtro
- **Severidade:** Baixa
- **Passos para reproduzir:**
  1. Em `/admin/produtos`, selecionar `"Desativados"` em `"Situação"` e clicar em `"Filtrar"`.
  2. Clicar no link `"Limpar"`.
  3. Observar a URL e o campo `"Situação"` antes de clicar em `"Filtrar"` novamente.
- **Esperado:** A lista e todos os controles do formulário voltam ao estado limpo padrão (`"Todos"`).
- **Obtido:** A URL volta para `/admin/produtos` e a tabela passa a listar todos os produtos, mas o `<select id="filtro-ativo">` permanece exibindo `"Desativados"` (`value === "false"`). Se o usuário marcar outro filtro (ex.: `"Estoque mínimo"`) e clicar em `"Filtrar"`, o valor residual `"false"` é reenviado na query string. *(Mesmo padrão de `<select>` não controlado sem `key` ocorre nos formulários GET de `/admin/pedidos`, `/admin/cupons`, `/admin/avaliacoes` e `/admin/contas-internas`.)*
- **Fonte do esperado:** Comportamento padrão esperado de ação `"Limpar"` em formulários de filtro (`UC-ADM-02`, passo 1 em [`docs/casos-de-uso/04-administracao.md`](../../casos-de-uso/04-administracao.md#L59)).
- **Arquivo suspeito (somente leitura):** [`apps/web/app/(admin)/admin/produtos/page.tsx`](../../../apps/web/app/(admin)/admin/produtos/page.tsx#L35-L41).

### DEF-06 — Validação `onBlur` desloca botão de submit e cancela o primeiro clique em formulários admin
- **Severidade:** Média
- **Passos para reproduzir:**
  1. Em `/admin/produtos/[id]/estoque`: enviar quantidade `0` e motivo vazio para exibir os erros de campo; depois preencher `-20` e `"Teste saldo negativo"` e clicar imediatamente em `"Gravar movimentação"`.
  2. Ou em `/admin/produtos/novo` (especialmente em mobile `375×812`): preencher `0` em `"Preço (centavos)"` e `0` em `"Peso (gramas)"` e clicar diretamente em `"Cadastrar produto"`.
- **Esperado:** O clique no botão de envio submete o formulário na primeira tentativa.
- **Obtido:** Ao sair do campo focado no `mousedown` do botão, `react-hook-form` (`mode: 'onBlur'`) insere ou remove `<p role="alert">` acima do botão antes do `mouseup`, deslocando o botão verticalmente para fora do ponteiro; o clique é perdido e o usuário precisa clicar uma segunda vez.
- **Fonte do esperado:** Confiabilidade de submissão de formulário e estabilidade visual (`DESIGN.md` seção 1.3 e fluxo normal de `UC-ADM-02` / `UC-ADM-03` em [`docs/casos-de-uso/04-administracao.md`](../../casos-de-uso/04-administracao.md#L60-L120)).
- **Arquivo suspeito (somente leitura):** [`apps/web/components/admin/FormMovimentacaoEstoque.tsx`](../../../apps/web/components/admin/FormMovimentacaoEstoque.tsx#L23-L45) e [`apps/web/components/admin/FormProduto.tsx`](../../../apps/web/components/admin/FormProduto.tsx#L22-L58).

### DEF-07 — Rota `/carrinho` não restringe acesso de contas internas (Administrador)
- **Severidade:** Baixa
- **Passos para reproduzir:**
  1. Autenticar como Administrador (`admin@loja-eletronicos.local`).
  2. Navegar diretamente para `/carrinho`.
- **Esperado:** Como `/carrinho` pertence ao fluxo de compra de Visitante/Cliente (`UC-CAR-01`), o Administrador não deveria operar carrinho de compras ou deveria ser direcionado/bloqueado de forma coerente com `/checkout`, `/pedidos` e `/enderecos` (que retornam `/acesso-negado`).
- **Obtido:** `/carrinho` renderiza normalmente para o Administrador logado (em contraste com `/checkout`, `/pedidos`, `/enderecos`, `/lista-desejos`, `/avaliacoes` e `/notificacoes`, todos protegidos por `exigirPapel('CLIENTE')`).
- **Fonte do esperado:** [`docs/casos-de-uso/01-catalogo-e-carrinho.md`](../../casos-de-uso/01-catalogo-e-carrinho.md#L9) e separação de papéis (`RN-CON-01`).
- **Arquivo suspeito (somente leitura):** [`apps/web/app/(loja)/carrinho/page.tsx`](../../../apps/web/app/(loja)/carrinho/page.tsx#L23-L35).

### DEF-08 (Ambiente / Harness de Teste) — Upload de PNG válido falha com HTTP 400 através do Prism proxy
- **Severidade:** Média (no harness E2E; não reproduzível no stub unitário direto)
- **Passos para reproduzir:**
  1. Em `/admin/produtos/[id]`, enviar um arquivo `.png` válido (bytes iniciais `89 50 4E 47 ...`) via input `"Enviar nova imagem"`.
- **Esperado:** Upload aceito com HTTP `201` e conversão para `.webp` (`UC-ADM-02` passo 5, `TC-ADM-03`).
- **Obtido:** A requisição retorna HTTP `400` (`ARQUIVO_IMAGEM_INVALIDO`: *"Formato inválido. Envie uma imagem JPEG, PNG ou WebP válida."*). Enquanto o teste unitário direto do stub (`stub-m4-imagens-estoque.test.ts`) aprova PNG/JPEG, pelo fluxo E2E via proxy Prism (`stub-api.mjs --prism`) bytes `> 0x7F` no cabeçalho multipart (como `0x89` do PNG e `0xFF 0xD8 0xFF` do JPEG) são corrompidos antes de chegar ao stub; apenas WebP (cujo cabeçalho `RIFF....WEBP` nos primeiros 12 bytes tem assinatura ASCII) passa.
- **Fonte do esperado:** [`docs/casos-de-uso/04-administracao.md`](../../casos-de-uso/04-administracao.md#L62-L63) (`UC-ADM-02`, passo 5) e [`docs/requisitos/casos-de-teste.md`](../../requisitos/casos-de-teste.md#L657-L664) (`TC-ADM-03`).
- **Arquivo suspeito (somente leitura):** [`apps/web/e2e/mocks/stub-api.mjs`](../../../apps/web/e2e/mocks/stub-api.mjs#L2650-L2710) (roteamento multipart passando pelo `@stoplight/prism-cli` proxy).

---

## Não coberto

- **Navegador WebKit:** não instalado no ambiente (conforme instrução, testados `desktop` Chromium e `mobile` Chromium).
- **Upload real de JPEG e teste de > 5 MB / 9ª imagem via UI:** upload de PNG/JPEG binário via Prism proxy falhou com `400` (`DEF-08`), restringindo o teste E2E na UI ao formato WebP; limite de 5 MB e limite de 8 imagens não foram exercitados na UI (cobertos no stub unitário).
- **Trilha de auditoria (`TC-ADM-14`):** não há tela nem endpoint de consulta de trilha de auditoria exposto no front `apps/web` (apenas registro interno na API/stub).
- **Cancelamento pelo Admin de Pedido em `AGUARDANDO_PAGAMENTO` e `EM_SEPARACAO` na UI:** na UI foi exercitado o cancelamento de pedido `PAGO` e o bloqueio de pedido `ENVIADO` (e via ocorrência em pedido `PAGO`); pedidos `AGUARDANDO_PAGAMENTO`, `EM_SEPARACAO` e `ENTREGUE` não tiveram telas individuais abertas nesse roteiro.
- **Re-ordenação por setas (`Subir`/`Descer`) e remoção da última imagem de produto ativo na UI:** na galeria foi testado `"Definir principal"` e upload/ativação; os botões `"Subir"`, `"Descer"` e `"Remover"` não foram clicados na UI durante a execução exploratória.
