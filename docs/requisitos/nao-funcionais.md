# Requisitos Não Funcionais

Atributos de qualidade que o sistema precisa ter, organizados pelas características da **ISO/IEC 25010:2023**, como recomenda a seção "Como documentar casos de uso, RF, RNF e RN" de [`pesquisa/04-operacao-requisitos.md`](../pesquisa/04-operacao-requisitos.md). Os termos seguem o [`GLOSSARY.md`](../../GLOSSARY.md), e as regras citadas estão em [`regras-de-negocio.md`](../regras-de-negocio.md).

**Convenções**

- O ID tem o formato `RNF-<SIGLA>-nn` e é permanente. Um requisito removido é marcado como *revogado*, e o número não volta a ser usado.
- Todo requisito tem uma métrica objetiva. Se não dá para medir, não é requisito.
- A coluna **Origem** aponta para a decisão (`D-nn`, em [`decisoes.md`](../decisoes.md)), a ADR (`ADR-nnnn`, em [`adr/`](../adr/)), a regra (`RN-xxx-nn`), o caso de uso (`UC-xxx-nn`) ou a pesquisa de onde o requisito veio. Nos requisitos de segurança, ela também traz o controle do OWASP ASVS 5.0.0 ou da norma correspondente.
- Os valores marcados como **(configurável)** nas regras de negócio são testados com o valor inicial.

**Métodos de verificação** (ISO/IEC/IEEE 29148:2018)

| Método | O que significa aqui |
|---|---|
| **Teste** | Um teste automatizado (Vitest, Jest, ponta a ponta da API, Playwright ou carga) que passa ou falha sem interpretação. Roda no CI quando não depende de carga. |
| **Demonstração** | Alguém executa o sistema e mostra o comportamento, sem instrumento de medida. |
| **Inspeção** | Leitura do código, da configuração, do esquema do banco ou dos cabeçalhos HTTP, contra uma lista de itens. |
| **Análise** | Raciocínio sobre o desenho ou sobre dados coletados, como um relatório de carga ou a dependência entre módulos. |

