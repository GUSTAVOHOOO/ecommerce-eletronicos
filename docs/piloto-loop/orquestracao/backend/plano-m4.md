# Marco 4 no back-end (fatias)

Branch única: **`feat/backend-marco4`**, criada em 02/12/2026 a partir de `feat/backend-marco3` (`2ec3a0d`), por decisão do dono, porque o PR #34 ainda não tinha sido mergeado.
- O #34 entrou na `main` em 02/12 com merge commit (`f18a44e`, CI verde), preservando os commits: a `main` só tem a mais o `resumo-integracao-marco3.md` (`47ebcc3`), sem conflito com a marco4. Não é preciso rebase. O PR do Marco 4 para a `main` mostra só os commits do Marco 4.
- Todo worker usa `--base-branch feat/backend-marco4`. As fatias entram por cherry-pick, e no fim sai um PR só para a `main`.
- Referência: `docs/plano-de-implementacao.md` §9.3 (backlog `M4-BE-01..06`), §9.4 (43 operações), §9.5 (23 casos), §9.6 (gate) e §9.7 (riscos).

## Decisões de desenho (valem para todas as fatias)

1. **`AdministracaoModule` sai do núcleo sem banco.**
   - Hoje ele está só no `AppCoreModule` (`app-core.module.ts:30`): é a mesma armadilha do `LogisticaModule` no M3.
   - A AU1 o move para o `AppModule` antes de qualquer serviço com `DataSource`.
   - A AU1 também cria um submódulo vazio por área, já importado pelo `AdministracaoModule`:
     - `categorias`, `produtos`, `imagens`, `estoque`, `promocoes`, `cupons`, `frete`, `contas-internas`, `pedidos`, `ocorrencias`, `avaliacoes` e `painel`;
     - cada fatia preenche só o seu submódulo, e assim o `administracao.module.ts` não gera conflito de cherry-pick.
2. **Auditoria (`RF-ADM-14`, `RNF-SEG-22`, modelo de dados §3.9).**
   - **Onde grava:** a tabela `auditoria`, que a BD1 cria com o gatilho `impedir_alteracao()` e `REVOKE UPDATE, DELETE` para `ecommerce_app`. É append-only pelo banco.
   - **Como grava:** com o helper `registrarAuditoria(m, { entidade, entidadeId, acao, antes, depois })`, em `src/common/auditoria/`, chamado **dentro da transação da mutação**. Mutação e trilha entram ou saem juntas, e o serviço conhece o `antes`.
     - Um interceptor sozinho roda fora da transação e não vê o `antes`, por isso não serve como mecanismo principal.
     - O helper fica em `common/` porque o `adminCancelarPedido` mora em `pedidos/`.
   - **Autor e `correlation_id`:** vêm do contexto da requisição. O `AcessoGuard` grava `usuarioId` no store do `correlationIdStorage` depois de autenticar. Sem contexto (job), o autor é nulo, que significa Sistema.
   - **Higiene:** o helper remove, centralmente e em qualquer nível do JSON, as chaves `senha*`, `*hash*`, `token*`, `cvv`, `numero_cartao` e `senhaTemporaria`.
   - **O que vai em `antes` e `depois`:**
     - em `ALTERACAO`, só as colunas que mudaram;
     - em `CRIACAO`, `antes` fica nulo;
     - em `EXCLUSAO`, `depois` fica nulo. São as exigências do `ck_auditoria_acao`.
   - **`acao` por operação** (o CHECK só aceita 5 valores):
     - `CRIACAO`: criar Categoria, Produto, Promoção, Cupom e conta interna; enviar imagem (entidade `imagens_produto`); registrar Movimentação (entidade `movimentacoes_estoque`);
     - `ALTERACAO`: editar; reordenar; encerrar Promoção; Frete e configurações; mudar papel; redefinir senha; resolver Ocorrência; ocultar ou reexibir Avaliação; cancelar Pedido;
     - `ATIVACAO` e `DESATIVACAO`: Produto, Cupom e conta interna;
     - `EXCLUSAO`: Categoria, Promoção futura e imagem.
   - **`entidade_id` é uuid:** o Frete é auditado pelo `regioes_frete.id` (com as faixas em `antes`/`depois`), não pelo `digitoCep`. As configurações usam o `configuracoes_loja.id`.
   - **Cobertura de toda mutação `/v1/admin/*`:**
     - (a) A X8 percorre no contrato todas as operações de Administrador com POST/PUT/PATCH/DELETE e, para cada chamada de sucesso, confere uma linha em `auditoria` com o `correlation_id` da requisição. Isso torna a cobertura verificável, como o RBAC do M3.
     - (b) Rede de segurança em tempo de execução: o `AuditoriaObrigatoriaInterceptor` registra log `error` quando uma mutação `/v1/admin/*` responde 2xx sem nenhuma chamada ao helper.
   - A AU1 adapta o `adminCancelarPedido` do M3.
3. **Reuso do M3 (nada de segunda implementação).**
   - Mudança de Status só por `transicionarPedido` (`pedidos/transicao-pedido.ts`).
   - Devolução de Estoque e Cupom só por `devolverReservas` (`pedidos/devolucao-reservas.ts`).
   - Atraso só por `inicioDoAtraso` (`common/tempo/dias-uteis.ts`), na lista de Pedidos do admin e no painel.
   - Ocorrências do Pedido por `listarOcorrenciasDoPedido` (`pedidos/ocorrencias-saida.ts`).
   - A OC1 extrai de `CancelamentoPedidoService` (hoje com o `cancelar` privado, abrindo transação própria) a função `cancelarPedidoNaTransacao(m, ...)`. O cancelamento HTTP e a resolução de Ocorrência passam a chamar a mesma função.
