# Fluxos do sistema

Visão do sistema como um todo: componentes, máquinas de estado e diagramas de sequência entre Navegador, Next, API, PostgreSQL e gateway simulado. Os fluxogramas de tela de cada caso de uso estão em [`../casos-de-uso/`](../casos-de-uso/README.md). Os termos seguem o [`GLOSSARY.md`](../../GLOSSARY.md), e cada diagrama cita as regras ([`regras-de-negocio.md`](../regras-de-negocio.md)), as ADRs ([`adr/`](../adr/)) e as decisões ([`decisoes.md`](../decisoes.md)) que aplica. Os caminhos de endpoint nos diagramas são ilustrativos: os definitivos ficam no `openapi.yaml` (ADR-0001).

Os pontos que os documentos ainda não decidem aparecem no texto como **Decisão pendente (P-nn)**, com a proposta mais simples, e estão reunidos em [`../pendencias.md`](../pendencias.md).

## [01-arquitetura.md](01-arquitetura.md)

| Diagrama | O que mostra |
|---|---|
| [Componentes e protocolos](01-arquitetura.md#componentes-e-protocolos) | Quem chama quem entre Navegador, Next, módulos da API, job, relay, gateway, PostgreSQL, disco, ViaCEP e Mailpit, e por qual protocolo. |
| [Requisição autenticada comum](01-arquitetura.md#requisição-autenticada-comum) | O caminho de uma chamada com cookie, `Authorization: Bearer` e `correlationId`, até a resposta ou o Problem Details. |

## [02-estados.md](02-estados.md)

| Diagrama | O que mostra |
|---|---|
| [Status do Pedido](02-estados.md#status-do-pedido) | Todas as transições de RN-PED-08, com quem dispara cada uma, e os estados finais Entregue e Cancelado. |
| [Pagamento](02-estados.md#pagamento) | Pendente, Aprovado, Recusado, Expirado ou Cancelado e Estornado, com transições que só avançam. |
| [Estorno](02-estados.md#estorno) | Solicitado, Concluído e Falhou, com a nova tentativa pela mesma chave. |
| [Ocorrência](02-estados.md#ocorrência) | Aberta até ser Resolvida, liberando a separação ou cancelando o Pedido. |
| [Conta de Usuário](02-estados.md#conta-de-usuário) | E-mail não verificado, senha temporária, ativa, desativada e anonimizada, para Cliente e contas internas. |
| [Cupom](02-estados.md#cupom) | Ativo, esgotado, vencido e desativado, e como cada um volta a ativo. |
| [Produto](02-estados.md#produto) | Desativado e ativo, com a exigência de imagem para ativar. |

## [03-sequencias-compra.md](03-sequencias-compra.md)

| Diagrama | O que mostra |
|---|---|
| [Criar Pedido com Idempotency-Key](03-sequencias-compra.md#criar-pedido-com-idempotency-key) | As quatro situações da chave, a Reserva de Estoque atômica em ordem de `produto_id` e o `409` por valores mudados. |
| [Pagamento PIX completo](03-sequencias-compra.md#pagamento-pix-completo) | Do QR Code ao webhook assinado, deduplicação, outbox, relay e SSE até a tela do Cliente. |
| [Pagamento com cartão](03-sequencias-compra.md#pagamento-com-cartão) | Resposta síncrona com aprovação, recusa com nova tentativa e timeout repetido pela mesma chave. |
| [Boleto](03-sequencias-compra.md#boleto) | Geração com vencimento em 3 dias e compensação assíncrona, ou expiração. |
| [Disputa pela última unidade](03-sequencias-compra.md#disputa-pela-última-unidade) | Dois Clientes confirmando ao mesmo tempo: um cria o Pedido e o outro recebe `409`. |
| [Cancelamento com Estorno](03-sequencias-compra.md#cancelamento-com-estorno-e-pagamento-depois-do-cancelamento) | O cancelamento de um Pedido pago com Estorno, e o Pagamento aprovado depois do cancelamento. |

## [04-sequencias-sistema.md](04-sequencias-sistema.md)

| Diagrama | O que mostra |
|---|---|
| [Job de expiração](04-sequencias-sistema.md#job-de-expiração-com-duas-instâncias-da-api) | Duas instâncias da API cancelando Pedidos vencidos sem repetir nenhum, com `SKIP LOCKED`. |
| [Relay do outbox e SSE](04-sequencias-sistema.md#relay-do-outbox-notificações-e-sse) | Do evento no outbox às Notificações e ao SSE, com reconexão por `Last-Event-ID`. |
| [Entrar e renovar o token](04-sequencias-sistema.md#entrar-renovar-o-token-e-detectar-reuso) | Login, renovação rotativa do token e revogação da sessão quando um token de renovação é reusado. |
| [Sair e revogar sessões](04-sequencias-sistema.md#sair-trocar-a-senha-e-revogar-sessões) | Logout, troca de senha e o encerramento de sessões por mudança de papel ou desativação. |
| [Cadastro e recuperação de senha](04-sequencias-sistema.md#cadastro-com-verificação-de-e-mail-e-recuperação-de-senha) | Cadastro com e-mail de verificação, novo envio do link e recuperação de senha. |
| [União de Carrinhos](04-sequencias-sistema.md#união-de-carrinhos-no-login) | Como o Carrinho do Visitante se une ao do Cliente no login, com os avisos do que mudou. |
| [Upload de imagem de Produto](04-sequencias-sistema.md#upload-de-imagem-de-produto) | Validação, conversão com `sharp`, gravação em disco e leitura pelo Next em `/imagens`. |
| [Ocorrência](04-sequencias-sistema.md#ocorrência-abertura-e-resolução) | Abertura pelo Operador Logístico, Notificação aos Administradores e resolução. |
| [Exclusão de conta](04-sequencias-sistema.md#exclusão-de-conta-pela-lgpd) | A anonimização pela LGPD, com os Pedidos guardados por 5 anos. |
