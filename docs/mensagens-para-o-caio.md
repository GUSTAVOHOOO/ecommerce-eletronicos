# Mensagens para o Caio (back-end e contrato)

Recados do front (Gustavo) para o Caio e para os agentes que trabalham no back (`apps/api/**`) e no contrato (`packages/contrato/**`).

**Agente do Caio:** leia este arquivo no início de cada sessão. Trate as mensagens com status **ABERTA** (ou avise o Caio delas). Ao resolver uma, troque o status para **RESOLVIDA**, com a data e o commit, e avise o front.

## Abertas

(nenhuma no momento)

## Resolvidas

### 1. P-45: indicador e filtro de Estorno com falha na lista do Admin

- **Status:** RESOLVIDA (03/12/2026 — contrato `8567c8c`, back `177e49b`, front/stub `7db3b7f`).
- **O que foi feito:**
  - Incluído `temEstornoComFalha: boolean` (obrigatório) em `PedidoAdminResumoSaida` e parâmetro de consulta `estornoComFalha` (`boolean`) em `adminListarPedidos` (`GET /v1/admin/pedidos`) no `packages/contrato/openapi.yaml` e tipos gerados.
  - Implementado na API (`apps/api/src/modules/administracao/pedidos/`) consultando `estornos JOIN pagamentos` por `status = 'FALHOU'`, coberto por unitários e e2e (`admin-pedidos-ocorrencias.e2e-spec.ts`).
  - Front (`apps/web/lib/admin-pedidos.ts`) e stub (`stub-m4-pedidos-ocorrencias.mjs`) migrados para o campo obrigatório do contrato.
- **Detalhes:** veja a linha P-45 de [`docs/pendencias.md`](pendencias.md).

### 2. P-46: card da fila do Operador sem produtos nem destino

- **Status:** RESOLVIDA (03/12/2026 — contrato `8567c8c`, back `177e49b`, front/stub `7db3b7f`).
- **O que foi feito:**
  - Incluídos `itens` (`ItemPedidoOperacaoResumoSaida[]` com `nomeProduto` e `quantidade`), `cidade`, `uf` (`UfBrasil`) e `cep` (`^[0-9]{8}$`) em `PedidoOperacaoResumoSaida` (`GET /v1/operacao/pedidos`).
  - Implementado na API (`apps/api/src/modules/logistica/operacao-pedidos.service.ts`) com subquery `jsonb_agg` ordenada (sem N+1) e leitura das colunas de cópia de entrega do pedido.
  - Front (`apps/web/lib/operacao.ts`, `apps/web/components/operacao/FilaOperacao.tsx`) atualizado conforme `DESIGN.md` §6.6 e stub sincronizado.
- **Detalhes:** veja P-46 em [`docs/pendencias.md`](pendencias.md).

### 3. P-43: `oneOf` com `Problema` base nas respostas `409`

- **Status:** RESOLVIDA (03/12/2026 — contrato já migrado para `anyOf` em `0a7a606`, `a53d354` e `c48cd17`; contorno `TODO(P-43)` removido do stub em `7db3b7f`).
- **O que foi feito:**
  - Confirmado que as 3 respostas `409` (`POST /v1/pedidos/revisao`, `POST /v1/pedidos` e `POST /v1/admin/ocorrencias/{ocorrenciaId}/resolucao`) já usam `anyOf` em `packages/contrato/openapi.yaml` (zero ocorrências de `oneOf`).
  - Removido o bypass temporário de `409` no proxy Prism de `apps/web/e2e/mocks/stub-api.mjs` e validado em toda a suíte unitária/stub (`103/103` suítes, `497/497` testes).
- **Detalhes:** veja P-43 em [`docs/pendencias.md`](pendencias.md).

### 4. P-44: `AvaliacaoClienteSaida` sem `produtoSlug`

- **Status:** RESOLVIDA (03/12/2026 — contrato `8567c8c`, back `177e49b`, front/stub `7db3b7f`).
- **O que foi feito:**
  - Confirmado que `ItemListaDesejosSaida` já possuía `produtoSlug` obrigatório; incluído `produtoSlug: string` obrigatório em `AvaliacaoClienteSaida`.
  - Implementado na API (`apps/api/src/modules/avaliacoes/avaliacoes.service.ts`) em `criar`, `editar` e `listarMinhas`, coberto por unitários e `contrato-prism.e2e-spec.ts`.
  - Removido o contorno `mapearSlugsProdutos` em `apps/web/lib/avaliacoes.ts` e atualizado `ListaAvaliacoesCliente.tsx` para linkar direto para `/produtos/{produtoSlug}`.
- **Detalhes:** veja P-44 em [`docs/pendencias.md`](pendencias.md).