4. **Contas Internas: revogação de sessões.**
   - Na mesma transação da mudança, um `UPDATE tokens_renovacao SET revogado_em = clock_timestamp(), motivo_revogacao = ...`. Os motivos aceitos pelo `ck_tokens_renovacao_motivo` são:
     - mudança de papel: `MUDANCA_PAPEL`;
     - desativação: `DESATIVACAO`;
     - redefinição de senha: `TROCA_SENHA`.
   - O `verificarSessao` lê a sessão e o papel no banco a cada requisição, então a revogação vale na hora (401 na próxima chamada).
   - **Último Administrador (RN-CON-07):** sob `READ COMMITTED` há *write skew*, porque dois Administradores podem rebaixar um ao outro ao mesmo tempo. Antes de contar, a transação trava com `FOR UPDATE` todas as linhas de Administradores ativos, em ordem de `id`.
   - **Senha temporária:** gerada com `crypto` e aderente à política de `senha-validacao.ts`, guardada com hash pelo `SenhaService` (já exportado), com `troca_senha_obrigatoria = true`. Aparece **só** na resposta, nunca em log nem na auditoria. A reativação também gera senha nova (UC-ADM-07 \*d).
5. **Ocorrência: resolução única (`409 OCORRENCIA_JA_RESOLVIDA`).**
   - A transação trava o **Pedido primeiro** e depois a Ocorrência, na mesma ordem da L2 e do cancelamento.
   - Em seguida faz o `UPDATE ... WHERE id = $1 AND status = 'ABERTA'` por CTE (lição R1).
   - Sem linha atualizada, o 409 leva o corpo `ProblemaOcorrenciaJaResolvida` (`resolucao` e `resolvidaEm` da decisão já tomada).
   - **Liberar:** o `transicionarPedido` não escreve nada quando `de == para`. Por isso a liberação insere direto em `historico_pedido` uma linha com o mesmo Status, `autor_papel = 'ADMINISTRADOR'` e a observação; o `ck_historico_transicao` aceita.
   - **Cancelar:** chama `cancelarPedidoNaTransacao` com o motivo. Se o Pedido não permite mais cancelamento, responde 409 genérico.
6. **Moderação (`nota_media`).**
   - A AV1 exporta o `recalcular` de `avaliacoes.service.ts` como função (`recalcularNotaProduto(m, produtoId)`).
   - Ocultar e reexibir travam o Produto (o mesmo `travarProduto`) e recalculam na mesma transação. É o mesmo cálculo do Cliente, só com as visíveis.
7. **LGPD: anonimização com Pedidos guardados por 5 anos (modelo de dados §4.4).**
   - Uma transação só, que trava primeiro a linha do Cliente em `usuarios`. A criação de Pedido trava a mesma linha (RN-PED-04), então não aparece Pedido novo no meio.
   - Depois confere que todos os Pedidos estão `ENTREGUE` ou `CANCELADO`; se não estão, responde 409 com a lista.
   - Executa os `DELETE`/`UPDATE` do §4.4, mais `revisoes_pedido` do Cliente (tabela posterior ao §4.4).
   - Revoga as sessões com `EXCLUSAO_CONTA`.
   - `pedidos`, `itens_pedido`, `historico_pedido`, `pagamentos`, `estornos`, `usos_cupom`, `avaliacoes`, `movimentacoes_estoque` e `auditoria` ficam.
   - **Exportação:** a janela de 24 h é conferida em SQL sobre `exportacoes_dados.criado_em`, o que permite ao e2e recuar a linha em vez de simular o relógio.
     - Dentro da janela, devolve a mesma com `reutilizada: true`.
     - Fora dela, substitui por `INSERT ... ON CONFLICT (cliente_id) DO UPDATE`.
   - A BD1 dá a `ecommerce_app` `SELECT, INSERT, UPDATE, DELETE` em `exportacoes_dados` e confere `DELETE` nas tabelas apagadas pelo §4.4.
8. **Estoque Mínimo (RN-EST-06): lacuna herdada.**
   - A regra de Notificação `ESTOQUE_MINIMO_ATINGIDO` existe (`regras-notificacao.ts:75`), mas **nenhum serviço emite o evento**, nem a reserva da criação de Pedido.
   - A ES1 cria um helper único: dado o Estoque antes e depois e o `estoque_minimo`, grava o evento no outbox só quando o Estoque cruza o limiar para baixo.
   - O helper é chamado na Movimentação do admin e na reserva da criação de Pedido.
9. **Upload (RNF-SEG-20).**
   - Os *magic bytes* de JPEG, PNG e WebP são conferidos à mão antes do `sharp`. O `sharp` decodifica SVG, então "o `sharp` aceitou" não prova nada.
   - Limite de 5 MB no `FileInterceptor`, mapeado para 413 `ARQUIVO_MUITO_GRANDE` em Problem Details.
   - Antes de contar as 8 imagens, a transação trava o Produto.
   - Reusar `ArmazenamentoImagens.gravar` (catálogo), que já existe; ler antes o que ele já faz.
   - Sem dependência nova: `multer` vem com o `@nestjs/platform-express`, e os tipos têm de compilar sem instalar nada.
10. **e2e no banco compartilhado (lição de Y1/Y2).** Nada de afirmar valor exato de agregado global.
    - Painel e listas com filtro: comparar antes e depois (delta) ou filtrar pelos dados do próprio teste.
    - "Último Administrador ativo" (TC-ADM-10): o teste desativa temporariamente os outros Administradores e os restaura no `afterAll`/`finally`. As suítes rodam com `--runInBand`. A regra também tem teste unitário.
    - Divisão por zero do painel: teste unitário com fakes.
    - A trilha de auditoria (TC-ADM-14) é lida por SQL, porque o contrato não tem rota de consulta da auditoria.
