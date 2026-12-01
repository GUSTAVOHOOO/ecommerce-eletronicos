# Aceite do Marco 2 no back-end (fatias)

Branch: `feat/aceite-backend-marco2`, a partir de `feat/eventos-sse-marco2`. Referência: `docs/plano-de-implementacao.md` §7.5 (casos) e §7.6 (gate).

## Cobertura antes desta fase (01/12/2026)

- Com e2e marcado pelo ID: `TC-PAG-02/04/05`, `TC-SIS-01..05`, `TC-SIS-07`, `TC-SIS-08`.
- Com teste unitário: `TC-PED-01` (12 cenários e 1.000 divisões em `src/modules/totais/calculo.spec.ts`).
- Cobertos por `test/carrinho.e2e-spec.ts`, mas sem o ID no nome: carrinho (`TC-CAR-01/02/04`, a confirmar).
- **Sem e2e commitado:** `TC-PED-02..08`. O PR #25 cita testes em PostgreSQL isolado que não estão no repositório.
- **Validação de contrato:** o passo de e2e do CI tem "validação de contrato" no nome, mas não roda o Prism.

| # | Fatia | Modelo | Estado |
|---|---|---|---|
| G1 | e2e de revisão e criação de Pedido: `TC-PED-02..08` (inclui concorrência de `TC-PED-05/06` e idempotência de `TC-PED-07/08`) e ID nos `TC-CAR` | Opus | feito `24d0a8e` + `903cd57`; 9/9 |
| G2 | Suíte `test:contrato`: API real atrás do `prism proxy --errors`, cobrindo as 14 operações do Marco 2 e as do Marco 1 que o fluxo usa | Opus | feito `6d6ff74` + `fbe91bc`; 7/7 sem violação |

- G1 e G2 rodam em paralelo; só mexem em `apps/api/test/` (G2 também no script de `apps/api/package.json`).
- Depois: levar `test:contrato` e `test:rate-limit` para o `verificar-backend.ps1`. Propor ao Gustavo que o passo de e2e do CI rode também o `test:contrato`; mexer no CI é decisão dos dois.
- Fora do back: os fluxos Playwright `TC-PED-10/11` e `TC-PAG-03` e o SSE na tela em ≤ 2 s dependem do front (`M2-FE-01..05`).
- G2 (01/12): a suíte entra também no `test:e2e`, então o passo de CI "validação de contrato" passa a validar de verdade. Fora dela: 400 sem `Idempotency-Key` e campo extra (o Prism recusa antes de encaminhar), SSE 429, `IDEMPOTENCIA_EM_ANDAMENTO` e as ~20 operações do Marco 1 fora do fluxo. Não marcar o item "37 operações" do §7.6 só com ela.
- 01/12: verificação completa da branch: 203 unitários, 69 e2e (16 suítes), build e `test:rate-limit` verdes.
- Achados da G1 para o dono decidir (não alterados):
  - `409 VALORES_ALTERADOS` sai com `novosValores.alteracoes` sempre vazio. O contrato e o `M2-FE-03` esperam a diferença por item, mas a requisição só traz o `revisaoHash`. Preencher exige guardar a revisão no servidor ou receber os valores vistos (mudança de desenho/contrato).
  - O `revisaoHash` inclui o Estoque de cada Produto: qualquer venda concorrente do mesmo Produto invalida a revisão dos outros (409 mesmo com Estoque sobrando). É a letra da RN-PED-06 ("Estoque mudou"); decidir se deve valer só quando o Estoque fica insuficiente.
  - A criação do Pedido não grava outbox: não há evento `PEDIDO_CRIADO` definido no contrato.
