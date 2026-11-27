## Resumo
<!-- Descreva o que foi feito e qual Marco / Caso de Uso (UC) ou RNF este PR atende. -->

## Tipo de mudança
- [ ] `feat` — Nova funcionalidade
- [ ] `fix` — Correção de bug
- [ ] `refactor` / `test` / `chore` / `docs`
- [ ] Alteração em `packages/contrato/` (exige aprovação do outro dono: `@GUSTAVOHOOO` ou `@maiocacedo`)

## Checklist obrigatório antes de pedir revisão
- [ ] Termos de domínio conferidos com `GLOSSARY.md` (sem termos da coluna _Evitar_).
- [ ] Variáveis de ambiente novas documentadas no `.env.example` e validadas no Zod (`RNF-FLX-02`).
- [ ] Nenhum segredo em código ou variável `NEXT_PUBLIC_*` (`RNF-SEG-23`).
- [ ] Se alterou `openapi.yaml`: `redocly lint` passou e tipos de `@loja/contrato` foram regenerados sem diff pendente (`RNF-MAN-01`).
- [ ] Se alterou esquema do banco: migração escrita à mão (`synchronize: false`, `ADR-0011`) + `REVOKE` de privilégios conferido se tabela imutável.
- [ ] Testes locais passando (`pnpm lint`, `pnpm typecheck`, testes unitários/e2e afetados).

## Evidências de verificação
<!-- Cole comandos executados e resultado resumido (ou prints de 360 px / 1280 px para telas). -->