11. **Carga (`M4-BE-06`).**
    - O seed de 10 mil Produtos **não roda no banco dos e2e** (`localhost:5432/ecommerce`), porque poluiria catálogo e contrato. Ver a decisão pendente P3.
    - O k6 roda por `docker run grafana/k6`, pois o Docker está instalado e o k6 não.
    - O script imita o BFF: cabeçalho `x-bff-proxy-secret` e `x-forwarded-for` distinto por VU. Assim o limite global (300/min por chave) não gera 429 artificial.
      - O segredo é lido do `.env` por um script do scratchpad, sem imprimir, e passado com `-e`. Não é preciso variável nova.
    - Para o `POST /v1/pedidos`, o seed cria um conjunto de Clientes verificados, com Endereço.
      - Cada VU cancela o Pedido criado, para não esbarrar no limite de 3 Pedidos aguardando pagamento (RN-PED-04).
      - Toda chamada leva uma `Idempotency-Key` nova.
    - Os scripts ficam em `tests/carga/`, fora de `apps/api`. O caminho não está bloqueado pelos hooks (só `apps/api`, `packages/contrato`, `infra` e `apps/web/e2e/holdout|__screenshots__`). A spec da CG1 abre exceção explícita à regra de escopo da spec comum.
12. **Contrato:** nenhuma fatia do M4 precisa mudar o `openapi.yaml`.
    - Os tipos `ESTOQUE_MINIMO`/`ESTOQUE_MINIMO_ATINGIDO`, os códigos `OCORRENCIA_JA_RESOLVIDA`, `AUTO_DESATIVACAO_PROIBIDA`, `ULTIMO_ADMINISTRADOR_ATIVO`, `PEDIDOS_NAO_FINALIZADOS` etc. e os esquemas `ProblemaOcorrenciaJaResolvida` e `ExportacaoDadosSaida` já existem.
    - Se algum worker achar divergência, ele pergunta (`ask`) e o coordenador leva ao dono.
13. **`PENDENTES_MARCO_4`** (`test/rbac-rotas-internas.e2e-spec.ts`): cada fatia tira da lista as operações que implementou.
    - Duas fatias que apagam blocos vizinhos dão conflito pequeno no cherry-pick, resolvido com rebase na worktree do worker.
    - A X7 remove a lista e o ramo de "pendentes" quando ela ficar vazia.
14. **Fora do M4 (herdado, só com pedido do dono):**
    - K1: eventos `PEDIDO_CRIADO` e expiração própria, que mudam o contrato;
    - as duas linhas do simulador no `apps/api/.env.example`;
    - índices de ajuste além do modelo de dados: só se o `EXPLAIN ANALYZE` da CG1 mostrar necessidade, e numa migração nova.

## Decisões do dono (02/12, uma rodada; as quatro recomendações foram aceitas)

- **P1. Cancelar Pedido com Ocorrência aberta.** Hoje o cancelamento (Cliente ou Administrador) deixa a Ocorrência `ABERTA` num Pedido `CANCELADO`. Ela incha o "Ocorrências abertas" do painel e não tem mais como ser resolvida.
  - Recomendação:
    - o cancelamento pelo Administrador resolve a Ocorrência como `PEDIDO_CANCELADO` na mesma transação, com o mesmo motivo;
    - quando quem cancela é o Cliente, a Ocorrência fica aberta, e o Administrador a fecha com `PEDIDO_CANCELADO`, que nesse caso só resolve, sem cancelar de novo.
- **P2. Definições do painel.**
  - Recomendação: "dia" e "mês" no fuso `America/Sao_Paulo`, como em `dias-uteis`.
  - Receita = Σ `total_centavos` dos Pedidos com `pago_em` no período − Σ Estornos `CONCLUIDO` com `concluido_em` no período.
    - É a leitura que fecha o TC-ADM-13 (300 + 500 − 200 = 600): o Estorno é integral, então o de R$ 200 é de um Pedido pago antes.
  - Ticket médio = receita líquida do mês ÷ Pedidos com `pago_em` no mês, ou 0 quando não houver nenhum.
- **P3. Onde rodar a carga.**
  - Recomendação: um banco separado `ecommerce_carga` no mesmo PostgreSQL 18, com as migrações aplicadas. Eu o crio com o papel de migração se ele tiver `CREATEDB`; se não tiver, peço que você o crie.
  - A API sobe apontando para esse banco só durante a rodada do k6.
  - Alternativa: o banco compartilhado, mas só depois do gate final dos e2e, deixando os 10 mil Produtos lá.
- **P4. Auditar o consentimento de marketing do Cliente.** O modelo de dados §3.9 diz que o histórico do consentimento vai para a `auditoria` "quando a trilha for implementada", e o TC-LEG-05 pede "registro auditável".
  - Recomendação: incluir na LG1. O `PATCH /v1/conta` passa a gravar `ALTERACAO` em `usuarios` com autor Cliente, e `antes`/`depois` levam só `consentimentoMarketing` e a data. A exclusão de conta grava `DESATIVACAO`, sem dado pessoal.

## Fatias

