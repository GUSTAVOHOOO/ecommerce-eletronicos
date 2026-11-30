# Modo de trabalho, versões e checklist de entrega

## Antes de começar

**Escolha o modo:**

- **Código existente (alterar ou revisar):** preserve helpers, rotas, nomes e os marcadores `// [FORM-17]`. Mude o que o pedido exige; melhoria de estilo ou de arquitetura vira sugestão separada. Divergência entre o código e uma regra é achado: liste, não reescreva por conta própria.
- **Código novo:** siga o padrão do projeto e aplique as regras da skill onde ele não tiver padrão.

Falha de segurança ou de dados prevalece sobre convenção: corrija, ou avise se estiver fora do pedido.

**Versões:** este Next tem mudanças incompatíveis. Antes de afirmar uma API do Next, leia o guia pertinente em `node_modules/next/dist/docs/` e confira a versão no `package.json`. Se a doc local faltar, diga que usou a oficial e qual versão. Entregue o pedido; extras viram uma linha de sugestão. Nomes como `ocorrencia` e `setor` nas referências são ilustração.

## Antes de entregar

- **Contrato e marcadores:** em código existente, compare cada página e action com a original (rota, props, retorno); diferença sem defeito vira sugestão. Marque a escolha relevante com `// [FORM-17]` ou `{/* [CSS-03] */}`, só com IDs existentes.
- **Segurança:** item ausente das tabelas "Dados e API" e "Sessão e permissões" (em [resumo-regras.md](resumo-regras.md)) é defeito: corrija, ou liste se exigir pacote novo (`STACK-06`).
