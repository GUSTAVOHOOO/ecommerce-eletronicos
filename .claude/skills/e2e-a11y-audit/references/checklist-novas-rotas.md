# Checklist complementar para novas rotas e componentes

Para cada rota ou componente novo/alterado no diff, verifique explicitamente (no código e nos specs em `apps/web/e2e/`):

- **Teclado e skip link (`2.1.1`, `2.4.3`):** 1º `Tab` alcança `a.skip-link` apontando para `#conteudo`; toda ação interativa opera só com `Tab`/`Shift+Tab`/`Enter`/`Space`/`Esc` sem armadilha de foco.
- **Foco visível e desobstruído (`2.4.7`, `2.4.11`):** indicador `outline`/`box-shadow` visível em Claro e Escuro; headers `sticky` ou banners não encobrem o elemento focado (`verificarNavegacaoTecladoEFocoVisivel`).
- **Reflow e alvos (`1.4.10`, `2.5.8`):** `scrollWidth <= innerWidth` em `375×812` (`verificarSemOverflowHorizontal`); todo controle interativo visível ≥ `24×24 px` (`verificarAlvosMinimos`).
- **Formulários e status (`3.3.1`, `3.3.3`, `4.1.3`):** `<label>` associado, `aria-invalid`, `aria-describedby` ligado à mensagem específica do erro, `role="alert"` / `aria-live` em alertas dinâmicos e em `app/error.tsx`.
- **Tema por breakpoint e movimento (`CSS-15`):** alternância funcional em desktop (`[data-theme-set]`) e mobile (`[data-theme-cycle]`) via `definirTema()`, e respeito a `prefers-reduced-motion`.