| # | Fatia | Entrega | Modelo | Depende de | Estado |
|---|---|---|---|---|---|
| BD1 | Migração `AuditoriaEExportacoes`: `auditoria` (gatilho imutável, `REVOKE UPDATE, DELETE`), `exportacoes_dados`, privilégios da LGPD | M4-BE-01 | Opus | — | |
| AU1 | Base: `AdministracaoModule` no `AppModule` com submódulos vazios, `registrarAuditoria`, autor no contexto, interceptor de rede e adaptação do `adminCancelarPedido` | M4-BE-01 | Opus | BD1 (e2e) | |
| CT1 | Categorias admin (4 operações) | M4-BE-02 | Sonnet | AU1 | |
| PR1 | Produtos admin: listar, criar, detalhar, editar, ativar e desativar (6) | M4-BE-02 | Sonnet | AU1 | |
| IM1 | Imagens: enviar (multipart), reordenar e remover (3) | M4-BE-02 | Opus | AU1, PR1 | |
| ES1 | Movimentações de Estoque (2) e helper de Estoque Mínimo, também na reserva | M4-BE-02 | Opus | AU1 | |
| PM1 | Promoções (4) | M4-BE-03 | Sonnet | AU1 | |
| CP1 | Cupons (5) | M4-BE-03 | Sonnet | AU1 | |
| FR1 | Regiões de Frete e configurações (4) | M4-BE-03 | Sonnet | AU1 | |
| CI1 | Contas Internas (4) | M4-BE-03 | Opus | AU1 | |
| PE1 | Pedidos admin: listar com filtros e `atrasado`, detalhar com Estornos com falha (2) | M4-BE-03 | Sonnet | AU1 | |
| OC1 | Ocorrências: listar, detalhar e resolver (3), com `cancelarPedidoNaTransacao` | M4-BE-03 | Opus | AU1 | |
| AV1 | Moderação de Avaliações (3) | M4-BE-03 | Sonnet | AU1 | |
| PN1 | Painel (1) | M4-BE-03 | Sonnet | AU1 | |
| LG1 | LGPD: exportação e exclusão (2) e auditoria do consentimento (P4) | M4-BE-04 | Opus | BD1, AU1 | |
| CG1 | Seed de carga determinístico e k6 em `tests/carga/` | M4-BE-06 | Sonnet | — | |
| X4 | e2e: `TC-ADM-01..05` | aceite | Opus | CT1, PR1, IM1, ES1 | |
| X5 | e2e: `TC-ADM-06..10` | aceite | Opus | PM1, CP1, FR1, CI1 | |
| X6 | e2e: `TC-ADM-11..13`, `TC-AVA-03`, `TC-LEG-03/04` | aceite | Opus | PE1, OC1, AV1, PN1, LG1 | |
| X7 | e2e: `TC-SEG-01..03` (BOLA, mass assignment e RBAC sem pendentes) e `TC-ADM-14` | aceite | Opus | tudo | |
| X8 | Contrato: as 98 operações sob `prism proxy --errors` (`TC-SEG-04`, `NODE_ENV=production`, `size=51`) e a cobertura de auditoria por `correlation_id` | aceite | Opus | tudo | |

**Levas** (até 2 workers em paralelo):

1. BD1 + AU1
2. CT1 + CI1
3. PR1 + OC1
4. IM1 + PM1
5. ES1 + CP1
6. LG1 + FR1
7. PE1 + AV1
8. PN1 + CG1
9. X4 + X5
10. X6 + X7
11. X8

**Regras:**
- A BD1 é integrada e verificada **sozinha** (`migration:run`, `migration:revert` e reaplicação no banco local) antes da AU1.
- As fatias de leitura (PE1, PN1) podem adiantar se sobrar um slot livre.
- Toda fatia que cria rota tira as operações dela da `PENDENTES_MARCO_4` e grava auditoria em toda mutação.
- Specs em `tarefas/m4/`. Na hora do disparo, a spec da fatia vai concatenada com um bloco do M4 e com a `spec-comum-backend.md`:
  - fatias de rota (CT1 a LG1): `tarefa + _comum-m4-fatias.md + spec-comum-backend.md`;
  - fatias X: `tarefa + _comum-m4-e2e.md + spec-comum-backend.md`;
  - BD1, AU1 e CG1: `tarefa + spec-comum-backend.md`.

## Registro

- 02/12: PR #34 aberto, sem revisão. O dono escolheu tirar a `feat/backend-marco4` da `feat/backend-marco3` (`2ec3a0d`).
  - Plano e specs commitados (`08f2b9c`).
  - P1..P4 decididas pelo dono, todas conforme a recomendação: Admin resolve a Ocorrência ao cancelar; painel em São Paulo com Estornos concluídos no período; carga em `ecommerce_carga` com k6 por Docker; consentimento auditado na LG1.
- 02/12: leva 1 disparada no Opus (run `run_4c6407c273d4`): BD1 (`be4-bd1`, `ctx_a5d14664742d`) e AU1 (`be4-au1`, `ctx_f0222b238055`). `apps/api` liberado nas duas worktrees.
- 02/12: BD1 integrada (`89b6418`).
  - Verificação: 560 unitários, 102 e2e. A migração foi revertida e reaplicada sem erro.
  - `ecommerce_app` já tinha todos os DELETE/UPDATE do §4.4, pelos privilégios padrão de `infra/postgres/init/01-papeis.sql`; nada foi concedido além das duas tabelas novas.
- 02/12: AU1 integrada (`fa286cf`, rebaseada sobre a BD1).
  - Verificação: 601 unitários e 102 e2e, inclusive `saude`, `cep` e `test:rate-limit` (núcleo sem banco intacto).
  - Prova do caminho real: os e2e de cancelamento pelo admin gravaram 10 linhas em `auditoria`, todas com autor Administrador e `correlation_id`.
  - Regras novas: o cancelamento repetido de Pedido já CANCELADO é no-op sem auditoria (o interceptor loga `auditoria_ausente`; a X8 não espera linha). A OC1 leva o bloco de auditoria junto ao extrair `cancelarPedidoNaTransacao`.
