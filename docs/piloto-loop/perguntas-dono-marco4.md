# Perguntas abertas ao dono — Marco 4

Levantadas pela M4-00 (plano, 01/12/2026). Só a Fase B e a Fase C dependem delas; a Fase A (painel do Admin) segue sem esperar.

1. **44ª operação:** o `openapi.yaml` tem `POST /admin/pedidos/{id}/cancelamento` (`adminCancelarPedido`), que não está na lista de 43 do §9.4. O plano já a cobre na M4-18/M4-20. Confirmar que entra.
2. **`/conta` (Fase B, M4-27):** OK para editar `apps/web/app/(cliente)/conta/**` (área do redesenho do Marco 1)? E qual UX prefere para a aba Privacidade/LGPD: seção na mesma página ou abas com parâmetro na URL?
3. **Rodapé institucional (M4-26, `TC-LEG-01`):** além da loja `(loja)`, em quais grupos ele aparece (`(cliente)`, `(logistica)`, `(admin)`, login)?
4. **CSP (M4-30):** pode manter `style-src 'unsafe-inline'` se os portais do Base UI emitirem estilo inline, deixando `script-src` estrito com nonce?
5. **Navegadores (M4-32):** os binários Firefox e WebKit do Playwright estão instalados nesta máquina? Instalar exige `playwright install`, que baixa pacotes.

## Atualização do orquestrador (01/12/2026, ~04:50)

- **Pergunta 5 respondida pelos fatos:** só o Chromium está em `%LOCALAPPDATA%/ms-playwright` (`chromium-1248/1254/1255`, `chromium_headless_shell-*`). **Firefox e WebKit não estão instalados.** A M4-32 não foi disparada, porque o agente apenas pararia e reportaria. Para liberá-la, o dono pode rodar `pnpm --filter web exec playwright install firefox webkit` (baixa ~200 MB) e dizer OK.
- **Ainda bloqueadas pelo dono:** M4-27 (aba LGPD em `/conta`, pergunta 2) e, depois dela, M4-29 (E2E LGPD).
