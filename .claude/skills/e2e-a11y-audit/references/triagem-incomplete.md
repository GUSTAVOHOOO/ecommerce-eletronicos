# Triagem dos anexos `axe-incomplete-*.json` e traces

- `executarAuditoriaA11y(page, testInfo, nome)` em `apps/web/e2e/helpers/a11y.ts` anexa `axe-incomplete-<nome>.json` com o resumo dos 4 estados (`violations`, `incomplete`, `passes`, `inapplicable`) e nós pendentes.
- Quando houver falhas, inspecione traces e anexos em `apps/web/test-results/`. Para inspecionar anexos mesmo em execuções verdes sem alterar `playwright.config.ts`, passe `-- --reporter=json` ao comando `test:e2e` e leia os `attachments` gerados.
- Classifique cada item em `incomplete`:
  - **Defeito real:** contraste insuficiente ou atributo ARIA ambíguo confirmado → reportar como **Bloqueante**.
  - **Falso positivo confirmado:** ex.: texto sobre gradiente/imagem com contraste verificado → documentar justificativa curta.
  - **Requer checagem manual:** marcar explicitamente para verificação visual/leitor de tela pelo humano.