- 02/12: leva 2 disparada: CT1 no Sonnet (`be4-ct1`, `ctx_1b5d03c0baad`) e CI1 no Opus (`be4-ci1`, `ctx_2d0a80b92710`).
  - CI1 perguntou sobre a divergência entre tarefa e contrato. Resposta: o PATCH aceita só `papel`/`ativo` (o contrato manda), e mudar o próprio papel dá 409 `AUTO_DESATIVACAO_PROIBIDA` mesmo havendo outros Administradores.
- 02/12: CT1 integrada (`c470bd3`).
  - Verificação: 610 unitários e 102 e2e; o RBAC já cobre as 4 operações de Categorias.
  - Slug gerado do nome e mantido ao renomear. O `uq_categorias_slug` é por pai, então "Acessórios" sob dois pais é aceito.
  - Nota: no `excluir`, o ramo do 23503 consultaria numa transação abortada, mas é inalcançável, porque o `FOR UPDATE` na Categoria bloqueia o `KEY SHARE` da FK de quem insere filho.
- PR1 adiantada no slot livre (Sonnet). A 1ª tentativa (`ctx_0e3e7a105825`) não submeteu a tarefa (prompt vazio): parada e redisparada com `--task task_a1ea854989bd --retry-of` na mesma worktree (`ctx_279ec64efc3c`).
- 02/12: CI1 integrada (`3b1fd4c`, rebaseada sobre a CT1).
  - Verificação: 636 unitários e 102 e2e.
  - Uma instrução trava, em ordem de `id`, os Administradores ativos e o alvo, antes de contar.
  - O hash da senha temporária (argon2 + HIBP) é calculado fora da transação.
  - PATCH sem mudança real responde 200 sem auditoria (a X8 não espera linha).
  - Papel e desativação juntos revogam uma vez, com `DESATIVACAO`, e gravam duas auditorias.
- OC1 disparada no Opus (`be4-oc1`, `ctx_e79d3fcaf10c`).
- 02/12: PR1 integrada (`d2bd2a1`, rebaseada sobre a CI1).
  - Verificação: 665 unitários e 102 e2e (a rodada passou de 10 min com a OC1 rodando e terminou em background).
  - Produto nasce desativado, com Estoque 0; ativar trava o Produto e conta as imagens. Repetir ativar ou desativar é no-op sem auditoria.
  - Slug fixo na criação, com sufixo em colisão (`ON CONFLICT DO NOTHING`).
  - Achado: `/imagens/{arquivo}` só servia Produto ativo, o que quebraria o TC-ADM-03 e a RN-CAT-07. A correção entrou na spec da IM1: servir qualquer imagem cadastrada.
- 02/12: OC1 integrada (`a459b5f`, rebaseada sobre a PR1).
  - Verificação: 697 unitários e 102 e2e.
  - `cancelarPedidoNaTransacao` (`pedidos/cancelamento-na-transacao.ts`) carrega a auditoria do Pedido; Cliente, Administrador e resolução usam a mesma função. Os specs antigos do cancelamento não mudaram.
  - `resolverOcorrenciasAbertas` (`pedidos/resolucao-ocorrencia.ts`) faz o UPDATE por CTE só da ABERTA e audita.
  - P1: o `adminCancelarPedido` resolve a Ocorrência aberta (2ª linha de auditoria); com o Pedido já cancelado pelo Cliente, a resolução `PEDIDO_CANCELADO` só fecha a Ocorrência.
  - Liberar com o Pedido fora de PAGO/EM_SEPARACAO dá 409 `TRANSICAO_INVALIDA`. Os filtros da lista seguem o contrato (status, tipo, pedidoId).
- 02/12: leva 4 disparada: IM1 no Opus (`be4-im1`, `ctx_09f7dc9cc182`) e PM1 no Sonnet (`be4-pm1`, `ctx_afbd15f5dc4b`).
- 02/12: PM1 integrada (`dbc311e`).
  - Verificação: 714 unitários e 102 e2e. A rodada vermelha que o worker relatou não se repetiu.
  - A criação trava o Produto antes de checar sobreposição. Se o EXCLUDE recusar (23P01), a Promoção em conflito é lida em outra conexão e volta no 409.
  - Fim antes do início dá 422 `PRECO_PROMOCIONAL_INVALIDO` com `erros[].campo = fimEm` (segue o frontend.md).
- 02/12: IM1 integrada (`739ca1b`, rebaseada sobre a PM1).
  - Verificação: 736 unitários e 102 e2e.
  - Magic bytes conferidos antes do `sharp`. O 413 do multer vira `ARQUIVO_MUITO_GRANDE` por um interceptor.
  - O arquivo gravado é apagado se a transação falhar. Na remoção, sai do disco depois do commit (falha só loga).
  - `ArmazenamentoImagens.remover()` novo em `catalogo/`. `/imagens` serve qualquer imagem cadastrada.
  - Reordenar sem mudança: 200 sem auditoria. A remoção não renumera, então a reordenação aceita buracos na ordem.
