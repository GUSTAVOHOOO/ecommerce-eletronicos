# Formato de retorno ao contexto pai

Devolva uma resposta enxuta contendo:

1. **Cobertura executada:** comandos rodados (com exit code), rotas auditadas, projetos (`mobile`/`desktop`) e temas (`Claro`/`Escuro`).
2. **Tabela de achados:**

| Severidade | Critério WCAG | Rota / Componente | Viewport / Tema | Evidência (seletor, `axe-incomplete-*` ou trace) | Correção recomendada |
|---|---|---|---|---|---|
| Bloqueante / Triagem / Melhoria | ex.: `2.4.11` | ... | ... | ... | ... |

3. **Itens pendentes de validação manual:** liste o que não pôde ser provado automaticamente (ex.: leitura em leitor de tela ou item `incomplete` sobre gradiente).
