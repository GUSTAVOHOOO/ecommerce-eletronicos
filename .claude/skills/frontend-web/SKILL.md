---
name: frontend-web
description: Regras e armadilhas verificadas de front-end Next.js (App Router, React, TypeScript, Tailwind) em produção, cobrindo componentes, rotas, consumo de uma API real, sessão por cookie, formulários, estilo, ambiente, segurança HTTP, SEO, monitoramento, acessibilidade, desempenho e testes. Usar ao criar, alterar, revisar ou depurar páginas, componentes, formulários, Server Actions, login e permissões no front, ou a ligação do front com a API. Fora de escopo são o back-end, o banco, o hash de senha e a validação de JWT (ver backend-api).
---

# Front-end web em produção

A página decide o que mostrar, a API decide o que é permitido. O navegador nunca vê o token nem chama a API.

## Regras críticas

- **Modo e entrega:** preserve helpers, rotas e marcadores `// [ID]` em código existente; falha de segurança ou dados prevalece sobre convenção (detalhes em [modo-e-entrega.md](references/modo-e-entrega.md)).
- **Versões do Next:** antes de afirmar uma API do Next, confira `node_modules/next/dist/docs/` e a versão em `package.json`.
- **Invariantes e verificação do monorepo:** siga `apps/web/AGENTS.md` e `.claude/rules/*.md`; use `/verify-web` para verificação e `/e2e-a11y-audit` para WCAG 2.2 AA + teclado.
- **Leitura sob demanda:** abra **no máximo duas ou três** referências por tarefa (via `README.md` da pasta ou `node .claude/skills/frontend-web/scripts/consultar.mjs ID...` / `--listar PREFIXO`).

## Índice de referências

| Assunto | Referência |
|---|---|
| Modo de trabalho, versões do Next e checklist de entrega | [modo-e-entrega.md](references/modo-e-entrega.md) |
| Tabela rápida `Errado` × `Certo` das regras por ID | [resumo-regras.md](references/resumo-regras.md) |
| Cenários de prova esperados (erros HTTP, sessão, a11y) e comandos | [cenarios-prova.md](references/cenarios-prova.md) |
| Estrutura de componente, props, estado, JSX, JavaScript | [componentes/](references/componentes/README.md) |
| Pastas de rota, layouts, params, links, loading e erro | [rotas/](references/rotas/README.md) |
| Cliente HTTP, schemas de resposta, cache, erros da API | [dados-api/](references/dados-api/README.md) |
| Cookie, login, logout, papéis, escopo | [auth-sessao/](references/auth-sessao/README.md) |
| RHF, Zod, mensagens, validação no servidor | [formularios/](references/formularios/README.md) |
| Tailwind, tokens, fontes, foco | [estilo/](references/estilo/README.md) |
| Ambiente, headers, CSP, SEO, monitoramento, listas, a11y, desempenho, tema | [producao/](references/producao/README.md) |
| Vitest, Playwright | [testes/](references/testes/README.md) |
| Bibliotecas permitidas, árvore de pastas, decisões | [stack/](references/stack/README.md) |

IDs removidos: [removidas.md](references/removidas.md). Fontes (`[SLIDE]` curso, `[DOCS]` documentação, `[DECISÃO]` projeto) e manutenção: [fontes-e-manutencao.md](references/fontes-e-manutencao.md). Cite ID e origem sem tratar decisão local como exigência externa. Para deploy e hospedagem, siga a documentação oficial da versão instalada e avise quem pediu.