- 02/12: leva 5 disparada: ES1 no Opus (`be4-es1`, `ctx_c51f94317b79`) e CP1 no Sonnet (`be4-cp1`, `ctx_3207ac525087`).
- 02/12: ES1 integrada (`ad199b6`).
  - Verificação: 764 unitários e 102 e2e.
  - `avisarEstoqueMinimo` (`pedidos/estoque-minimo.ts`) é o único caminho do `ESTOQUE_MINIMO_ATINGIDO`. Só dispara ao cruzar o mínimo para baixo e é chamado no painel e na Reserva (a CTE da criação passou a devolver `estoque_minimo`).
  - O payload traz `nomeProduto`, que as regras de notificação já leem.
  - O 409 de Estoque negativo usa `ESTOQUE_INSUFICIENTE` com `estoqueAtual` (o contrato não dá código).
- 02/12: CP1 integrada (`d06ebe4`).
  - O rebase sobre a ES1 conflitou na `PENDENTES_MARCO_4`; resolvido na worktree tirando os dois blocos.
  - Verificação: 793 unitários e 102 e2e.
  - Estourou o teto: 258 de 240 linhas; aceito.
  - Trava o Cupom, a linha que o checkout atualiza, e só então lê os usos. Depois do 1º uso, só validade, limite e situação mudam (409 `CUPOM_JA_UTILIZADO`).
  - Limite abaixo dos usos dá 400 no campo `limiteUsos`. Trocar o tipo limpa os campos do anterior. PATCH sem mudança: 200 sem auditoria.
- 02/12: leva 6 disparada: LG1 no Opus (`be4-lg1`, `ctx_8b5d0b1cc333`) e FR1 no Sonnet (`be4-fr1`, `ctx_8f91a1b31b87`).
- 02/12: a FR1 perguntou se faixas inválidas dão 400 ou 422. O contrato, o dtos.md e o frontend.md dizem 422 `FAIXAS_FRETE_INVALIDAS`; a spec da tarefa dizia 400 por engano e foi corrigida. O 400 fica só para o schema.
- 02/12: FR1 integrada (`46824d2`).
  - 1ª verificação: 2 unitários deram timeout de 5 s (argon2 em `senha.service.spec` e sharp em `armazenamento-imagens.service.spec`, fora da fatia) com o worker da LG1 carregando a máquina. Na nova rodada passaram os 817; os e2e já tinham passado (102).
  - Faixas validadas antes do banco: 422 `FAIXAS_FRETE_INVALIDAS` apontando `/faixas/N/campo`; 23P01 e `uq_faixas_ultima` dão o mesmo 422. A Região é travada e as faixas são trocadas numa transação.
  - Sem cache a invalidar. PUT sem mudança: 200 sem auditoria. 10 linhas acima do teto.
- 02/12: LG1 revisada (`977edff`) e devolvida com um ajuste: a exclusão com login bloqueado respondia 429, que o contrato não declara em `excluirMinhaConta`; passa a 401 `CREDENCIAIS_INVALIDAS`. Reaberta como `ctx_9c6d08f5357e`.
  - A anonimização confere com `ck_usuarios_anonimizado` e `ck_usuarios_credenciais`. Trava `tentativas_login` antes de `usuarios`, na ordem do login.
  - Para o dono: os payloads de `outbox_eventos` podem guardar o e-mail antigo (fora do §4.4).
- 02/12: PE1 disparada no Sonnet (`be4-pe1`, `ctx_66fccab1cdd6`). A AV1 entra quando a LG1 sair (máximo de 2 workers).
- 02/12: LG1 com o ajuste do 401 (`ec55f32`), juntado à 977edff num commit (`fa9e231`).
  - A verificação pegou uma regressão: o `afterAll` do `conta-perfil.e2e-spec.ts` não apaga mais o Cliente, porque a auditoria P4 o tornou autor e `fk_auditoria_autor` é RESTRICT sobre uma tabela imutável. Devolvida à LG1 (`ctx_8da59ba1b285`) para a limpeza deixar o autor inativo e anonimizado.
  - A regra entrou no `_comum-m4-e2e.md`. O timeout do webhook na mesma rodada foi carga (PE1 rodando).
- 02/12: PE1 integrada (`43510d6`).
  - Verificação: 837 unitários e 102 e2e.
  - `montarDetalheAdmin` (`pedidos/pedido-admin-saida.ts`) serve o detalhe e o `adminCancelarPedido`, e mostra o Cliente anonimizado como "Cliente", sem e-mail.
  - Atraso só para PAGO ou EM_SEPARACAO (RN-LOG-06). Busca do Cliente por nome, e-mail ou dígitos de CPF.
- 02/12: AV1 disparada no Sonnet (`be4-av1`, `ctx_d2ffcc5611e6`).
- 02/12: LG1 com a limpeza dos e2e (`84b2e92`): `test/apoio-usuarios.ts` (`removerUsuariosDeTeste`) anonimiza o Cliente autor, só desativa o interno autor e apaga os demais. Juntada numa fatia (`d924809`, rebaseada sobre a PE1).
- 02/12: LG1 integrada (`97dbffb`).
  - Verificação: 852 unitários e 102 e2e. A regressão de limpeza foi resolvida.
- 02/12: AV1 integrada (`d067260`).
  - O rebase sobre a LG1 e a PE1 conflitou na `PENDENTES_MARCO_4`; resolvido na worktree. Agora a lista só tem o `adminObterPainel`.
  - Verificação: 873 unitários e 102 e2e.
  - `travarProdutoAvaliado` e `recalcularNotaProduto` são exportadas e compartilhadas com o Cliente. Ocultar já oculta ou exibir já visível é 200 sem auditoria.
  - A regra de limpeza do `_comum-m4-e2e.md` foi estendida às FKs RESTRICT do Administrador que agiu.
