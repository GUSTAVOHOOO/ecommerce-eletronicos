TAREFA P5 (M2-BE-05) — CLI `pnpm --filter api dev:simular-webhook` enviando de verdade

Objetivo: o CLI de desenvolvimento deixa de ser o stub do Marco 0 e passa a ENVIAR o evento assinado para a rota contratual POST /v1/webhooks/pagamentos da API local, para aprovar/recusar/expirar PIX e boleto durante o desenvolvimento e nos testes manuais (guia-desenvolvimento secao 5.2 e 5.3).

Vinculos: UC-SIS-01; ADR-0003, ADR-0008; RNF-MAN-01 (nenhuma rota fora do contrato: o CLI chama a rota do contrato, nunca uma rota /dev); RNF-SEG-16.

Ja existe (reaproveite):
- apps/api/src/cli/simular-webhook.ts (executarCliSimularWebhook: validacoes de NODE_ENV, segredo, tipo, valor; assinatura com assinarWebhook) e o spec simular-webhook.spec.ts.
- O webhook ja implementado em src/modules/pagamentos/webhook-pagamentos.* (leia so para saber as respostas: 200, 400, 401).
- Contrato: WebhookPagamentoEntrada (additionalProperties: false). Hoje o CLI manda a chave `motivo`, que o contrato nao aceita (a API responde 400). A chave correta e `motivoRecusa`. A FLAG da linha de comando continua `--motivo` (e o que o guia documenta).

Comportamento exigido:
1. Corrigir o payload: `--motivo "..."` vira `motivoRecusa` no corpo.
2. Separar a montagem (funcao pura, testavel, como hoje) do envio. O envio faz POST para `${base}/v1/webhooks/pagamentos` com Content-Type application/json, X-Webhook-Timestamp, X-Webhook-Signature e um X-Correlation-Id novo, enviando EXATAMENTE os bytes que foram assinados.
3. Base da URL: flag `--url` se informada; senao `http://localhost:${PORT}` com PORT do .env (padrao 3001, como src/config/env.ts). Timeout curto (ex.: 5 s) com AbortSignal.
4. Saida: imprime o JSON de log atual mais o status HTTP e o corpo da resposta; codigo de saida 0 so para 2xx; 1 para erro de validacao local, resposta nao-2xx ou falha de rede (com mensagem clara "API nao respondeu em <url>"). Nunca imprime o segredo.
5. Flag `--somente-assinar` mantem o comportamento antigo (so gera cabecalhos e payload, sem enviar), util para testes e depuracao.
6. Atualizar a mensagem de "Stub do Gateway Simulado (Marco 0)..." para refletir o novo comportamento.

Testes (unitarios, sem subir a API): injete a funcao de envio (ex.: parametro `enviar` com fetch falso) e cubra: chave motivoRecusa; corpo enviado identico ao assinado (validarWebhook sobre os bytes enviados passa); base pela flag e pelo PORT; 2xx -> 0; 400/401 -> 1 com status e corpo na saida; erro de rede/timeout -> 1; --somente-assinar nao chama o envio.

Arquivos: apps/api/src/cli/simular-webhook.ts e apps/api/src/cli/simular-webhook.spec.ts (e package.json de apps/api NAO precisa mudar: o script dev:simular-webhook ja existe). Nao toque em src/modules/**.

Criterio de pronto: typecheck, lint e test verdes.

Teto de LOC: 120 linhas de producao. Modelo: simples.
