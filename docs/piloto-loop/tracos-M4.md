# Traços do piloto-loop — Marco 4 (`apps/web`)

Registrados pelo 4º orquestrador dos Marcos 3 e 4 (01/12/2026). A curadoria é do dono: não edite `.claude/rules/**` nem `apps/web/AGENTS.md` a partir daqui.

| # | Tarefa | Erro | Regra sugerida |
|---|---|---|---|
| M4-T1 | M4-17, 18, 19, 20, 21, 25 | A 1ª volta do `verify:tarefa` caiu por `node_modules` ausente na worktree filha **e** LOC acima do teto (até 363/250). Repete M3-T3/M3-T4 em 6 tarefas seguidas. | Na spec comum: rodar `pnpm install --frozen-lockfile` e somar a LOC de todos os arquivos (`git diff --shortstat` + não rastreados) **antes** da 1ª volta; com 5+ arquivos, orçar linhas por arquivo. |
| M4-T2 | M4-08 | `NextRequest.formData()` falha no jsdom. | Em `web-testes-vitest.md`: usar `vi.spyOn(req, 'formData')` e `userEvent.setup({ applyAccept: false })` no upload. |
| M4-T3 | M4-17 | Regex ampla `/(senha\|hash)/i` sobre o JSON de contas casou com `trocaSenhaObrigatoria`. | Em `web-testes-vitest.md`: checar chaves exatas de segredo e os valores gerados, nunca regex ampla sobre JSON. |
| M4-T4 | M4-23, M4-24 | `getByRole('alert')` sem escopo colide em strict mode com `#__next-route-announcer__`; `getByText('4 un.')`/`getByRole('cell')` colidem com banners e `aria-label` de botões. | Em `web-e2e-playwright.md`: escopar `getByRole('alert')` em `main`/região e usar `exact: true` em KPIs numéricos e células. |
| M4-T5 | M4-21 → M4-24 → M4-FIX-02 (**defeito real**) | No 409 `OCORRENCIA_JA_RESOLVIDA`, `revalidatePath` + `router.refresh()` desmontavam o formulário (a ocorrência passava a RESOLVIDA) e o alerta sumia em milissegundos. O E2E da M4-24 passou capturando o alerta efêmero com `MutationObserver`; o defeito foi pego na revisão do orquestrador. | Em `web-acessibilidade`/`AGENTS.md`: mensagem de erro que precisa sobreviver a um refresh tem de vir do servidor (ex.: `?conflito=...` lido pela página). Em `web-e2e-playwright.md`: proibido `MutationObserver` para "pegar" alerta; se só assim passa, é defeito de UX. |
| M4-T6 | M4-25 | O `stub-api.mjs` chama `u.email.toLowerCase()` no cadastro/login; anonimizar com `email: null` derrubaria o stub. | Documentar no stub: `usuario.email` nunca é `null` (usar `anonimizado-<uuid>@anonimizado.invalid` + `anonimizado: true`). |
| M4-T7 | M4-19 | `git add` sem aspas em caminho com `(admin)` falha no PowerShell. | Na spec comum: sempre citar caminhos de route groups com parênteses. |
| M4-T8 | M4-20 | A contagem "Estornos com falha" da lista lê `estornoComFalha`/`temEstornoComFalha`, que não existem em `PedidoAdminResumoSaida` (fica 0 com o stub; o filtro funciona). | Revisar com o Caio se o resumo deve expor o indicador (pendência de contrato) ou remover a contagem. |