- 02/12: leva 8 disparada no Sonnet: PN1 (`be4-pn1`, `ctx_1bb958596cda`) e CG1 (`be4-cg1`, `ctx_a547db7c48df`; spec sem o `_comum-m4-fatias.md`, porque não é rota).
- 02/12: PN1 revisada (`e31e604`, rebaseada como `1d36b35`, verificação em curso).
  - A receita pode ser negativa; o ticket médio é 0 quando a receita do mês é <= 0 (`minimum: 0` no contrato).
  - A lista de Estoque Mínimo só traz Produtos ativos. `periodosDoPainel` fica em `common/tempo`.
- 02/12: X4 disparada no Opus (`be4-x4`, `ctx_34bbea01d043`) no slot da PN1, porque só depende de fatias já integradas.
- 02/12: PN1 integrada (`6a313bb`).
  - Verificação: 882 unitários e 102 e2e.
  - A `PENDENTES_MARCO_4` ficou vazia, tipada como `string[]`; a X7 a remove.
- 02/12: CG1 revisada (`507f44f`, rebaseada como `89dd17d`, verificação em curso).
  - Estourou o teto: 423 de 350 linhas (gerador 167, seed 105, k6 151). Aceito: é ferramenta de gate.
  - O seed recusa produção e não imprime URL nem senha; a senha dos Clientes vem de `CARGA_CLIENTE_SENHA`.
  - O k6 divide 15 VUs de leitura e 5 de Pedido, usa o Cupom FIXO50 e cancela cada Pedido criado.
- 02/12: X5 disparada no Opus (`be4-x5`, `ctx_f8f71889e530`).
- 02/12: CG1 integrada (`562a6bc`).
  - Verificação: 891 unitários e 102 e2e.
  - Com ela fecham as 16 fatias de rota e ferramenta. Faltam X4..X8 e o gate.
- 02/12: X4 entregue (`f072149`, rebaseada como `7b10fa8`, verificação em curso). X6 disparada no Opus (`be4-x6`, `ctx_5a07f4e45b2d`). Lições da X4 (relay e `AmbientePedidos`) no `_comum-m4-e2e.md`.
- 02/12: decisão do dono sobre o e-mail antigo no outbox (pendência levantada pela LG1): incluir.
  - Conferi os 6 pontos que escrevem em `outbox_eventos`: nenhum payload leva e-mail, nome, CPF ou telefone (só ids, números, Status, motivo de recusa, rastreio e nome de Produto). As Notificações a exclusão já apaga.
  - Sem mudança de produção. A garantia virou checagem no TC-LEG-04 da X6, que confere por SQL que o outbox do Cliente excluído não contém nenhum dos dados dele.
- 02/12: X5 entregue (`cb61699`), na fila de verificação depois da X4.
  - TC-ADM-08 usa a Região 4, porque o `catalogo-frete` conta com a 0 vazia. TC-ADM-10 desativa os outros Administradores por SQL e os restaura.
  - Achado: o 409 `ULTIMO_ADMINISTRADOR_ATIVO` só sai numa corrida. Virou o item 5 da X7: Promise.all, 2 Administradores, repetido 5 vezes.
- 02/12: X7 disparada no Opus (`be4-x7`, `ctx_0309ad1abb03`).
- 02/12: X4 integrada (`e80d9e5`).
  - Verificação: 891 unitários e 108 e2e (25 suítes). É a primeira rodada que exercita a CT1, PR1, IM1 e ES1 de ponta a ponta, e nenhum defeito apareceu.
- 02/12, ~18:30–20:10: o limite de uso da conta parou a X6 (3 de 4 arquivos escritos, sem commit) e a X7 (nada escrito).
  - Retomadas às 20:15 nas mesmas worktrees: X6 `ctx_3d3932969ad7`, X7 `ctx_660aad24a972`.
  - X5 rebaseada sobre a X4 (`72016fb`), verificação em curso.
- 02/12, ~20:20: o Claude Code matou a verificação da X5 por falta de memória (X6 e X7 rodando juntas).
  - A rodada deixou `.git/verify-api.lock` (20:13), apagado às 20:33 sem nenhum `node` vivo.
  - O dono liberou RAM. Daqui em diante as verificações só rodam com no máximo 1 worker ativo.
- 02/12: X6 entregue (`1384a6e`): TC-ADM-11, 12, 13, TC-AVA-03, TC-LEG-03 e 04, com a corrida das Ocorrências e a checagem do outbox. Rebaseada como `e11452f`, verificação em curso.
- 02/12: X7 entregue (`1668254`).
  - Mass assignment em 41 das 60 escritas. `foraDoMassAssignment` tem 19: 1 multipart e 18 sem corpo.
  - RBAC exige 401/403/403 nas 48 operações internas; a `PENDENTES_MARCO_4` foi removida. BOLA em 13 rotas.
  - A corrida do último Administrador usa uma barreira (`FOR UPDATE` e `pg_blocking_pids`), porque o guard confere a sessão no banco e a perdedora podia receber 401 em vez do 409.
- 02/12: X5 integrada (`faa40c0`).
  - Verificação: 891 unitários e 113 e2e (27 suítes).
- 02/12, ~21:30: a verificação da X6 pendurou o Jest por 50 min.
  - Os 121 testes passaram, mas o afterAll do `lgpd.e2e-spec.ts` falhou em `fk_notificacoes_usuario`: `removerUsuariosDeTeste` só apagava as Notificações dos autores de auditoria, e os outros Administradores do teste recebem Notificações pelo relay.
  - Correção do worker (`d494026`): a lista APAGAR vale para todos os ids, e `AmbienteAdminOperacao.encerrar` fecha a app num finally. Juntada à X6 num commit só.
  - Pendente fora do M4: `AmbientePedidos.encerrar` e `AmbientePagamentos.encerrar` ainda não fecham a app num finally.
