# Mensagens para o Caio (back-end e contrato)

Recados do front (Gustavo) para o Caio e para os agentes que trabalham no back (`apps/api/**`) e no contrato (`packages/contrato/**`).

**Agente do Caio:** leia este arquivo no início de cada sessão. Trate as mensagens com status **ABERTA** (ou avise o Caio delas). Ao resolver uma, troque o status para **RESOLVIDA**, com a data e o commit, e avise o front.

## Abertas

### 1. P-45: indicador e filtro de Estorno com falha na lista do Admin

- **Status:** ABERTA (01/12/2026, pedido do Gustavo).
- **Pedido:**
  - Em `packages/contrato/openapi.yaml`, incluir `temEstornoComFalha: boolean` (obrigatório) em `PedidoAdminResumoSaida`.
  - Incluir o parâmetro de consulta `estornoComFalha` (boolean) em `adminListarPedidos` (`GET /v1/admin/pedidos`).
  - Implementar os dois na API.
- **Por quê:**
  - A `D-57` pede que o Administrador veja com prioridade os pedidos cujo Estorno falhou.
  - Hoje o contrato não tem nem o campo nem o filtro.
  - A tela `/admin/pedidos` do front já tem o bloco "Estornos com falha", mas, com a API real, a contagem fica sempre 0 e o filtro não filtra.
- **Detalhes:** veja a linha P-45 de [`docs/pendencias.md`](pendencias.md).

### 2. P-46: card da fila do Operador sem produtos nem destino

- **Status:** ABERTA (01/12/2026, achado no teste exploratório do Operador).
- **Pedido:** em `PedidoOperacaoResumoSaida` (`GET /v1/operacao/pedidos`), incluir um resumo dos itens (`nomeProduto`, `quantidade`) e `cidade`, `uf` e `cep` do destino.
- **Por quê:** o `DESIGN.md` §6.6 pede essas informações no card da fila. Hoje o Operador só vê "N itens" e precisa abrir cada pedido.
- **Detalhes:** veja P-46 em [`docs/pendencias.md`](pendencias.md).

### 3. P-43: `oneOf` com `Problema` base nas respostas `409`

- **Status:** ABERTA (desde o Marco 2).
- **Pedido:**
  - Trocar `oneOf` por `anyOf` nas 3 respostas `409` de `openapi.yaml`:
    - `POST /v1/pedidos/revisao`;
    - `POST /v1/pedidos`;
    - ocorrências.
  - Outra opção é restringir `codigo` por um enum exclusivo em cada ramo.
- **Por quê:** o Prism converte um `409` válido em `500`. O front usa um contorno no stub de testes.
- **Detalhes:** veja P-43 em [`docs/pendencias.md`](pendencias.md).

### 4. P-44: `AvaliacaoClienteSaida` sem `produtoSlug`

- **Status:** ABERTA (desde o Marco 3).
- **Pedido:**
  - Incluir `produtoSlug` em `AvaliacaoClienteSaida`.
  - Fazer o mesmo em `ItemListaDesejosSaida`, se faltar.
- **Por quê:** a página do produto só abre por `/produtos/{slug}`. Sem o slug, o front monta o link com um contorno.
- **Detalhes:** veja P-44 em [`docs/pendencias.md`](pendencias.md).

## Resolvidas

(nenhuma ainda)