**Ambiente de medição de desempenho.** Os números de [RNF-DES](#rnf-des-eficiência-de-desempenho) são medidos no ambiente do Docker Compose (D-29), com a carga de exemplo de 10 mil Produtos (D-36), numa única máquina de desenvolvimento.

**Característica fora deste documento.** A ISO/IEC 25010:2023 tem uma nona característica, *Segurança Operacional* (*Safety*), que trata de dano físico a pessoas ou ao ambiente. Uma loja virtual não opera equipamentos nem toma decisões que causem esse tipo de dano, então ela não tem requisitos aqui.

| Sigla | Característica ISO/IEC 25010:2023 |
|---|---|
| [ADQ](#rnf-adq-adequação-funcional) | Adequação funcional |
| [DES](#rnf-des-eficiência-de-desempenho) | Eficiência de desempenho |
| [COM](#rnf-com-compatibilidade) | Compatibilidade |
| [INT](#rnf-int-capacidade-de-interação) | Capacidade de interação (usabilidade e acessibilidade) |
| [CON](#rnf-con-confiabilidade) | Confiabilidade |
| [SEG](#rnf-seg-segurança) | Segurança |
| [MAN](#rnf-man-manutenibilidade) | Manutenibilidade |
| [FLX](#rnf-flx-flexibilidade) | Flexibilidade (portabilidade e instalação) |

---

## RNF-ADQ: Adequação funcional

Correção dos cálculos e das regras que o Cliente vê.

| ID | Requisito | Métrica / critério de aceite | Método de verificação | Origem |
|---|---|---|---|---|
| RNF-ADQ-01 | Todo valor em dinheiro é guardado e calculado em centavos inteiros (`BIGINT`), sem ponto flutuante e sem o tipo `money` do PostgreSQL. | Zero colunas de dinheiro com tipo `real`, `double precision`, `numeric` com casas decimais ou `money` no esquema. Zero uso de `number` com fração para dinheiro no código: os campos de dinheiro do contrato têm sufixo `Centavos` e tipo `integer`. | Inspeção (esquema das migrações e `openapi.yaml`) | RN-PRC-12, pesquisa 02 |
| RNF-ADQ-02 | Percentuais são arredondados para o centavo pelo método *half-even*, e a divisão em parcelas ou itens não perde nem cria centavos. | Casos de teste obrigatórios: 10% de R$ 0,25 = R$ 0,02; 10% de R$ 0,35 = R$ 0,04; R$ 100,00 em 3x = R$ 33,34 + R$ 33,33 + R$ 33,33. Para 1.000 casos aleatórios de divisão, a soma das partes é igual ao total em 100% dos casos. | Teste (unitário, Jest) | RN-PRC-12, RN-PAG-02 |
| RNF-ADQ-03 | O total do Pedido segue a ordem de RN-PRC-10, com o Cupom sobre os itens elegíveis e o Frete grátis acima do valor mínimo. | Uma tabela de pelo menos 12 casos de referência (com e sem Promoção, Cupom fixo e percentual, Cupom com teto, Cupom que não acumula, Frete grátis no limite de R$ 299,00 e R$ 299,01) produz exatamente os totais esperados, centavo a centavo. | Teste (unitário e ponta a ponta da API) | RN-PRC-03 a RN-PRC-11, RN-FRT-04, D-06, D-11 |
| RNF-ADQ-04 | Só as transições de Status da tabela de RN-PED-08 são aceitas. | Para os 36 pares (Status de origem, Status de destino) e cada papel, o teste confirma que só as 7 transições previstas, com o papel previsto, são aceitas. Todas as outras são recusadas e o Pedido não muda. | Teste (ponta a ponta da API) | RN-PED-08, D-09 |
| RNF-ADQ-05 | Toda a interface está em pt-BR, e todo preço aparece em BRL no formato brasileiro. | O documento HTML declara `lang="pt-BR"`. Os preços aparecem como `R$ 1.234,56`. Zero textos de interface em outro idioma nas telas dos fluxos críticos. | Teste (Playwright) e Inspeção | D-37 |
| RNF-ADQ-06 | Datas são guardadas em UTC e mostradas no fuso `America/Sao_Paulo`. | As colunas de data e hora são `timestamptz`. A API devolve datas em ISO 8601 com `Z`. Um Pedido criado em `2026-11-27T02:30:00Z` aparece na tela como `26/11/2026 23:30`. | Teste (Vitest e ponta a ponta) e Inspeção | D-37 |
| RNF-ADQ-07 | A busca não diferencia acentos nem maiúsculas e tolera pequenos erros de digitação. | Com a carga de exemplo, as buscas `eletronico`, `ELETRÔNICO` e `eletrônico` devolvem os mesmos Produtos. A busca `notbook` devolve os Produtos que contêm `notebook` entre os 10 primeiros resultados. | Teste (ponta a ponta da API) | D-20, RN-CAT-10, ADR-0011 |

---

## RNF-DES: Eficiência de desempenho

Tempo de resposta e uso de recursos, medidos no ambiente descrito nas convenções.

| ID | Requisito | Métrica / critério de aceite | Método de verificação | Origem |
|---|---|---|---|---|
| RNF-DES-01 | A home, a listagem de Categoria e a página de Produto carregam o maior elemento visível depressa. | LCP ≤ 2,5 s no percentil 75, medido com o Lighthouse em perfil móvel, em 5 execuções por página. | Teste (Lighthouse) | D-36 |
| RNF-DES-02 | As leituras de catálogo da API respondem dentro do limite com 10 mil Produtos. | p95 ≤ 300 ms em busca, listagem por Categoria e detalhe de Produto, medido na API (sem o BFF) por um teste de carga no k6 com 20 usuários virtuais durante 2 minutos (D-69). | Teste (carga, k6) e Análise do relatório | D-36, D-69 |
| RNF-DES-03 | A criação de Pedido responde dentro do limite com 10 mil Produtos. | p95 ≤ 800 ms em `POST /v1/pedidos` com 3 itens distintos e Cupom, no mesmo teste de carga no k6 de RNF-DES-02 (20 usuários virtuais durante 2 minutos, D-69). Zero respostas `5xx`. | Teste (carga, k6) e Análise do relatório | D-36, D-69, ADR-0005 |
| RNF-DES-04 | Mudanças de Status do Pedido e Notificações chegam à tela em tempo real. | O evento aparece na tela em ≤ 2 s depois do `COMMIT` da transação que o gravou no outbox, em 95% de 100 eventos medidos. | Teste (Playwright, com marcação de tempo no outbox e na tela) | ADR-0006, ADR-0008, pesquisa 04 |
| RNF-DES-05 | Um Pedido com o Prazo de Pagamento vencido é cancelado logo depois. | Atraso entre o fim do Prazo de Pagamento e o cancelamento ≤ 1 min, com até 50 Pedidos vencidos no mesmo minuto. | Teste (ponta a ponta da API, com relógio controlado) | ADR-0009, RN-PAG-03 |
| RNF-DES-06 | Nenhuma listagem da API devolve mais itens do que o limite de página. | `size` aceita de 1 a 50. Uma requisição com `size=51` é recusado com `400`. Toda resposta paginada traz o total de itens. | Teste (ponta a ponta da API) | D-30, RNF-SEG-03 |
| RNF-DES-07 | As imagens de Produto são entregues em formato leve. | 100% das imagens servidas em `/imagens/...` são WebP, gerado pelo `sharp` no envio. | Teste (ponta a ponta) e Inspeção | D-22, RNF-SEG-20 |

---

## RNF-COM: Compatibilidade

Navegadores suportados e formatos de troca entre o BFF, a API e o mock.

| ID | Requisito | Métrica / critério de aceite | Método de verificação | Origem |
|---|---|---|---|---|
| RNF-COM-01 | A loja funciona nas 2 últimas versões estáveis de Chrome, Firefox, Safari e Edge. | Os fluxos críticos de D-38 passam no Playwright em Chromium, Firefox e WebKit. Na entrega, os mesmos fluxos são executados à mão no Safari e no Edge reais, sem erro. | Teste (Playwright) e Demonstração | D-37, D-38 |
| RNF-COM-02 | Toda resposta de erro da API e do BFF segue o Problem Details da RFC 9457. | 100% das respostas `4xx` e `5xx` têm `Content-Type: application/problem+json` e os campos `type`, `title`, `status` e `detail`, mais o `correlationId` (RNF-MAN-07). Erros de validação trazem a lista de campos com problema e o motivo de cada um. | Teste (validação de contrato) | ADR-0001, ADR-0007, RNF-SEG-24, pesquisa 01 |
| RNF-COM-03 | O contrato da API é um documento OpenAPI 3.1 válido. | O `openapi.yaml` passa num validador de OpenAPI 3.1 sem erros, no CI de cada PR. Todas as rotas têm o prefixo `/v1`. | Teste (CI) | ADR-0001, D-29, D-30 |
| RNF-COM-04 | O mock do Prism sobe a partir do contrato e responde a todas as rotas. | O Prism inicia com o `openapi.yaml` sem erros, e cada operação do contrato responde com um exemplo válido no esquema. O SSE é a exceção conhecida e usa o emissor falso da ADR-0006. | Teste (CI) | ADR-0001, ADR-0006 |

---

## RNF-INT: Capacidade de interação

Usabilidade e acessibilidade. Os requisitos de RNF-INT-03 em diante vêm das recomendações e dos anti-padrões de [`pesquisa/01-ux-telas.md`](../pesquisa/01-ux-telas.md) que dá para medir.

| ID | Requisito | Métrica / critério de aceite | Método de verificação | Origem |
|---|---|---|---|---|
| RNF-INT-01 | Todas as telas atendem à WCAG 2.2 nível AA. | Zero violações do axe com as regras `wcag2a`, `wcag2aa`, `wcag21a`, `wcag21aa` e `wcag22aa` em cada tela visitada pelos testes de ponta a ponta. Os fluxos críticos de D-38 podem ser concluídos só com o teclado, com o foco sempre visível. | Teste (Playwright + axe) e Demonstração (teclado) | D-35 |
| RNF-INT-02 | O layout é mobile-first e funciona a partir de 360 px de largura. | Em viewport de 360 × 640 px, zero rolagem horizontal e zero conteúdo cortado em todas as telas dos fluxos críticos. As mesmas telas passam em 1280 px. | Teste (Playwright, duas larguras) | D-37, pesquisa 01 rec. 7 |
| RNF-INT-03 | Alvos de toque têm tamanho e espaçamento confortáveis. | Botões, campos e controles interativos medem pelo menos 48 × 48 px CSS, com pelo menos 8 px entre alvos vizinhos. Links dentro de um parágrafo são a exceção. | Teste (Playwright, medição de `boundingBox`) | Pesquisa 01 rec. 7 |
| RNF-INT-04 | As mensagens de erro dizem o que aconteceu e como corrigir. | Cada mensagem de validação cita o campo e a ação esperada (ex.: "Informe um CEP com 8 dígitos"). Zero mensagens genéricas como "Campo inválido" ou "Erro" sozinhas. Os erros de RN-PED-06 mostram o que mudou e o valor novo. | Inspeção (lista de mensagens) e Teste | Pesquisa 01 (anti-padrão 3), UC-COM-01 8b, RN-PED-06 |
| RNF-INT-05 | Os campos são validados ao sair do campo, e um erro nunca apaga o que a pessoa digitou. | A validação de cada campo aparece quando o foco sai dele, e não durante a digitação. Depois de um erro do servidor, 100% dos campos do formulário mantêm os valores digitados. | Teste (Playwright) | Pesquisa 01 (anti-padrões 2 e 3) |
| RNF-INT-06 | Os campos de formulário ajudam o teclado do celular e o preenchimento automático. | Todo campo tem `<label>` associado. CEP, CPF, telefone e cartão usam `inputmode="numeric"`. Endereço e cartão usam os `autocomplete` padronizados (`postal-code`, `street-address`, `cc-number`, `cc-exp`). | Inspeção e Teste (axe para os rótulos) | Pesquisa 01 (seção 6 e anti-padrão 10) |
| RNF-INT-07 | Atualizações que chegam sem ação da pessoa são anunciadas pelo leitor de tela. | Mudança de Status por SSE, contador do PIX, total do Carrinho e nova Notificação ficam numa região `aria-live`. O teste confirma o texto anunciado na região. | Teste (Playwright) | D-35, ADR-0006, pesquisa 01 rec. 7 |
| RNF-INT-08 | O botão de confirmar o Pedido não fica desabilitado antes do preenchimento. | Com dados faltando, o clique em confirmar mostra o que falta e leva o foco ao primeiro campo com problema. O botão só fica desabilitado depois de um clique válido, até a resposta chegar. | Teste (Playwright) | Pesquisa 01 (anti-padrão 4), ADR-0007 |
| RNF-INT-09 | O Frete e o total aparecem antes da revisão do Pedido. | O Frete por CEP pode ser calculado na página de Produto e no Carrinho, antes do login. Na tela de revisão, nenhum valor aparece pela primeira vez. | Teste (Playwright) | UC-CAT-02, UC-CAR-01, RN-PED-05, pesquisa 01 (anti-padrão 1) |
| RNF-INT-10 | O login exigido no meio da finalização mantém o Cliente na jornada de compra. | Depois do login a partir do Carrinho, com os Carrinhos unidos (RN-CAR-04), o Cliente volta ao Carrinho se a união mudou alguma coisa (RN-CAR-05) para ver os avisos; se nada mudou, segue direto para o Endereço de Entrega, sem passar pela home (D-42). | Teste (Playwright) | Pesquisa 01 rec. 1 e anti-padrão 12, RN-CAR-04, RN-CAR-05, D-42 |
| RNF-INT-11 | O contador do PIX usa o horário da API, e não o relógio do navegador. | Com o relógio do navegador adiantado 10 min, o contador mostra o tempo que resta pelo `expiresAt` da API, com erro ≤ 1 s. | Teste (Playwright, relógio simulado) | UC-COM-02, pesquisa 01 rec. 3 |
| RNF-INT-12 | O formulário de cartão evita erros de digitação antes de enviar. | Um número que não passa no algoritmo de Luhn é recusado no navegador, sem chamada à API. O número aparece em grupos de 4 dígitos. A tabela de parcelas mostra o valor de cada parcela e o total (RN-PAG-10). | Teste (Vitest e Playwright) | UC-COM-03, RN-PAG-10, pesquisa 01 rec. 4 |
| RNF-INT-13 | O Carrinho muda a quantidade e remove um Produto com uma ação só. | Mudar a quantidade atualiza o total sem botão "Atualizar". Cada linha tem um botão "Remover". | Teste (Playwright) | Pesquisa 01 (anti-padrão 7) |
| RNF-INT-14 | As listagens usam paginação, e não rolagem infinita. | A listagem e a busca têm paginação ou botão "Carregar mais". Voltar da página de Produto devolve a pessoa à mesma página da listagem. O rodapé é alcançável. | Teste (Playwright) | Pesquisa 01 (anti-padrão 8 e rec. 7), D-30 |
| RNF-INT-15 | A loja não usa padrões enganosos. | Zero caixas de seleção pré-marcadas, inclusive a do consentimento de marketing (RN-LEG-06). Cancelar um Pedido permitido (RN-CAN-01) exige no máximo 2 cliques a partir da tela do Pedido. Avaliações não são escondidas por nota. | Inspeção e Teste | Pesquisa 01 (anti-padrão 11), RN-LEG-06, RN-CAN-01, RN-AVA-04 |

---

## RNF-CON: Confiabilidade

Integridade de Estoque, Pedidos e Pagamentos sob concorrência, repetição e falha.

| ID | Requisito | Métrica / critério de aceite | Método de verificação | Origem |
|---|---|---|---|---|
| RNF-CON-01 | Nenhum Pedido reserva mais unidades do que o Estoque tem, mesmo com requisições simultâneas. | Com Estoque 1 e 10 criações de Pedido simultâneas para o mesmo Produto: exatamente 1 Pedido criado, 9 recusas `409`, Estoque final 0. Em 100 repetições do teste, o Estoque nunca fica negativo. O teste de Playwright "disputa pela última unidade" passa. | Teste (ponta a ponta da API contra PostgreSQL real, e Playwright) | ADR-0005, RN-EST-01, RN-EST-03, D-38 |
| RNF-CON-02 | Pedidos com vários Produtos não travam uns aos outros. | 50 pares de Pedidos simultâneos com os mesmos 2 Produtos em ordem inversa no Carrinho terminam sem erro de *deadlock* e sem resposta `5xx`. | Teste (ponta a ponta da API) | ADR-0005 |
| RNF-CON-03 | O Estoque é sempre igual à soma das Movimentações de Estoque. | Depois de toda a suíte de testes de ponta a ponta, uma consulta confirma, para 100% dos Produtos, que a coluna de Estoque é igual à soma de `movimentacoes_estoque`. O banco recusa `UPDATE` e `DELETE` em `movimentacoes_estoque`. | Teste e Inspeção (migração) | ADR-0005, RN-EST-01, RN-EST-02 |
| RNF-CON-04 | Não existe Pedido pela metade. | Com uma falha forçada em cada passo da criação do Pedido (reserva, Cupom, gravação dos itens, Histórico, outbox), nada fica gravado: zero Pedido, zero Movimentação de Estoque, zero uso de Cupom. O mesmo vale para cancelamento e expiração. | Teste (ponta a ponta da API, com injeção de falha) | UC-COM-01 (garantia mínima), ADR-0005, ADR-0008, ADR-0009 |
| RNF-CON-05 | Repetir um `POST` que move Estoque ou dinheiro não duplica o efeito. | Em criar Pedido e criar Pagamento: sem `Idempotency-Key` → `400`; mesma chave e mesmo corpo → mesmo status e mesmo corpo da primeira resposta, sem novo registro; mesma chave e outro corpo → `422`; segunda chamada enquanto a primeira roda → `409`. A chave é apagada depois de 24 h. O Estorno não tem endpoint próprio e usa o próprio id como chave de idempotência na chamada ao gateway (ADR-0007). | Teste (ponta a ponta da API) | ADR-0007, RN-PED-07, RN-CAN-03, D-16 |
| RNF-CON-06 | Todo evento de mudança de Status é entregue pelo menos uma vez, e o navegador não o mostra duas vezes. | Se a API cai depois do `COMMIT` e antes da publicação, o evento é publicado depois que ela volta, em 100% dos casos testados. Ao reconectar com `Last-Event-ID`, o navegador recebe os eventos perdidos e ignora os repetidos: cada evento aparece uma vez na tela. | Teste (ponta a ponta, derrubando a API) | ADR-0008, ADR-0006 |
| RNF-CON-07 | Um aviso de confirmação de Pagamento recebido várias vezes tem efeito uma vez só. | O mesmo webhook entregue 5 vezes, inclusive em paralelo, gera 1 mudança de Status, 1 entrada no Histórico do Pedido e 1 evento no outbox. Um evento atrasado nunca leva um Pagamento aprovado ou estornado de volta a pendente. | Teste (ponta a ponta da API) | ADR-0008, RN-PAG-06, RN-PAG-07 |
| RNF-CON-08 | A expiração cancela cada Pedido vencido uma vez só, mesmo com várias instâncias da API. | Com 2 instâncias rodando o job ao mesmo tempo sobre 100 Pedidos vencidos: 100 cancelamentos, 1 Movimentação de devolução por item de cada Pedido e nenhum cancelamento duplicado. | Teste (ponta a ponta, 2 processos) | ADR-0009, RN-EST-04 |
| RNF-CON-09 | Um Pagamento aprovado depois do cancelamento vira Estorno, e o Estorno nunca passa do valor pago. | Um Pagamento aprovado para um Pedido Cancelado deixa o Pedido Cancelado e gera 1 Estorno do valor total. Em qualquer sequência de requisições de Estorno repetidas, a soma estornada ≤ valor pago. | Teste (ponta a ponta da API) | RN-PAG-08, RN-CAN-03, D-15, ADR-0009 |
| RNF-CON-10 | A falta do ViaCEP não impede o cadastro de Endereço de Entrega. | Se o ViaCEP não responde em 3 s ou responde com erro, o formulário libera a digitação manual de todos os campos, e o Endereço pode ser salvo. O Frete continua sendo calculado (RN-FRT-05). | Teste (ponta a ponta, com ViaCEP simulado fora do ar) | D-24, RN-FRT-05, `openapi.yaml` (`GET /v1/cep/{cep}`) |

O tempo limite de 3 s para o ViaCEP está fixado em `openapi.yaml` (`GET /v1/cep/{cep}`, `503 SERVICO_CEP_INDISPONIVEL`).

---

## RNF-SEG: Segurança

A base é o **OWASP ASVS 5.0.0 nível 1**, com os controles do nível 2 que se aplicam a dinheiro e dados pessoais. Os números de RNF-SEG-01 a 24 são os da seção "Checklist de requisitos não funcionais de segurança" de [`pesquisa/03-seguranca.md`](../pesquisa/03-seguranca.md), com o mesmo sentido, e cada um foi ajustado às decisões do projeto. Onde a pesquisa e o projeto divergem, vale o projeto, e a coluna **Origem** registra o ajuste.

| ID | Requisito | Métrica / critério de aceite | Método de verificação | Origem |
|---|---|---|---|---|
| RNF-SEG-01 | As rotas de Pedido, Endereço de Entrega, Carrinho, Lista de Desejos e Avaliação conferem se o recurso é do Cliente autenticado. | Com os Clientes A e B, 100% das chamadas `GET`, `PATCH` e `DELETE` de A sobre recursos de B respondem `403` ou `404`, e o recurso de B não muda. | Teste (ponta a ponta da API) | RN-CON-08; ASVS V8 (L1/L2); OWASP API1:2023 |
| RNF-SEG-02 | A API nega por padrão: toda rota exige autenticação e papel, salvo as públicas declaradas, e as funções de Administrador e Operador Logístico ficam isoladas. | Uma matriz automatizada chama 100% das rotas internas sem token e com token de Cliente: todas respondem `401` ou `403`. Uma rota nova sem papel declarado falha no teste. | Teste (ponta a ponta da API) | RN-CON-01; ASVS V8 (L1/L2); OWASP API5:2023 |
| RNF-SEG-03 | A validação de entrada recusa campos que não estão no esquema. | Enviar `precoCentavos`, `status`, `papel` ou `clienteId` num corpo que não os prevê responde `400`, e o banco não muda. Os esquemas do contrato usam `additionalProperties: false`. | Teste e Inspeção (`openapi.yaml`) | ASVS V2/V4 (L1); OWASP API3:2023; pesquisa 03 rec. 1 |
| RNF-SEG-04 | Preços, Promoções, Cupons e Frete são recalculados no servidor, e as quantidades são inteiros positivos limitados. | Quantidade `-1`, `0` ou `1.5` responde `400`. Quantidade acima do limite de RN-PED-03 (5) é recusada. Um preço enviado pelo navegador é ignorado: o Pedido grava o preço do banco. O banco tem `CHECK (quantidade > 0)` nos itens. | Teste (ponta a ponta da API) | RN-PRC-13, RN-PED-03, D-10; ASVS V2 (L1/L2); OWASP API3/API6:2023 |
| RNF-SEG-05 | A Reserva de Estoque e o uso do Cupom acontecem numa transação atômica. | Estoque por `UPDATE ... WHERE estoque >= qtd` em ordem de `produto_id`. Um uso por Cliente garantido por índice único parcial que ignora usos devolvidos. Com 10 Pedidos simultâneos disputando a última unidade, ou o último uso de um Cupom: exatamente 1 criado, 9 recusados e Estoque ≥ 0. | Teste (ponta a ponta) e Inspeção (migração) | ADR-0005, ADR-0011, RN-PRC-07, RN-PRC-14; ASVS V2 (L2); OWASP API6:2023. **Ajuste:** a pesquisa propõe `UNIQUE(cupom_id, cliente_id)`, que impediria reusar um Cupom devolvido pelo cancelamento. |
| RNF-SEG-06 | Um Cliente não consegue prender Estoque com Pedidos que não paga. | O 4º Pedido em Aguardando Pagamento do mesmo Cliente é recusado, e nada é reservado (RN-PED-04). Um Pedido sem Pagamento aprovado ao fim do Prazo de Pagamento (30 min no PIX e no cartão, 3 dias no boleto) fica Cancelado e devolve o Estoque em ≤ 1 min (RNF-DES-05). | Teste (ponta a ponta, com relógio controlado) | RN-PED-04, RN-PAG-03, D-10, ADR-0009; ASVS V2 (L2); OWASP API6:2023. **Ajuste:** o teto é 3 (D-10), e não 2 como na recomendação 3 da pesquisa. |
| RNF-SEG-07 | Senhas são guardadas só como hash Argon2id, com *salt* único. | 100% dos hashes na tabela de Usuários começam com `$argon2id$v=19$m=19456,t=2,p=1$`. Dois Usuários com a mesma senha têm hashes diferentes. | Teste e Inspeção (banco) | ADR-0010; ASVS V6 (L1/L2); NIST SP 800-63B-4 |
| RNF-SEG-08 | A senha tem de 8 a 64 caracteres para o Cliente e de 12 a 64 para Administrador e Operador Logístico, normalizada em Unicode NFC, checada contra uma lista de senhas vazadas, sem regra de composição e sem expiração periódica. | Cliente: 7 caracteres recusados, 8 aceitos. Conta interna: 11 recusados, 12 aceitos. 65 caracteres recusados. Uma frase de 64 caracteres com acentos é aceita, e a mesma frase em NFD entra como a mesma senha. Uma senha da lista de vazadas é recusada. Colar no campo de senha funciona. | Teste (ponta a ponta e Playwright) | RN-CON-03, D-01, ADR-0010; ASVS V6 (L1/L2). **Ajuste:** a pesquisa pede 15 caracteres sem segundo fator (NIST). O projeto adota 8 e 12 de propósito (ADR-0010). |
| RNF-SEG-09 | O JWT de acesso dura 15 minutos, usa algoritmo de uma lista fechada, carrega `sessao_id` validado a cada requisição e tem as declarações validadas. | `exp` − `iat` = 900 s. Token com `alg: none`, com algoritmo trocado, com `iss` ou `aud` errados, com `typ` diferente de `at+jwt`, vencido ou cujo `sessao_id` foi revogado responde `401` na hora (D-49). A chave de assinatura tem pelo menos 256 bits. | Teste (unitário e ponta a ponta) | ADR-0010, D-02, D-49; ASVS V9 (L1/L2); RFC 8725 |
| RNF-SEG-10 | O token de renovação é opaco, dura 7 dias, fica no banco só como hash SHA-256 e é trocado a cada uso, com janela de tolerância de 10 s na renovação concorrente e revogação por reuso fora dela. | Token de renovação com pelo menos 128 bits aleatórios. Um token com mais de 7 dias responde `401`. Reapresentar o mesmo token recém-trocado dentro de 10 s devolve o mesmo par novo sem revogar a sessão (D-48); fora dessa janela, responde `401` e invalida todos os tokens daquela sessão. Logout revoga a sessão atual; a troca de senha pelo próprio Usuário mantém a sessão atual e revoga as outras; recuperação de senha, mudança de papel, desativação e exclusão da conta revogam todas as sessões (D-41). | Teste (ponta a ponta da API) | ADR-0010, D-02, D-41, D-48, RN-CON-06, RN-CON-09; ASVS V7 (L1/L2) |
| RNF-SEG-11 | O BFF guarda os tokens em cookie `__Host-`, `HttpOnly`, `Secure`, `SameSite=Lax` e `Path=/`, troca o identificador da sessão no login, e nenhum token chega ao JavaScript do navegador. | O `Set-Cookie` tem exatamente esses atributos e nenhum `Domain`. O identificador muda depois do login. Zero tokens em `document.cookie`, `localStorage`, `sessionStorage`, HTML ou carga RSC. | Teste (Playwright) e Inspeção (DevTools) | ADR-0002, ADR-0010, D-03; ASVS V7 (L1/L2). **Ajuste:** a pesquisa pede `SameSite=Strict`. O projeto usa `Lax` para que quem chega por link externo não caia deslogado (ADR-0010). |
| RNF-SEG-12 | Toda mutação no BFF confere a origem da requisição. Server Actions comparam `Origin` com `Host`, e os Route Handlers que mudam dados conferem `Sec-Fetch-Site` e `Origin`. Toda Action revalida sessão, papel e posse. | `POST` com `Origin: https://evil.example` ou `Sec-Fetch-Site: cross-site` responde `403` em 100% das Server Actions e dos Route Handlers de mutação. Nenhuma mutação aceita `GET`. | Teste (ponta a ponta do BFF) | ADR-0010, D-03; ASVS V4/V7 (L1/L2) |
| RNF-SEG-13 | A recuperação de senha não revela contas, usa link de uso único com prazo e encerra as sessões depois da troca. | Resposta e tempo iguais para e-mail com e sem conta (diferença de mediana ≤ 50 ms em 50 tentativas de cada). Link com pelo menos 128 bits aleatórios, guardado como hash, que vale 30 min e uma vez só. No máximo 3 links por e-mail a cada 15 min. O link é montado a partir da URL configurada, e um `Host` forjado não o altera. A página do link envia `Referrer-Policy: no-referrer`. Depois da troca, as sessões anteriores respondem `401`. | Teste (ponta a ponta) | RN-CON-12, RN-CON-13, RN-CON-09, UC-CON-04; ASVS V6 (L1/L2) |
| RNF-SEG-14 | Há limite de requisições em duas camadas, no BFF por IP real e na API por Usuário ou IP encaminhado, e a API só confia no cabeçalho de IP vindo do BFF. | A 6ª tentativa de login errada para o mesmo e-mail em 15 min é bloqueada por 15 min (RN-CON-10). Passar dos limites da tabela abaixo (D-52) responde `429`. Um segundo IP encaminhado pelo BFF continua sendo atendido quando o primeiro é bloqueado. Um `X-Forwarded-For` enviado por quem não é o BFF é ignorado. | Teste (ponta a ponta) | RN-CON-10, D-52, ADR-0002; ASVS V2/V6 (L1/L2); OWASP API4:2023; NIST SP 800-63B-4. **Ajuste:** a pesquisa só fixa o teto de 100 falhas do NIST. O projeto usa a regra mais restrita de RN-CON-10. |
| RNF-SEG-15 | O sistema nunca guarda nem registra em log o número completo do cartão nem o CVV, nem mesmo o cartão de teste do simulador. Do cartão ficam só a bandeira e os 4 últimos dígitos. | Depois de um Pagamento simulado com cartão, uma busca pelo número completo e pelo CVV no banco inteiro e nos logs da API e do BFF encontra zero ocorrências. O esquema não tem coluna para número completo nem para CVV. | Teste e Inspeção (esquema) | RN-PAG-09, ADR-0003; PCI DSS v4.0.1 |
| RNF-SEG-16 | O webhook de Pagamento confere a assinatura HMAC-SHA256 sobre o corpo bruto, recusa avisos com mais de 5 minutos e ignora eventos repetidos. | Assinatura inválida → `401`. Timestamp de 10 min atrás → `400`. O mesmo `(provedor, evento_id)` duas vezes → processado 1 vez e `200` nas duas. A comparação usa tempo constante (`timingSafeEqual`). | Teste (ponta a ponta da API) | ADR-0008, RN-PAG-06; ASVS V4/V9 (L2); PCI DSS |
| RNF-SEG-17 | Cada tratamento de dado pessoal tem base legal registrada, e o consentimento é pedido só para marketing, com registro de aceite e de retirada. | Um documento lista cada finalidade com sua base legal (LGPD art. 7º). A caixa de consentimento de marketing vem desmarcada. Cada aceite e cada retirada grava data, hora e versão do texto. Depois da retirada, o Cliente não entra em nenhuma lista de marketing. | Inspeção (documento, tela e tabela) e Teste | RN-LEG-06, D-14; LGPD arts. 6º, 7º e 8º. **Ajuste:** a divulgação pública do Encarregado (art. 41) fica como evolução, como manda a seção 5 da pesquisa. |
| RNF-SEG-18 | O Cliente exporta os próprios dados na hora e pode pedir a exclusão, que anonimiza a conta e preserva os Pedidos por 5 anos. | A exportação gera o arquivo JSON na mesma requisição, só com dados do Cliente e sem senha nem tokens (UC-CON-08), mantendo apenas a mais recente (D-66). Depois da exclusão de um Cliente com Pedido Entregue: nome, CPF, e-mail e telefone anonimizados, exportações apagadas, login recusado, e o Pedido com o Endereço gravado continua consultável pelo Administrador. A guarda dos registros de acesso por 6 meses (Marco Civil art. 15) fica documentada como obrigação legal, com implementação na evolução (D-71). | Teste (ponta a ponta) | RN-LEG-04, RN-LEG-05, RN-LEG-07, RN-LEG-08, D-14, D-66, D-71; LGPD arts. 16, 18 e 19; CTN; Marco Civil art. 15. **Ajuste:** a pesquisa admite até 15 dias para a exportação; o projeto a entrega na hora (UC-CON-08), e a retenção de logs de 6 meses vai para a evolução (D-71). |
| RNF-SEG-19 | O BFF envia os cabeçalhos de segurança, e a API não habilita CORS. | Em todas as páginas: CSP com `default-src 'self'`, `object-src 'none'`, `frame-ancestors 'none'` e *nonce* nas rotas dinâmicas; `X-Content-Type-Options: nosniff`; `X-Frame-Options: DENY`; `Referrer-Policy: strict-origin-when-cross-origin`; `Permissions-Policy` sem câmera, microfone e localização; sem `X-Powered-By`. Em produção HTTPS, `Strict-Transport-Security` com `max-age` ≥ 1 ano. Páginas autenticadas com `Cache-Control: no-store`. A API não responde `Access-Control-Allow-Origin`. | Teste (Playwright e `curl -I`) | ADR-0002; ASVS V3/V4 (L1/L2) |
| RNF-SEG-20 | O envio de imagem de Produto é só do Administrador, aceita JPEG, PNG e WebP de até 5 MB conferidos pelo conteúdo, recodifica a imagem sem metadados e grava com nome UUID fora da pasta pública. | Cliente ou Operador → `403`. SVG renomeado para `.jpg` → `400`. Arquivo de 5 MB + 1 byte → `413`. A 9ª imagem de um Produto é recusada. Um JPEG com EXIF e GPS é salvo como WebP sem EXIF, com nome UUID, e o caminho no disco não é servido diretamente. | Teste (ponta a ponta da API) | RN-CAT-05, RN-CAT-06, D-22; ASVS V5 (L1/L2); CWE-434 |
| RNF-SEG-21 | Toda consulta ao PostgreSQL é parametrizada, e o banco separa desde o desenvolvimento o papel dono do esquema (migrações) do papel da API (só DML). | Zero concatenação de entrada em SQL, inclusive no SQL manual pelo `QueryRunner`. Cargas de SQL *injection* na busca e nos filtros não mudam o resultado nem geram `5xx`. Um script de inicialização do Docker Compose cria os dois papéis: o dono do esquema (roda migrações com DDL) e o papel da API, sem `SUPERUSER`, sem permissão de DDL e só com DML (D-70). | Inspeção (código, script de inicialização e `GRANT`s) e Teste | ADR-0011, D-70; ASVS V1 (L1/L2) |
| RNF-SEG-22 | Os logs são JSON estruturado, com `correlationId`, proteção contra injeção de linhas e remoção automática de senhas, tokens, cookies e dados de cartão. Login, `401`, `403`, ações de Administrador e de Operador Logístico e mudanças de Status ficam registrados. | Depois de login, de um `403` e da criação de um Pedido, os logs têm 1 linha JSON por evento com quem, o quê, quando e `correlationId`, e zero ocorrências de senha, hash, JWT, cookie, token de recuperação ou número de cartão. Um `\n` num campo de entrada não quebra a linha do log. | Teste (leitura dos logs) | D-39; ASVS V16 (L1/L2); Marco Civil art. 15 |
| RNF-SEG-23 | Nenhum segredo fica no Git nem em variável `NEXT_PUBLIC_*`. As variáveis de ambiente são validadas na subida, e o CI barra dependências com falha grave. | Um scanner de segredos (ex.: gitleaks) no histórico encontra zero segredos. Subir a API sem `JWT_SECRET` encerra o processo com código diferente de zero antes de aceitar conexões. O CI roda `pnpm install --frozen-lockfile` e `pnpm audit --audit-level=high` e falha se houver achado. | Teste (CI) e Inspeção | D-29, RNF-FLX-02; ASVS V13/V15 (L1/L2) |
| RNF-SEG-24 | Os erros da API e do BFF seguem Problem Details (RFC 9457) e nunca mostram *stack trace*, SQL ou versões em produção. | Com `NODE_ENV=production`, um erro `500` forçado e uma violação de constraint respondem com mensagem genérica, `correlationId` e nenhum *stack trace*, nome de tabela ou versão. O detalhe vai só para o log. | Teste (ponta a ponta) | RNF-COM-02; ASVS V16 (L1) |

**Limites de requisição de RNF-SEG-14**

| Alvo | Limite | Chave |
|---|---|---|
| Login | 5 falhas por e-mail em 15 min, com bloqueio de 15 min (RN-CON-10) | e-mail |
| Recuperação de senha | 3 links por e-mail em 15 min (RN-CON-12) | e-mail |
| Reenvio da verificação de e-mail | 1 a cada 60 s (RN-CON-11) | Usuário |
| Aplicar Cupom | 10 por minuto (D-52) | Usuário |
| Criar Pedido | 10 por minuto (D-52) | Usuário |
| Abrir conexão SSE | 5 conexões abertas ao mesmo tempo (D-52) | Usuário |
| Qualquer rota da API | 300 por minuto (D-52) | Usuário, ou IP real para Visitante |

---

## RNF-MAN: Manutenibilidade

Contrato, testes, migrações e diagnóstico.

| ID | Requisito | Métrica / critério de aceite | Método de verificação | Origem |
|---|---|---|---|---|
| RNF-MAN-01 | O contrato vem antes do código: toda rota existe primeiro no `openapi.yaml`, e os tipos do front e do back são gerados dele. | Zero rotas na API que não estão no contrato. O CI gera os tipos de novo e falha se o resultado for diferente do que está em `packages/contrato`. | Teste (CI) | ADR-0001, ADR-0004 |
| RNF-MAN-02 | As respostas da API seguem o contrato. | Os testes de ponta a ponta validam 100% das respostas contra o esquema do `openapi.yaml`. Qualquer campo a mais, a menos ou de outro tipo faz o teste falhar. | Teste (validação de contrato) | D-38, ADR-0001 |
| RNF-MAN-03 | Mudanças em `packages/contrato` só entram por PR aprovado pelos dois desenvolvedores. | A proteção da branch `main` exige 2 aprovações nos PRs que mudam `packages/contrato` (CODEOWNERS com os dois). | Inspeção (configuração do repositório) | ADR-0004 |
| RNF-MAN-04 | Todo PR passa por lint, testes e validação do contrato antes de entrar. | O GitHub Actions roda lint, testes do front e do back, ponta a ponta da API e validação do `openapi.yaml` em cada PR. Um PR com qualquer etapa vermelha não pode ser integrado. | Inspeção (workflow e proteção da branch) e Demonstração | D-29 |
| RNF-MAN-05 | Os testes cobrem as camadas definidas e os fluxos críticos, sem meta de cobertura. | Existem testes Vitest no front e Jest no NestJS. Os testes de ponta a ponta da API rodam contra PostgreSQL real, e não contra banco em memória. O Playwright cobre os 4 fluxos críticos: Pedido pago com PIX, cartão recusado e nova tentativa, cancelamento com Estorno, e disputa pela última unidade. | Inspeção e Teste (CI) | D-38 |
| RNF-MAN-06 | Toda mudança de esquema é uma migração escrita à mão e versionada, com o `synchronize` desligado. | `synchronize: false` em todos os ambientes. As migrações, aplicadas a um banco vazio, criam o esquema atual. O gerador de migrações do TypeORM não encontra diferença entre as entidades e o banco migrado. As constraints de ADR-0011 (`CHECK (estoque >= 0)`, índice parcial do Cupom, `UNIQUE` de idempotência e de webhook, índices de busca) existem no banco migrado. | Teste (CI) e Inspeção | ADR-0011, D-23 |
| RNF-MAN-07 | Os logs são JSON, e uma mesma requisição tem o mesmo `correlationId` no BFF e na API. | 100% das linhas de log do BFF e da API são JSON válido com `correlationId`. Uma requisição do navegador gera o mesmo `correlationId` nos logs dos dois lados e na resposta de erro (RNF-COM-02). | Teste (leitura dos logs) | D-39, RNF-SEG-22 |
| RNF-MAN-08 | As regras de domínio não dependem de framework nem de serviço externo. | Zero importações de TypeORM, do simulador do gateway ou do armazenamento em disco nos arquivos de cálculo de preço, Frete e transição de Status. Esses cálculos têm testes unitários que rodam sem banco. | Análise (dependências entre módulos) e Teste | ADR-0003, D-22, RNF-FLX-03, RNF-FLX-04 |

O cabeçalho que leva o `correlationId` do BFF para a API está fixado como `X-Correlation-Id` (UUID v4) em `openapi.yaml` (D-39).

---

## RNF-FLX: Flexibilidade

Instalação, configuração e troca de peças sem mudar o domínio.

| ID | Requisito | Métrica / critério de aceite | Método de verificação | Origem |
|---|---|---|---|---|
| RNF-FLX-01 | O ambiente local sobe inteiro com Docker Compose. | A partir de um clone limpo, seguindo o README em no máximo 3 comandos (copiar o `.env.example`, subir o Compose, carregar os dados de exemplo), PostgreSQL 18 (D-64), API, web e Mailpit ficam no ar, as migrações rodam com o dono do esquema (D-70) e o primeiro Administrador do seed consegue entrar e trocar a senha temporária no primeiro acesso (D-51). | Demonstração | D-29, D-19, D-51, D-64, D-70, RN-CON-05 |
| RNF-FLX-02 | Toda configuração vem do `.env`, validada na subida. | Cada variável obrigatória ausente ou com formato errado encerra a API ou o web com código diferente de zero e uma linha de log que dá o nome da variável, antes de aceitar conexões. O `.env.example` lista 100% das variáveis lidas pelo código. | Teste e Inspeção | RNF-SEG-23, D-29 |
| RNF-FLX-03 | O gateway de pagamento pode ser trocado sem mudar o domínio. | O domínio de Pagamento depende só da interface do gateway. Trocar o simulador por outro provedor exige uma nova implementação da interface e uma mudança de configuração, com zero alterações nos módulos de Pedido e Pagamento. A suíte de testes roda com uma implementação falsa da interface. | Análise (dependências) e Teste | ADR-0003, ADR-0008 |
| RNF-FLX-04 | O armazenamento de imagens pode ser trocado sem mudar o domínio. | O módulo de Produto depende só da interface de armazenamento. Trocar o disco local por um armazenamento de objetos exige uma nova implementação e uma mudança de configuração, com zero alterações no módulo de Produto. As URLs continuam em `/imagens/...` pelo Next. | Análise (dependências) e Teste | D-22 |
| RNF-FLX-05 | A expiração e a publicação de eventos continuam corretas com mais de uma instância da API; no MVP a API roda em uma instância única, mantendo `FOR UPDATE SKIP LOCKED` como proteção. | Com 2 instâncias, nenhum Pedido é cancelado duas vezes (RNF-CON-08) e nenhum evento do outbox é marcado como publicado duas vezes. A entrega de SSE entre instâncias (`LISTEN/NOTIFY`) fica como evolução (D-43). | Teste (2 processos) | ADR-0008, ADR-0009, D-43 |

---

## Prioridade do MVP

A seção 5 das recomendações de [`pesquisa/03-seguranca.md`](../pesquisa/03-seguranca.md) separa o que o trabalho precisa entregar do que fica para produção, e a D-01 deixa o segundo fator de fora. Seguindo essa linha, todos os RNF deste documento são obrigatórios no MVP, e os itens da segunda tabela ficam como evolução.

**Obrigatórios no MVP**

| Característica | RNF | Observação |
|---|---|---|
| Adequação funcional | RNF-ADQ-01 a 07 | |
| Eficiência de desempenho | RNF-DES-01 a 07 | Medidos no ambiente local (D-36). |
| Compatibilidade | RNF-COM-01 a 04 | |
| Capacidade de interação | RNF-INT-01 a 15 | |
| Confiabilidade | RNF-CON-01 a 10 | |
| Segurança | RNF-SEG-01 a 15, 19 a 24 | Lista obrigatória da seção 5 da pesquisa 03. |
| Segurança | RNF-SEG-16 | A pesquisa não o põe na lista, mas a ADR-0008 já adota o webhook assinado. |
| Segurança | RNF-SEG-17 e 18 | Na parte que a seção 5 chama de modelagem LGPD: consentimento de marketing, exportação e exclusão com retenção dos Pedidos (D-14). |
| Manutenibilidade | RNF-MAN-01 a 08 | |
| Flexibilidade | RNF-FLX-01 a 05 | RNF-FLX-05 vale para o job e o outbox. O SSE roda numa instância só. |

**Evolução, fora do MVP**

| Item | Por que fica de fora | Origem |
|---|---|---|
| Segundo fator para Administrador e Operador Logístico (TOTP, depois WebAuthn ou passkeys) | Decisão explícita de deixar para depois. Com ele, a senha das contas internas pode seguir o NIST. | D-01, ADR-0010, pesquisa 03 seção 5 |
| Checkout hospedado pelo provedor (PCI DSS SAQ A) | Só faz sentido com um gateway real. A interface da ADR-0003 já deixa a troca pronta. | ADR-0003, pesquisa 03 seção 5 |
| Registro das operações de tratamento (LGPD art. 37) e página pública do Encarregado (art. 41) | Exigências de uma operação real, sem efeito no software do trabalho. | Pesquisa 03 seção 5 |
| Cofre de segredos com rotação automática | O MVP usa `.env` fora do Git (RNF-SEG-23). | Pesquisa 03 seção 5 |
| Monitoramento centralizado de segurança (SIEM) e APM | O MVP tem logs JSON com `correlationId` e nada além disso. | D-39, pesquisa 03 seção 5 |
| Guarda dos registros de acesso por 6 meses (Marco Civil art. 15) | Obrigação legal documentada em RNF-SEG-18; a implementação da retenção de logs fica para a evolução. | D-39, D-71, RNF-SEG-18, Marco Civil art. 15 |
| Distribuição do SSE entre várias instâncias da API (`LISTEN/NOTIFY`) | O MVP roda uma instância da API (RNF-FLX-05), mantendo `FOR UPDATE SKIP LOCKED` como proteção. | D-43, ADR-0006, ADR-0008 |
| Deploy de demonstração | É opcional. A avaliação usa o ambiente do Docker Compose. | D-29 |
| Meta de cobertura de testes | Decisão de não ter meta. Os fluxos críticos são cobertos por nome (RNF-MAN-05). | D-38 |