- 02/12: X7 integrada (`4e95f13`). Verificação: 891 unitários e 122 e2e (30 suítes).
- 02/12: X6 integrada (`a3cfe2f`). Verificação: 891 unitários e 130 e2e (34 suítes).
- 02/12: X8 entregue (`21eb94f`), rebaseada como `f35aa80`. A verificação falhou em 5 testes do `contrato-prism`:
  - `compararProdutos` esperava 422 e veio 200 (da suíte, voltou ao worker);
  - a suíte supunha uma Região de Frete além da 6 com Faixas (da suíte, voltou ao worker);
  - `adminResolverOcorrencia` 409: **defeito do contrato**. O `oneOf [ProblemaOcorrenciaJaResolvida, Problema]` casa os dois esquemas, porque o primeiro é `allOf` do segundo, e o Prism recusa a resposta. Levado ao dono (mudança de contrato pede os dois devs);
  - os outros 2 (cobertura das 98 e auditoria) são cascata.
- 02/12, ~22:05: X8 corrigida pelo worker (`58905ae` e `7bf1f40`): Produtos sob raízes diferentes no `compararProdutos` e a Região 8 com estado próprio e faixas contíguas.
  - `test:contrato` sozinho: 21 de 24. Restam só o 409 do `adminResolverOcorrencia` (contrato, com o dono) e as cascatas dele (`adminOcultarAvaliacao` e `adminExibirAvaliacao`, que rodam depois no mesmo teste).
- 02/12: contrato corrigido com o aval do dono (`c48cd17`): o 409 de `adminResolverOcorrencia` passou de `oneOf` para `anyOf`. Lint do contrato verde e tipos gerados iguais. Falta o ok do segundo dev na revisão do PR.
- 02/12: X8 integrada (`987b19d`). Verificação: 891 unitários e 143 e2e (35 suítes), com as 98 operações sob `prism proxy --errors`.
- 02/12, gate final na ponta (`987b19d`): lint, typecheck, build, unit (891), `test:rate-limit`, `migration:run` e e2e (143) verdes. O revert e a reaplicação da `AuditoriaEExportacoes` passaram.
- 02/12, carga (decisão P3): banco próprio no container `loja-carga-pg` (postgres:18-alpine, porta 5433, init do `infra/postgres/init`), seed padrão, 10.000 Produtos (semente 20261127) e k6 pelo `grafana/k6`, 20 VUs por 2 min.
  - p95: listagem 195 ms, detalhe 66 ms, `criar_pedido` 240 ms, zero 5xx. **Busca: 2,2 s (mínimo 921 ms), acima dos 300 ms.**
  - Um POST /v1/pedidos de 250 deu 409 `ESTOQUE_INSUFICIENTE` (Produto sorteado esgotado na carga): regra de negócio, não defeito.
  - Causa da busca: o JIT do PostgreSQL (615 ms de compilação para uma consulta de ~28 ms). O Postgres nativo dos e2e não tem JIT; a imagem do docker-compose tem. Com `jit = off` no papel da API, a busca caiu para 90-126 ms.
  - Correção: fatia DS1 (JIT desligado na conexão da API), dispatch `ctx_8660f0041f9a`.
- 02/12: DS1 integrada (`8654ccd`): `extra: { options: '-c jit=off' }` nas opções de runtime do TypeORM (as de migração não mudam). Verificação: 892 unitários e 144 e2e (36 suítes).
- 02/12, ~23:20: carga refeita na ponta (`8654ccd`), mesmo banco e mesmo k6. **Todos os limites passaram:**
  - p95: busca 81 ms, listagem 16 ms, detalhe 6 ms (limite 300 ms, RNF-DES-02); `criar_pedido` 82 ms (limite 800 ms, RNF-DES-03); zero 5xx; checks 6798 de 6798; 283 Pedidos criados e cancelados.
- **Marco 4 do back fechado na `feat/backend-marco4`**, sem push. Pendências para o PR:
  - ok do segundo dev na mudança de contrato `c48cd17`;
  - fora do M4: `AmbientePedidos.encerrar` e `AmbientePagamentos.encerrar` sem finally;
  - o `guard-flags.mjs` barra a linha de gate padrão dos e2e em Write/Edit e até no texto de mensagens do `orca`: todo worker de e2e precisa do ajuste local.
  - Herdadas, não puxadas: K1 (evento `PEDIDO_CRIADO` e evento próprio de expiração) e as duas linhas do simulador no `.env.example`.
- 02/12, decisões do dono para fechar na PR:
  - K1 encerrada sem implementar: nenhuma regra a exige. A RN-NOT-01 notifica mudança de Status; a expiração já notifica pela transição normal (`PEDIDO_STATUS_ALTERADO` para `CANCELADO`), e a criação não é mudança de Status.
  - `.env.example`: o dono inclui na PR `GATEWAY_SIMULADO_EMITIR_WEBHOOKS=true` e `# GATEWAY_SIMULADO_WEBHOOK_URL=http://127.0.0.1:3001/v1/webhooks/pagamentos`.
  - Limpeza dos testes: fatia TL1 (`ctx_e6b78f84657e`), entra na mesma PR.
  - PR aberta antes da TL1, a pedido do dono.
- 02/12: PR #35 aberto (`feat/backend-marco4` → `main`).
- 02/12: TL1 integrada (`a8bb012`): `AmbientePedidos.encerrar`, `AmbientePagamentos.encerrar` e os afterAll de `contrato-prism` e `problem-details-producao` fecham app e banco mesmo com falha na limpeza. Verificação: 892 unitários e 144 e2e (36 suítes).
