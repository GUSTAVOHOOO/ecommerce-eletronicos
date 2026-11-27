# Casos de Teste de Aceitação

Casos de teste que validam os requisitos funcionais ([`funcionais.md`](funcionais.md)), as regras de negócio ([`../regras-de-negocio.md`](../regras-de-negocio.md)) e os requisitos não funcionais críticos ([`nao-funcionais.md`](nao-funcionais.md)). Os níveis de teste seguem a decisão **D-38**: `unitário` (Vitest/Jest), `ponta a ponta da API` (contra PostgreSQL real), `Playwright` (navegador real nos fluxos críticos e de interface) e `contrato` (validação contra o `openapi.yaml`). Os termos seguem o [`GLOSSARY.md`](../../GLOSSARY.md).

## Índice de cenários obrigatórios

| Cenário obrigatório | Origem | Casos de teste |
|---|---|---|
| Fluxo crítico Playwright 1: compra com PIX | D-38, RNF-MAN-05 | `TC-PED-10` |
| Fluxo crítico Playwright 2: cartão recusado e nova tentativa | D-38, RNF-MAN-05 | `TC-PAG-03` |
| Fluxo crítico Playwright 3: cancelamento com Estorno | D-38, RNF-MAN-05 | `TC-CAN-01` |
| Fluxo crítico Playwright 4: disputa pela última unidade | D-38, RNF-MAN-05 | `TC-PED-11` |
| Concorrência de Estoque (e ausência de *deadlock*) | ADR-0005, RNF-CON-01, RNF-CON-02 | `TC-PED-05` |
| Concorrência de Cupom (limite total e um uso por Cliente) | RN-PRC-07, RNF-SEG-05 | `TC-PED-06` |
| Idempotência — 4 situações da ADR-0007 (`400`, replay, `422`, `409`) | ADR-0007, RNF-CON-05 | `TC-PED-07`, `TC-PED-08` |
| Webhook: assinatura inválida (`401`) e timestamp vencido (`400`) | ADR-0008, RNF-SEG-16 | `TC-SIS-01` |
| Webhook: evento repetido | ADR-0008, RN-PAG-06, RNF-CON-07 | `TC-SIS-02` |
| Webhook: evento fora de ordem | ADR-0008, RN-PAG-07, RNF-CON-07 | `TC-SIS-03` |
| Expiração do Prazo de Pagamento com duas instâncias | ADR-0009, RNF-CON-08 | `TC-SIS-07` |
| BOLA/IDOR | RNF-SEG-01, RN-CON-08 | `TC-SEG-01` |
| Mass assignment | RNF-SEG-03 | `TC-SEG-02` |

---

## TC-CAT: Catálogo

### TC-CAT-01 — Busca full-text sem acentos, tolerância a erros, filtros e exclusão de Produto Desativado
- **Objetivo:** verificar busca sem acentos e tolerante a erro de digitação, aplicação de filtros e ordenações e omissão de Produtos Desativados.
- **Pré-condições:** catálogo populado com Produtos ativos (incluindo "Notebook Eletrônico" com Promoção vigente e sem Promoção) e um Produto Desativado na mesma Subcategoria.
- **Passos:**
  1. Consultar a busca com `eletronico`, `ELETRÔNICO` e `eletrônico`.
  2. Consultar a busca com `notbook`.
  3. Aplicar filtros combinados de Categoria, marca, faixa de preço, nota média e `emEstoque=true` com ordenação `menor_preco`.
- **Resultado esperado:** as três consultas do passo 1 retornam os mesmos Produtos ativos; `notbook` traz "Notebook Eletrônico" entre os 10 primeiros resultados; o Produto Desativado nunca aparece; os Produtos retornados exibem preço vigente (RN-PRC-03) e o total de resultados bate com os filtros.
- **RF e RN cobertos:** RF-CAT-01, RF-CAT-03 | RN-CAT-08, RN-CAT-10, RN-PRC-03 | RNF-ADQ-07.
- **Nível do teste:** ponta a ponta da API.

### TC-CAT-02 — Navegação de busca: nome exato de Categoria, URL compartilhável, lista vazia e página fora do intervalo
- **Objetivo:** verificar redirecionamento por nome exato de Categoria, persistência de filtros na URL, tratamento de busca vazia/filtros zerados e página além do total.
- **Pré-condições:** existem Categorias "Informática" e Subcategoria "Notebooks" com Produtos ativos paginados.
- **Passos:**
  1. Digitar `Notebooks` na busca.
  2. Aplicar um filtro de marca e um filtro de preço máximo; copiar a URL e abri-la em nova aba.
  3. Buscar termo inexistente (`xyzproduto999`) e depois aplicar filtros que zeram resultados.
  4. Acessar a listagem informando `page=999`.
- **Resultado esperado:** o passo 1 abre diretamente a listagem da Subcategoria "Notebooks"; o passo 2 reproduz exatamente os mesmos filtros e ordenação na nova aba; o passo 3 mostra "nenhum resultado" com sugestões e Categorias principais (busca) e lista de filtros ativos removíveis (filtros); o passo 4 exibe a última página válida.
- **RF e RN cobertos:** RF-CAT-02, RF-CAT-03, RF-CAT-04, RF-CAT-05 | RN-CAT-01, RN-CAT-10 | RNF-INT-14.
- **Nível do teste:** Playwright.

### TC-CAT-03 — Página de Produto ativo com Promoção, parcelamento, garantias e Avaliações visíveis
- **Objetivo:** verificar a exibição completa de um Produto ativo com Promoção vigente, parcelamento, Especificações, garantias e apenas Avaliações visíveis.
- **Pré-condições:** existe Produto ativo com Estoque > 0, preço R$ 1.200,00, Promoção vigente de R$ 1.000,00, garantia contratual de 12 meses, Especificações, 2 Avaliações visíveis (notas 5 e 3) e 1 Avaliação oculta (nota 1).
- **Passos:**
  1. Abrir a página do Produto como Visitante.
- **Resultado esperado:** a página exibe galeria de imagens, nome, marca, preço à vista R$ 1.000,00 em destaque, preço anterior R$ 1.200,00 riscado com período da Promoção, parcelamento em até 12x sem juros respeitando parcela mínima de R$ 50,00 (com valor da parcela e total), Especificações, garantia legal de 90 dias junto à contratual de 12 meses, nota média 4,0 e apenas as 2 Avaliações visíveis.
- **RF e RN cobertos:** RF-CAT-06, RF-LEG-02 | RN-CAT-08, RN-CAT-09, RN-PRC-03, RN-PAG-02, RN-PAG-10, RN-LEG-02, RN-LEG-03, RN-AVA-04.
- **Nível do teste:** Playwright.

### TC-CAT-04 — Página de Produto Desativado, inexistente e Produto esgotado
- **Objetivo:** verificar o comportamento da página de Produto para item Desativado, ID inexistente e item ativo com Estoque zero.
- **Pré-condições:** existem um Produto Desativado, um Produto ativo com Estoque 0 e outros Produtos ativos na mesma Subcategoria.
- **Passos:**
  1. Abrir a página do Produto Desativado e de um ID inexistente.
  2. Abrir a página do Produto ativo com Estoque 0.
- **Resultado esperado:** no passo 1, o sistema mostra a página "Produto indisponível" com sugestões de Produtos ativos da mesma Subcategoria; no passo 2, o sistema exibe "Esgotado", oculta o botão de adicionar ao Carrinho e oferece adicionar à Lista de Desejos.
- **RF e RN cobertos:** RF-CAT-07, RF-CAT-08 | RN-CAT-08, RN-EST-01, RN-CAR-06.
- **Nível do teste:** Playwright.

### TC-CAT-05 — Cálculo local de Frete por CEP na página do Produto e Frete grátis
- **Objetivo:** verificar o cálculo local do Frete pela Região de Frete do CEP sem consulta externa, validação de CEP e aplicação de Frete grátis.
- **Pré-condições:** tabelas das 10 Regiões de Frete cadastradas; Produto A de R$ 200,00 (500 g) e Produto B de R$ 350,00 (500 g); limite de Frete grátis em R$ 299,00; ViaCEP indisponível.
- **Passos:**
  1. Solicitar cálculo de Frete para Produto A com CEP inválido (`1234`).
  2. Solicitar cálculo de Frete para Produto A com CEP `01310100` (Região 0).
  3. Solicitar cálculo de Frete para Produto B com CEP `01310100`.
- **Resultado esperado:** o passo 1 responde `400` pedindo CEP com 8 dígitos; o passo 2 retorna o valor da faixa de 500 g da Região 0 e o prazo em dias úteis mesmo sem ViaCEP; o passo 3 retorna Frete R$ 0,00 ("Frete grátis") mantendo o mesmo prazo em dias úteis.
- **RF e RN cobertos:** RF-CAT-09 | RN-FRT-01, RN-FRT-03, RN-FRT-04, RN-FRT-05.
- **Nível do teste:** ponta a ponta da API.

### TC-CAT-06 — Comparação de 2 a 4 Produtos da mesma Categoria e desvios
- **Objetivo:** verificar seleção local de comparação, destaque de diferenças e tratamento de Categoria diferente, limite de 4, apenas 1 item e Produto Desativado.
- **Pré-condições:** existem 5 Produtos ativos na Categoria Informática e 1 Produto ativo na Categoria Áudio.
- **Passos:**
  1. Marcar "Comparar" em 1 Produto de Informática e verificar o estado do botão de abrir comparação.
  2. Tentar marcar o Produto de Áudio e recusar iniciar nova comparação; depois marcar mais 3 Produtos de Informática (total 4) e tentar marcar o 5º.
  3. Abrir a tabela de comparação e verificar as linhas de Especificações.
  4. Desativar um dos 4 Produtos pelo Administrador e reabrir a comparação.
- **Resultado esperado:** com 1 Produto, o botão de comparar fica desabilitado; marcar outra Categoria pergunta se quer iniciar nova comparação; o 5º Produto é bloqueado pedindo remoção de um item; a tabela destaca linhas com Especificações diferentes; após desativação, o Produto Desativado é retirado da tabela com aviso.
- **RF e RN cobertos:** RF-CAT-10, RF-CAT-11 | RN-CAT-08, RN-CAT-11, RN-PRC-03.
- **Nível do teste:** Playwright.

---

## TC-CAR: Carrinho e Lista de Desejos

### TC-CAR-01 — Adição ao Carrinho sem Reserva de Estoque, soma repetida e teto de quantidade
- **Objetivo:** verificar que o Carrinho não reserva Estoque nem guarda preço, soma quantidades repetidas e respeita Estoque e limite por Pedido (RN-PED-03).
- **Pré-condições:** Produto A ativo com Estoque 4 e preço R$ 100,00; Produto B ativo com Estoque 20 e preço R$ 50,00; limite de RN-PED-03 = 5.
- **Passos:**
  1. Adicionar 3 unidades de A ao Carrinho e consultar o Estoque de A.
  2. Adicionar mais 3 unidades de A (soma 6 > Estoque 4).
  3. Adicionar 6 unidades de B (acima do limite 5 de RN-PED-03).
  4. Tentar adicionar um Produto Desativado ao Carrinho.
- **Resultado esperado:** no passo 1, o Estoque de A continua 4; no passo 2, a quantidade de A é limitada a 4 com aviso; no passo 3, a quantidade de B é limitada a 5 com aviso; no passo 4, o sistema recusa a adição do Produto Desativado.
- **RF e RN cobertos:** RF-CAR-01, RF-CAR-03 | RN-CAR-01, RN-CAT-08, RN-PED-03, RN-EST-01, RN-PRC-03, RN-PRC-13.
- **Nível do teste:** ponta a ponta da API.

### TC-CAR-02 — Carrinho de Visitante por cookie `HttpOnly` e descarte após 30 dias sem uso
- **Objetivo:** verificar persistência do Carrinho de Visitante no banco via cookie do BFF e descarte após 30 dias de inatividade.
- **Pré-condições:** Visitante sem sessão e Produto ativo em Estoque.
- **Passos:**
  1. Adicionar um Produto ao Carrinho como Visitante e inspecionar o cookie gerado e o registro no banco.
  2. Avançar o relógio controlado em 31 dias sem atividade nesse Carrinho e executar a rotina de limpeza ou nova consulta.
- **Resultado esperado:** o passo 1 cria o registro no banco associado ao identificador no cookie `HttpOnly`; após 30 dias sem uso, o Carrinho é descartado e uma nova abertura mostra o Carrinho vazio.
- **RF e RN cobertos:** RF-CAR-02 | RN-CAR-03.
- **Nível do teste:** ponta a ponta da API.

### TC-CAR-03 — Atualização imediata no Carrinho e avisos de preço alterado, Produto Desativado e Estoque reduzido
- **Objetivo:** verificar recálculo imediato sem botão "Atualizar" e os avisos quando preço, situação ou Estoque dos itens muda antes da revisão.
- **Pré-condições:** Carrinho do Cliente contém Produtos A (R$ 100,00, qtd 2), B (ativo, qtd 1) e C (Estoque 5, qtd 4).
- **Passos:**
  1. Alterar preço de A para R$ 120,00, desativar B e reduzir Estoque de C para 2.
  2. Abrir o Carrinho no navegador.
  3. Alterar a quantidade de C para 2 e clicar em "Remover" no item B.
- **Resultado esperado:** no passo 2, A aparece destacado exibindo preço anterior (R$ 100,00) e atual (R$ 120,00), B aparece como indisponível excluído do subtotal com apenas o botão "Remover", e C avisa sugerindo quantidade 2; no passo 3, o subtotal é recalculado imediatamente sem botão extra.
- **RF e RN cobertos:** RF-CAR-03, RF-CAR-04 | RN-CAR-01, RN-CAR-02, RN-CAT-08, RN-EST-01 | RNF-INT-13.
- **Nível do teste:** Playwright.

### TC-CAR-04 — Simulação de Cupom e Frete no Carrinho com regras de elegibilidade e motivos de recusa
- **Objetivo:** verificar cálculo de desconto de Cupom (fixo, percentual com teto, não acumulável com Promoção, valor mínimo) e exibição do motivo exato nas recusas.
- **Pré-condições:** Carrinho com Produto A sem Promoção (R$ 200,00) e Produto B em Promoção (R$ 150,00); Cupons cadastrados: `FIXO50` (R$ 50,00), `PERC20TETO30` (20%, teto R$ 30,00, não acumula com Promoção), `MIN500` (mínimo R$ 500,00), `VENCIDO` e `USADO` (um uso por Cliente, já usado).
- **Passos:**
  1. Simular `PERC20TETO30` com CEP válido.
  2. Simular `MIN500`, `VENCIDO`, `USADO` e `PERC20TETO30` num Carrinho contendo somente o Produto B em Promoção.
  3. Simular Cupom de valor fixo de R$ 500,00 no Carrinho de R$ 200,00 com Frete de R$ 25,00.
- **Resultado esperado:** no passo 1, o desconto incide só sobre A (20% = R$ 40,00, limitado ao teto de R$ 30,00), nunca sobre o Frete; no passo 2, cada recusa informa o motivo exato (valor mínimo, vencido, já utilizado pelo Cliente, nenhum item elegível) sem aplicar desconto; no passo 3, o desconto é limitado a R$ 200,00 e o Frete de R$ 25,00 permanece cobrado.
- **RF e RN cobertos:** RF-CAR-05 | RN-PRC-04 a RN-PRC-11, RN-PRC-13, RN-FRT-03, RN-FRT-04 | RNF-ADQ-03.
- **Nível do teste:** ponta a ponta da API.

### TC-CAR-05 — Autenticação a partir do Carrinho, união dos Carrinhos e redirecionamento condicional
- **Objetivo:** verificar redirecionamento para entrada quando Visitante tenta finalizar compra, união dos Carrinhos, retorno ao Carrinho quando há alterações (RN-CAR-05) e avanço direto para Endereço de Entrega quando nada mudou (D-42).
- **Pré-condições:** cenário A: Cliente possui no seu Carrinho 3 unidades de Produto A (Estoque 4) e 1 unidade de Produto B (Desativado recentemente); Visitante adiciona 2 unidades de A e 1 de C (que mudou de preço). Cenário B: Cliente tem Carrinho vazio e Visitante adiciona 1 unidade de Produto D ativo, sem alteração de preço nem de Estoque.
- **Passos:**
  1. No cenário A, como Visitante no Carrinho, clicar em finalizar compra e entrar com as credenciais do Cliente.
  2. No cenário B, como Visitante no Carrinho, clicar em finalizar compra e entrar com as credenciais do Cliente.
- **Resultado esperado:** no cenário A, o Carrinho unido contém 4 unidades de A (limitado ao Estoque 4), 1 de C e sem B, e o sistema retorna ao Carrinho exibindo os avisos de redução de A, retirada do Produto Desativado B e alteração de preço de C; no cenário B, como a união nada alterou, o sistema segue direto para a etapa de Endereço de Entrega sem passar pela home nem pelo Carrinho (D-42).
- **RF e RN cobertos:** RF-CAR-06 | RN-CAR-03, RN-CAR-04, RN-CAR-05, RN-PED-03 | RNF-INT-10.
- **Nível do teste:** Playwright.

### TC-CAR-06 — Lista de Desejos: limite de 100 itens, sem duplicata e bloqueio de mover indisponível/esgotado
- **Objetivo:** verificar regras da Lista de Desejos (limite de 100, sem repetição, sem Reserva de Estoque, tratamento de Produto Desativado e esgotado).
- **Pré-condições:** Cliente autenticado; Produto A ativo com Estoque 5; Produto B Desativado; Produto C ativo com Estoque 0.
- **Passos:**
  1. Adicionar A duas vezes seguidas e verificar o Estoque de A.
  2. Preencher a lista até 100 Produtos distintos e tentar adicionar o 101º.
  3. Consultar a lista contendo B e C e tentar movê-los para o Carrinho.
- **Resultado esperado:** no passo 1, A aparece uma única vez com aviso na duplicata e Estoque permanece 5; no passo 2, o 101º é recusado; no passo 3, B aparece como "indisponível" e C como "esgotado", e mover qualquer um dos dois para o Carrinho é recusado.
- **RF e RN cobertos:** RF-CAR-07, RF-CAR-08 | RN-CAR-06, RN-CAR-07, RN-CAT-08, RN-CON-08, RN-PRC-03.
- **Nível do teste:** ponta a ponta da API.

---

## TC-CON: Conta e acesso

### TC-CON-01 — Cadastro de Cliente: validação de CPF, política de senha, Argon2id e associação de Carrinho
- **Objetivo:** verificar todas as validações de cadastro de Cliente, normalização NFC e lista de senhas vazadas, hash Argon2id e preservação do Carrinho do Visitante.
- **Pré-condições:** Visitante com 1 item no Carrinho e serviço Mailpit ativo.
- **Passos:**
  1. Enviar cadastro com CPF com dígito verificador inválido.
  2. Enviar cadastro com senha de 7 caracteres, depois com 65 caracteres e depois com senha constante na lista de vazadas.
  3. Enviar cadastro válido com senha de 64 caracteres contendo acentos (Unicode NFC).
- **Resultado esperado:** passos 1 e 2 retornam `400` detalhando o erro de cada campo; passo 3 cria Usuário com papel `Cliente`, hash iniciando em `$argon2id$v=19$m=19456,t=2,p=1$`, e-mail não verificado, associa o item do Carrinho e envia e-mail de verificação ao Mailpit.
- **RF e RN cobertos:** RF-CON-01 | RN-CON-01, RN-CON-02, RN-CON-03, RN-CON-04, RN-CAR-04 | RNF-SEG-07, RNF-SEG-08.
- **Nível do teste:** ponta a ponta da API.

### TC-CON-02 — Não enumeração de contas em cadastro, entrada e recuperação de senha
- **Objetivo:** verificar que respostas de cadastro, entrada e recuperação de senha nunca revelam se e-mail ou CPF já pertence a uma conta.
- **Pré-condições:** existe Cliente ativo (`ativo@loja.test`, CPF X) e conta interna desativada (`inativo@loja.test`, RN-CON-06, D-50).
- **Passos:**
  1. Tentar cadastrar com e-mail `ativo@loja.test` e CPF novo; depois com e-mail novo e CPF X.
  2. Tentar entrar com `naoexiste@loja.test`, com `ativo@loja.test` e senha errada, e com `inativo@loja.test` e senha correta.
  3. Solicitar recuperação de senha 50 vezes para `ativo@loja.test` e 50 vezes para `naoexiste@loja.test`.
- **Resultado esperado:** no passo 1, ambos retornam a mesma mensagem genérica sem indicar se o conflito é no e-mail ou no CPF; no passo 2, os três cenários retornam exatamente a mesma mensagem de credenciais inválidas; no passo 3, corpo e status são idênticos e a diferença de mediana de tempo é ≤ 50 ms.
- **RF e RN cobertos:** RF-CON-02 | RN-CON-06, RN-CON-13 | RNF-SEG-13.
- **Nível do teste:** ponta a ponta da API.

### TC-CON-03 — Verificação de e-mail por link de uso único válido por 24 horas
- **Objetivo:** verificar validação do token de verificação (prazo de 24 h, uso único e idempotência para e-mail já verificado).
- **Pré-condições:** Cliente recém-cadastrado com token de verificação emitido.
- **Passos:**
  1. Testar um token gerado há 25 horas (relógio controlado).
  2. Consumir um token válido pela primeira vez.
  3. Reabrir o mesmo link já consumido.
- **Resultado esperado:** o passo 1 recusa o token vencido oferecendo novo envio; o passo 2 marca o e-mail como verificado e invalida o token; o passo 3 reconhece que o e-mail já está verificado exibindo confirmação (ou recusa reuso para conta não verificada).
- **RF e RN cobertos:** RF-CON-03 | RN-CON-04, RN-CON-11, RN-PED-01.
- **Nível do teste:** ponta a ponta da API.

### TC-CON-04 — Reenvio de verificação de e-mail: invalidação do anterior e intervalo de 60 segundos
- **Objetivo:** verificar que solicitar novo link de verificação invalida o anterior e aplica limite de 1 envio a cada 60 segundos.
- **Pré-condições:** Cliente autenticado com e-mail não verificado e token T1 ativo.
- **Passos:**
  1. Solicitar reenvio (gera token T2).
  2. Solicitar outro reenvio 10 segundos depois.
  3. Tentar verificar o e-mail usando o token T1 e depois usando o token T2.
- **Resultado esperado:** passo 2 é recusado com `429` pedindo para aguardar; T1 é recusado como inválido; T2 verifica o e-mail com sucesso.
- **RF e RN cobertos:** RF-CON-04 | RN-CON-11 | RNF-SEG-14.
- **Nível do teste:** ponta a ponta da API.

### TC-CON-05 — Autenticação via BFF com cookie `__Host-` seguro e redirecionamento por papel
- **Objetivo:** verificar atributos do cookie de sessão, ausência de token no navegador e destino correto para cada papel.
- **Pré-condições:** contas ativas de Cliente, Administrador e Operador Logístico.
- **Passos:**
  1. Entrar como Cliente pelo navegador e inspecionar `Set-Cookie`, `document.cookie`, `localStorage`, `sessionStorage` e HTML.
  2. Repetir o acesso com Administrador e Operador Logístico.
- **Resultado esperado:** o `Set-Cookie` contém prefixo `__Host-`, `HttpOnly`, `Secure`, `SameSite=Lax`, `Path=/` e nenhum `Domain`; zero tokens acessíveis no navegador; Cliente vai à loja/página de origem, Administrador ao painel e Operador Logístico à fila de Pedidos.
- **RF e RN cobertos:** RF-CON-05 | RN-CON-01, RN-CON-06 | RNF-SEG-09, RNF-SEG-11.
- **Nível do teste:** Playwright.

### TC-CON-06 — Bloqueio de 15 minutos após 5 tentativas de entrada erradas
- **Objetivo:** verificar o bloqueio temporário por e-mail após 5 falhas em 15 minutos.
- **Pré-condições:** conta ativa de Cliente.
- **Passos:**
  1. Enviar 5 tentativas de entrada com senha errada para o mesmo e-mail em menos de 15 minutos.
  2. Enviar a 6ª tentativa com a senha correta imediatamente depois.
  3. Avançar o relógio controlado em 16 minutos e enviar tentativa com a senha correta.
- **Resultado esperado:** a 6ª tentativa é bloqueada (`429`) sem confirmar existência da conta; após 15 minutos de bloqueio, a entrada com a senha correta é aceita.
- **RF e RN cobertos:** RF-CON-06 | RN-CON-10, RN-CON-13 | RNF-SEG-14.
- **Nível do teste:** ponta a ponta da API.

### TC-CON-07 — Renovação rotativa do token, janela de tolerância de 10 s e detecção de reuso
- **Objetivo:** verificar rotação transparente do token de renovação, tolerância de 10 s para renovação concorrente (D-48) e revogação integral da sessão ao reapresentar token já trocado fora dessa janela.
- **Pré-condições:** sessão aberta com token de renovação R1 (hash SHA-256 salvo no banco).
- **Passos:**
  1. Avançar o relógio em 16 minutos (JWT de acesso vencido) e acionar renovação com R1, obtendo R2.
  2. Reapresentar R1 dentro de 5 segundos da troca (simulando duas abas concorrentes).
  3. Avançar o relógio em 15 segundos (fora da janela de 10 s) e reapresentar R1 novamente.
  4. Tentar usar o token R2 e o JWT de acesso emitido no passo 1 depois do passo 3.
- **Resultado esperado:** passo 1 emite novo JWT e R2; passo 2 devolve o mesmo par novo sem revogar a sessão (D-48); passo 3 responde `401` e revoga toda a família de sessão; passo 4 responde `401` na hora (D-49), exigindo novo acesso.
- **RF e RN cobertos:** RF-CON-07 | RN-CON-09 | RNF-SEG-09, RNF-SEG-10.
- **Nível do teste:** ponta a ponta da API.

### TC-CON-08 — Primeiro acesso de conta interna com senha temporária
- **Objetivo:** verificar bloqueio de navegação até a troca obrigatória de senha e validação de 12 caracteres mínimos para contas internas.
- **Pré-condições:** Operador Logístico recém-criado pelo Administrador com senha temporária.
- **Passos:**
  1. Entrar com a senha temporária e tentar navegar diretamente para a fila de Pedidos.
  2. Tentar definir nova senha com 11 caracteres.
  3. Definir nova senha válida com 12 caracteres sem informar senha atual.
- **Resultado esperado:** passo 1 redireciona/bloqueia mantendo o Operador na tela de troca obrigatória; passo 2 recusa a senha de 11 caracteres; passo 3 salva a nova senha e libera o acesso à fila de Pedidos.
- **RF e RN cobertos:** RF-CON-08 | RN-CON-03, RN-CON-05 | RNF-SEG-08.
- **Nível do teste:** Playwright.

### TC-CON-09 — Recuperação de senha: prazo de 30 min, limite de 3 envios, invalidação de links abertos e encerramento de sessões
- **Objetivo:** verificar envio de link de recuperação, limite de 3 pedidos em 15 minutos, expiração em 30 minutos, uso único, invalidação dos demais links abertos (D-47) e revogação imediata de todas as sessões (D-41, D-49).
- **Pré-condições:** Cliente com 2 sessões ativas em dispositivos distintos.
- **Passos:**
  1. Solicitar recuperação de senha 4 vezes seguidas em 1 minuto para o mesmo e-mail (recebendo tokens T1, T2 e T3).
  2. Tentar usar um token com 31 minutos (relógio controlado).
  3. Redefinir a senha com o último token válido (T3) e tentar reutilizar T3 e também T2 (outro link ainda dentro dos 30 min).
  4. Fazer chamadas autenticadas usando as 2 sessões anteriores.
- **Resultado esperado:** passo 1 retorna resposta genérica nas 4 vezes, mas envia no máximo 3 e-mails no Mailpit; passo 2 recusa o token vencido; passo 3 atualiza o hash e recusa tanto o reuso de T3 quanto o uso de T2 (D-47); passo 4 retorna `401` na hora em ambas as sessões anteriores (D-41, D-49).
- **RF e RN cobertos:** RF-CON-09 | RN-CON-03, RN-CON-09, RN-CON-12, RN-CON-13 | RNF-SEG-09, RNF-SEG-10, RNF-SEG-13.
- **Nível do teste:** ponta a ponta da API.

### TC-CON-10 — Logout revogando sessão na API e apagando cookie no BFF sob falha
- **Objetivo:** verificar revogação da sessão no banco ao sair e remoção do cookie no BFF mesmo quando a API não responde.
- **Pré-condições:** Usuário autenticado no BFF com sessão ativa na API.
- **Passos:**
  1. Acionar "Sair" com a API acessível e tentar reusar o token de renovação antigo.
  2. Abrir nova sessão, simular falha/timeout da API no endpoint de logout e acionar "Sair" no BFF.
- **Resultado esperado:** no passo 1, a sessão é revogada no banco (reuso responde `401`) e o cookie é removido; no passo 2, o BFF remove o cookie mesmo com erro na API e redireciona à página inicial.
- **RF e RN cobertos:** RF-CON-10 | RN-CON-09 | RNF-SEG-10.
- **Nível do teste:** ponta a ponta da API.

### TC-CON-11 — Endereços de Entrega: ViaCEP, fallback manual, limite de 5, promoção do padrão e imutabilidade de Pedidos
- **Objetivo:** verificar cadastro com ViaCEP, preenchimento manual em timeout (> 3 s), limite de 5 Endereços, troca automática do padrão na exclusão e preservação de Pedidos antigos.
- **Pré-condições:** Cliente autenticado com 1 Pedido já criado usando o Endereço E1 (padrão).
- **Passos:**
  1. Cadastrar Endereço E2 com ViaCEP simulado fora do ar (timeout > 3 s), preenchendo os campos manualmente.
  2. Cadastrar mais 3 Endereços (total 5) e tentar cadastrar um 6º.
  3. Excluir o Endereço E1 (padrão) e consultar qual Endereço virou padrão e qual Endereço consta no Pedido antigo.
- **Resultado esperado:** passo 1 salva E2 manualmente sem erro; passo 2 recusa o 6º Endereço; passo 3 exclui E1, promove o Endereço mais recente a padrão e mantém o Endereço gravado no Pedido antigo inalterado.
- **RF e RN cobertos:** RF-CON-11 | RN-FRT-05, RN-FRT-06, RN-PED-02, RN-CON-08 | RNF-CON-10.
- **Nível do teste:** ponta a ponta da API.

### TC-CON-12 — Alteração de dados pessoais e troca de senha em "Minha conta"
- **Objetivo:** verificar atualização de nome e telefone, imutabilidade de e-mail/CPF nessa tela e validação da senha atual mantendo a sessão atual e revogando imediatamente as demais (D-41, D-49).
- **Pré-condições:** Cliente com 2 sessões ativas (S1 e S2).
- **Passos:**
  1. Enviar `PATCH` alterando nome e telefone; depois tentar alterar `email` e `cpf` na mesma rota.
  2. Tentar trocar a senha informando senha atual incorreta.
  3. Trocar a senha em `PUT /v1/conta/senha` informando senha atual correta e nova senha válida pela sessão S1; testar em seguida as sessões S1 e S2.
- **Resultado esperado:** passo 1 atualiza nome e telefone e recusa alteração de e-mail/CPF; passo 2 recusa a troca contabilizando falha (RN-CON-10); passo 3 atualiza o hash, mantém a sessão S1 ativa (`200` em chamadas subsequentes) e revoga imediatamente a sessão S2 (retornando `401`, D-41, D-49).
- **RF e RN cobertos:** RF-CON-12 | RN-CON-03, RN-CON-09, RN-CON-10 | RNF-SEG-09, RNF-SEG-10.
- **Nível do teste:** ponta a ponta da API.

---

## TC-PED: Criação e acompanhamento do Pedido

### TC-PED-01 — Cálculo unitário de centavos, arredondamento *half-even*, parcelas e ordem do total
- **Objetivo:** validar o domínio puro de preços sem ponto flutuante, arredondamento *half-even*, divisão de parcelas sem perda de centavos e a ordem de cálculo de RN-PRC-10.
- **Pré-condições:** suíte unitária sem banco de dados.
- **Passos:**
  1. Calcular 10% de R$ 0,25 e 10% de R$ 0,35.
  2. Dividir R$ 100,00 em 3 parcelas e executar 1.000 divisões aleatórias.
  3. Executar 12 cenários de referência combinando Promoção, Cupom fixo, Cupom percentual com teto, Cupom não acumulável e limite de Frete grátis (R$ 299,00 vs R$ 299,01).
- **Resultado esperado:** 10% de R$ 0,25 = R$ 0,02; 10% de R$ 0,35 = R$ 0,04; R$ 100,00 em 3x = R$ 33,34 + R$ 33,33 + R$ 33,33; soma das parcelas igual ao total em 100% dos 1.000 casos; todos os 12 cenários de referência batem centavo a centavo com RN-PRC-10 e RN-FRT-04.
- **RF e RN cobertos:** RF-PED-02, RF-PED-03 | RN-PRC-03 a RN-PRC-12, RN-FRT-04, RN-PAG-02 | RNF-ADQ-01, RNF-ADQ-02, RNF-ADQ-03, RNF-MAN-08.
- **Nível do teste:** unitário.

### TC-PED-02 — Bloqueios prévios: e-mail não verificado e limite de 3 Pedidos em Aguardando Pagamento
- **Objetivo:** verificar bloqueio de compra para Cliente sem e-mail verificado e recusa do 4º Pedido pendente de pagamento.
- **Pré-condições:** Cliente A com e-mail não verificado; Cliente B com e-mail verificado e 3 Pedidos em `Aguardando Pagamento`.
- **Passos:**
  1. Tentar criar Pedido autenticado como Cliente A.
  2. Tentar criar o 4º Pedido autenticado como Cliente B e consultar o Estoque dos itens.
- **Resultado esperado:** passo 1 é recusado indicando necessidade de verificar o e-mail; passo 2 é recusado listando os 3 Pedidos pendentes, sem criar Pedido e sem gerar nenhuma Movimentação de Estoque.
- **RF e RN cobertos:** RF-PED-01, RF-PED-04 | RN-PED-01, RN-PED-04, RN-CON-04, RN-EST-03 | RNF-SEG-06.
- **Nível do teste:** ponta a ponta da API.

### TC-PED-03 — Criação atômica do Pedido, recálculo no servidor, snapshot imutável e rollback em falha
- **Objetivo:** verificar que o Pedido congela os valores calculados no servidor, reserva Estoque, consome Cupom, grava Histórico, esvazia o Carrinho e desfaz tudo se algum passo falhar.
- **Pré-condições:** Cliente verificado com Endereço de Entrega, Carrinho com 2 Produtos e Cupom válido.
- **Passos:**
  1. Confirmar Pedido enviando requisição válida e conferir Pedido criado, Movimentações de Estoque, uso de Cupom, Histórico e Carrinho.
  2. Alterar preço do Produto e editar o Endereço de Entrega; consultar o Pedido criado.
  3. Repetir a criação injetando falha controlada após a Reserva de Estoque (antes de gravar o outbox).
- **Resultado esperado:** passo 1 cria o Pedido em `Aguardando Pagamento` com Prazo de Pagamento definido, gera Movimentações de Reserva, consome o Cupom e esvazia o Carrinho; passo 2 mantém os valores e o Endereço congelados no Pedido; passo 3 desfaz integralmente a transação (zero Pedido, zero Movimentação e zero uso de Cupom).
- **RF e RN cobertos:** RF-PED-02, RF-PED-03 | RN-PED-02, RN-PED-03, RN-PED-05, RN-PED-08, RN-PED-09, RN-PRC-13, RN-EST-01, RN-EST-03, RN-PAG-01, RN-PAG-03 | RNF-CON-04, RNF-SEG-04.
- **Nível do teste:** ponta a ponta da API.

### TC-PED-04 — Divergência entre revisão e confirmação (`409` sem reservar Estoque)
- **Objetivo:** verificar que mudanças de preço, Promoção, Cupom, Frete ou Estoque entre a revisão e a confirmação impedem a criação do Pedido e devolvem os valores atualizados.
- **Pré-condições:** Cliente abriu a tela de revisão com Produto A (R$ 500,00, Estoque 2) e Produto B (R$ 100,00, Estoque 5).
- **Passos:**
  1. Antes de confirmar, o Administrador altera o preço de A para R$ 550,00.
  2. O Cliente confirma o Pedido enviando os totais da revisão anterior.
  3. Repetir o cenário reduzindo o Estoque de A para 0 antes da confirmação.
- **Resultado esperado:** em ambos os casos a API responde `409` em Problem Details informando o que mudou e os novos valores/quantidades disponíveis; nenhum Pedido é criado e nenhuma unidade de B é reservada.
- **RF e RN cobertos:** RF-PED-05 | RN-PED-06, RN-EST-03, RN-PRC-13 | RNF-INT-04.
- **Nível do teste:** ponta a ponta da API.

### TC-PED-05 — Concorrência de Estoque e prevenção de *deadlock* em múltiplos Produtos
- **Objetivo:** comprovar zero sobrevenda sob concorrência real no PostgreSQL e ausência de *deadlock* com Produtos em ordens inversas.
- **Pré-condições:** Produto P1 com Estoque 1; Produtos P2 e P3 com Estoque 200; 10 Clientes verificados.
- **Passos:**
  1. Disparar 10 requisições simultâneas de criação de Pedido para 1 unidade de P1 (chaves de idempotência distintas).
  2. Repetir o passo 1 em 100 rodadas (ou verificar o invariante após cada rodada).
  3. Disparar 50 pares de Pedidos simultâneos contendo `[P2, P3]` e `[P3, P2]`.
- **Resultado esperado:** no passo 1, exatamente 1 Pedido é criado, 9 recebem `409`, Estoque final de P1 é 0 e a soma das Movimentações de Estoque é igual a 0; nunca há Estoque negativo; no passo 3, todos os pares concluem sem *deadlock* e sem resposta `5xx`.
- **RF e RN cobertos:** RF-PED-03, RF-PED-05 | RN-EST-01, RN-EST-03 | RNF-CON-01, RNF-CON-02, RNF-CON-03, RNF-SEG-05.
- **Nível do teste:** ponta a ponta da API.

### TC-PED-06 — Concorrência de Cupom (limite total e um uso por Cliente) e devolução após cancelamento
- **Objetivo:** comprovar que o limite total de usos e a regra de "um uso por Cliente" resistem a requisições simultâneas e que o cancelamento devolve o uso.
- **Pré-condições:** Cupom `LIMITADO1` com limite total de 1 uso; Cupom `UNICO` com "um uso por Cliente"; 10 Clientes verificados com Estoque suficiente.
- **Passos:**
  1. Disparar 10 criações simultâneas de Pedido por 10 Clientes usando `LIMITADO1`.
  2. Disparar 5 criações simultâneas de Pedido pelo mesmo Cliente usando `UNICO`.
  3. Cancelar o Pedido aprovado no passo 2 e criar um novo Pedido com o mesmo Cliente usando `UNICO`.
- **Resultado esperado:** no passo 1, exatamente 1 Pedido usa `LIMITADO1` e 9 são recusados; no passo 2, exatamente 1 Pedido usa `UNICO` e 4 são recusados pelo índice único parcial; no passo 3, após o cancelamento devolver o uso, o novo Pedido com `UNICO` é aceito.
- **RF e RN cobertos:** RF-PED-03, RF-CAN-01 | RN-PRC-07, RN-PRC-14 | RNF-SEG-05.
- **Nível do teste:** ponta a ponta da API.

### TC-PED-07 — Idempotência (ADR-0007 — Situações 1 e 2): chave ausente e repetição com mesmo corpo
- **Objetivo:** validar o comportamento de `Idempotency-Key` ausente (`400`) e repetição após término com mesmo corpo em criação de Pedido e Pagamento (ADR-0007; o Estorno não tem endpoint próprio e sua idempotência é testada em `TC-PAG-06` e `TC-CAN-03`).
- **Pré-condições:** Cliente verificado pronto para criar Pedido; Produto com Estoque 5.
- **Passos:**
  1. Enviar `POST` de criação de Pedido sem o cabeçalho `Idempotency-Key`.
  2. Enviar `POST` de criação de Pedido com `Idempotency-Key: K1` e aguardar `201`.
  3. Reenviar exatamente o mesmo `POST` com `Idempotency-Key: K1` e mesmo corpo.
  4. Repetir os passos 1 a 3 no endpoint de criar Pagamento.
- **Resultado esperado:** sem cabeçalho, a API responde `400` em Problem Details; na repetição com mesma chave e mesmo corpo, a API devolve exatamente o mesmo status e corpo gravados da primeira chamada, existindo apenas 1 Pedido, 1 conjunto de Reservas de Estoque e 1 Pagamento.
- **RF e RN cobertos:** RF-PED-06 | RN-PED-07 | RNF-CON-05.
- **Nível do teste:** ponta a ponta da API.

### TC-PED-08 — Idempotência (ADR-0007 — Situações 3 e 4): mesma chave com corpo diferente e chamada simultânea
- **Objetivo:** validar conflito de corpo (`422`) e concorrência enquanto a primeira requisição está em andamento (`409`).
- **Pré-condições:** Cliente verificado com 2 Produtos disponíveis no catálogo.
- **Passos:**
  1. Enviar criação de Pedido com `Idempotency-Key: K2` e quantidade 1; aguardar conclusão.
  2. Reenviar com `Idempotency-Key: K2` alterando a quantidade para 2 (hash do corpo diferente).
  3. Disparar duas requisições simultâneas com `Idempotency-Key: K3` e mesmo corpo (segurando a transação da primeira durante o processamento).
- **Resultado esperado:** passo 2 responde `422` em Problem Details sem criar segundo Pedido; no passo 3, a primeira conclui normalmente e a segunda, chegada enquanto a primeira rodava, recebe `409` em Problem Details sem duplicar o efeito.
- **RF e RN cobertos:** RF-PED-06 | RN-PED-07, RN-CAN-03 | RNF-CON-05.
- **Nível do teste:** ponta a ponta da API.

### TC-PED-09 — Acompanhamento de Pedido, comprovante, ações por Status e SSE com reconexão
- **Objetivo:** verificar listagem em "Meus Pedidos", exibição de detalhes e comprovante imprimível, ações condicionadas ao Status e atualização em tempo real via SSE com `Last-Event-ID`.
- **Pré-condições:** Cliente autenticado com Pedidos em diferentes Status (`Pago`, `Enviado`, `Cancelado`).
- **Passos:**
  1. Abrir "Meus Pedidos" e verificar ordenação (mais novo para mais antigo).
  2. Abrir um Pedido `Pago`, verificar comprovante e simular queda temporária da conexão SSE enquanto o Operador Logístico altera o Status para `Em Separação`.
  3. Abrir um Pedido `Enviado` e um `Cancelado`.
- **Resultado esperado:** após reconectar enviando `Last-Event-ID`, a página atualiza o Status e o Histórico para `Em Separação` sem recarregar e sem duplicar a entrada na linha do tempo; o Pedido `Enviado` exibe Transportadora, Código de Rastreio e política de 7 dias; o `Cancelado` exibe motivo e situação do Estorno.
- **RF e RN cobertos:** RF-PED-07, RF-PED-08 | RN-CON-08, RN-PED-02, RN-PED-08, RN-PED-09, RN-PED-10, RN-CAN-05 | RNF-DES-04, RNF-CON-06.
- **Nível do teste:** Playwright.

### TC-PED-10 — Fluxo crítico Playwright 1: compra completa com PIX até confirmação em tempo real
- **Objetivo:** validar de ponta a ponta no navegador o fluxo crítico de compra com PIX (D-38), incluindo acessibilidade axe e atualização em tempo real sem recarregar.
- **Pré-condições:** Cliente com e-mail verificado e Endereço de Entrega cadastrado; Produto ativo com Estoque 5; stack completa no ar (Next BFF, API, PostgreSQL, gateway simulado).
- **Passos:**
  1. Buscar o Produto, abrir sua página, calcular Frete por CEP e adicionar 1 unidade ao Carrinho.
  2. Seguir para a finalização, escolher Endereço, selecionar PIX, revisar todos os valores e confirmar o Pedido.
  3. Na tela de Pagamento PIX, conferir QR Code, copia e cola e contador regressivo; acionar o gatilho do gateway simulado para enviar webhook de aprovação.
  4. Executar auditoria axe nas telas visitadas.
- **Resultado esperado:** o Estoque reduz de 5 para 4 na confirmação; sem recarregar a página, o SSE atualiza a tela para "Pagamento aprovado" em ≤ 2 s e direciona ao comprovante do Pedido `Pago`; o sino de Notificações do Cliente e dos Operadores Logísticos incrementa; zero violações WCAG 2.2 AA no axe.
- **RF e RN cobertos:** RF-CAT-01, RF-CAT-06, RF-CAR-01, RF-PED-02, RF-PED-03, RF-PED-08, RF-PAG-01, RF-SIS-03, RF-SIS-07 | RN-PED-02, RN-PED-05, RN-PED-08, RN-PED-10, RN-EST-03, RN-PAG-01, RN-PAG-03, RN-PAG-06, RN-NOT-01, RN-NOT-02 | RNF-DES-04, RNF-INT-01, RNF-MAN-05.
- **Nível do teste:** Playwright.

### TC-PED-11 — Fluxo crítico Playwright 4: disputa pela última unidade no navegador
- **Objetivo:** validar de ponta a ponta no navegador o fluxo crítico de dois Clientes disputando a última unidade em Estoque (D-38).
- **Pré-condições:** Produto ativo com Estoque 1; dois Clientes verificados (C1 e C2) autenticados em dois contextos independentes do Playwright, ambos na tela de revisão para 1 unidade desse Produto.
- **Passos:**
  1. Acionar o botão de confirmar Pedido simultaneamente nos dois navegadores.
  2. Inspecionar a tela resultante de C1, a tela de C2 e o Estoque final no banco.
- **Resultado esperado:** exatamente um Cliente cria o Pedido e avança para a tela de Pagamento; o outro permanece na revisão recebendo aviso explícito de que o Produto esgotou sem criação de Pedido; Estoque final igual a 0.
- **RF e RN cobertos:** RF-PED-03, RF-PED-05 | RN-EST-01, RN-EST-03, RN-PED-06 | RNF-CON-01, RNF-INT-04, RNF-MAN-05.
- **Nível do teste:** Playwright.

---

## TC-PAG: Pagamento e Estorno

### TC-PAG-01 — Reutilização de PIX pendente, contador baseado no servidor e opção de refazer Carrinho após expiração
- **Objetivo:** verificar que sair e voltar ao Pedido mostra o mesmo PIX sem gerar segundo PIX pendente, que o contador ignora desvio do relógio do navegador e que a expiração oferece refazer o Carrinho.
- **Pré-condições:** Pedido criado com PIX em `Aguardando Pagamento`.
- **Passos:**
  1. Abrir a tela de PIX, anotar o identificador/código copia e cola, sair para "Meus Pedidos" e reabrir o Pagamento PIX com o relógio do navegador adiantado em 10 minutos.
  2. Aguardar/simular o vencimento do Prazo de Pagamento de 30 minutos e a execução do job de expiração.
- **Resultado esperado:** no passo 1, o mesmo QR Code e código copia e cola são reutilizados (apenas 1 Pagamento PIX pendente no banco) e o contador mostra o tempo restante baseado no `expiresAt` da API (erro ≤ 1 s); no passo 2, a tela exibe "Prazo esgotado" e oferece botão para montar o Carrinho novamente com os mesmos itens.
- **RF e RN cobertos:** RF-PAG-01, RF-PAG-02 | RN-PAG-01, RN-PAG-03, RN-PAG-05 | RNF-INT-11.
- **Nível do teste:** Playwright.

### TC-PAG-02 — Pagamento com cartão aprovado e zero persistência de número completo ou CVV
- **Objetivo:** verificar validação Luhn, aprovação síncrona, transição para `Pago` e conformidade com RN-PAG-09 / RNF-SEG-15.
- **Pré-condições:** Pedido em `Aguardando Pagamento` escolhido com cartão de crédito em 3x sem juros.
- **Passos:**
  1. Submeter número de cartão que falha no algoritmo de Luhn (teste no formulário/validação).
  2. Submeter cartão de teste de aprovação do gateway simulado (com CVV conhecido).
  3. Pesquisar o número completo do cartão e o CVV em todas as tabelas do PostgreSQL e nos logs da API e do BFF.
- **Resultado esperado:** passo 1 recusa antes de chamar a API; passo 2 aprova o Pagamento, muda o Pedido para `Pago`, grava Histórico e mostra comprovante; passo 3 encontra apenas a bandeira e os 4 últimos dígitos no banco e zero ocorrências do número completo ou CVV no banco e nos logs.
- **RF e RN cobertos:** RF-PAG-03 | RN-PAG-01, RN-PAG-02, RN-PAG-05, RN-PAG-07, RN-PAG-09, RN-PAG-10, RN-PED-08, RN-PED-09, RN-PED-10 | RNF-INT-12, RNF-SEG-15.
- **Nível do teste:** ponta a ponta da API.

### TC-PAG-03 — Fluxo crítico Playwright 2: cartão recusado e nova tentativa dentro do prazo
- **Objetivo:** validar de ponta a ponta no navegador o fluxo crítico de recusa de cartão seguida de nova tentativa aprovada (outro cartão ou troca para PIX) sem renovar o Prazo de Pagamento (D-38).
- **Pré-condições:** Pedido criado com cartão de crédito em `Aguardando Pagamento`, com Cupom aplicado e Endereço selecionado.
- **Passos:**
  1. Preencher cartão de teste configurado para recusa ("saldo insuficiente") e enviar.
  2. Verificar exibição do motivo, Notificação de recusa, preservação de Endereço, Cupom, parcelas e do Prazo de Pagamento original.
  3. Tentar novo pagamento com cartão de aprovação (e, em segundo cenário, clicar para trocar para PIX) dentro do prazo restante.
- **Resultado esperado:** a primeira tentativa é gravada como recusada, o motivo aparece na tela, a Notificação chega ao sino, Endereço/Cupom/parcelas permanecem intactos e o Prazo de Pagamento não é renovado; a segunda tentativa cria um novo Pagamento, aprova o Pedido para `Pago` e exibe o comprovante.
- **RF e RN cobertos:** RF-PAG-03, RF-PAG-04 | RN-PAG-03, RN-PAG-04, RN-NOT-01 | RNF-MAN-05.
- **Nível do teste:** Playwright.

### TC-PAG-04 — Timeout do gateway em cartão e retentativa idempotente sem Pagamento duplicado
- **Objetivo:** verificar que falha/timeout na comunicação com o gateway leva à retentativa com a mesma `Idempotency-Key` sem gerar dois Pagamentos.
- **Pré-condições:** Pedido em `Aguardando Pagamento` com gateway simulado configurado para falhar na primeira resposta após processar.
- **Passos:**
  1. Enviar tentativa de Pagamento com cartão via BFF.
  2. Observar a repetição automática (ou nova tentativa do Cliente) com a mesma `Idempotency-Key`.
- **Resultado esperado:** existe exatamente 1 Pagamento aprovado no banco e no gateway, sem Pagamento duplicado.
- **RF e RN cobertos:** RF-PAG-05, RF-PED-06 | RN-PAG-05 | RNF-CON-05.
- **Nível do teste:** ponta a ponta da API.

### TC-PAG-05 — Pagamento com boleto: vencimento de 3 dias corridos e proibição de troca de meio
- **Objetivo:** verificar geração de boleto único com prazo de 3 dias corridos, disponibilização em "Meus Pedidos" e bloqueio de troca para PIX ou cartão.
- **Pré-condições:** Pedido criado com boleto em `Aguardando Pagamento`.
- **Passos:**
  1. Consultar o Pedido e o Pagamento boleto gerado (linha digitável, código de barras, PDF e data de vencimento).
  2. Tentar criar um Pagamento PIX ou cartão para esse mesmo Pedido.
  3. Tentar trocar um Pedido criado com cartão para boleto após recusa.
- **Resultado esperado:** passo 1 retorna exatamente 1 boleto com vencimento igual à data de criação + 3 dias corridos; passos 2 e 3 são recusados conforme RN-PAG-04 e RN-PAG-05.
- **RF e RN cobertos:** RF-PAG-06 | RN-PAG-01, RN-PAG-03, RN-PAG-04, RN-PAG-05.
- **Nível do teste:** ponta a ponta da API.

### TC-PAG-06 — Estorno idempotente do valor total, limite estornado e conclusão assíncrona por webhook
- **Objetivo:** verificar que o Estorno devolve o valor total pago pelo mesmo meio, nunca ultrapassa o valor pago, permanece `SOLICITADO` até o webhook `ESTORNO_CONCLUIDO` para todos os meios (D-46) e marca o Pagamento como estornado de forma irreversível.
- **Pré-condições:** Pedido `Pago` (R$ 450,00) via PIX, cartão ou boleto, recém-cancelado.
- **Passos:**
  1. Acionar o pedido de Estorno duas vezes seguidas para o mesmo Pagamento e conferir o estado logo após a resposta do gateway.
  2. Tentar solicitar um Estorno adicional que faria a soma passar de R$ 450,00.
  3. Enviar webhook assinado `ESTORNO_CONCLUIDO` para `POST /v1/webhooks/pagamentos` e verificar o estado do Estorno e do Pagamento.
- **Resultado esperado:** no passo 1, apenas 1 Estorno de R$ 450,00 é criado e permanece `SOLICITADO` até o webhook (D-46); o passo 2 é recusado sem gravar nada; no passo 3, o Estorno fica `CONCLUIDO`, o Pagamento fica `ESTORNADO` (RN-PAG-07) e um evento `ESTORNO_CONCLUIDO` entra no outbox (D-59).
- **RF e RN cobertos:** RF-PAG-07 | RN-CAN-03, RN-PAG-07, RN-PAG-08, RN-NOT-01 | RNF-CON-05, RNF-CON-09.
- **Nível do teste:** ponta a ponta da API.

### TC-PAG-07 — Retentativa automática de Estorno após falha do gateway ou webhook `ESTORNO_FALHOU`
- **Objetivo:** verificar que uma falha do gateway (na chamada ou via webhook `ESTORNO_FALHOU`) não perde o Estorno, aparece no detalhe administrativo (UC-ADM-08) e é reenviada pelo job a cada minuto com `FOR UPDATE SKIP LOCKED` e a mesma chave até o webhook `ESTORNO_CONCLUIDO` (D-46, D-57).
- **Pré-condições:** Pedido `Pago` cancelado enquanto o gateway simulado está configurado para retornar erro (ou enviar webhook `ESTORNO_FALHOU`) na primeira tentativa e confirmar na segunda.
- **Passos:**
  1. Cancelar o Pedido, simular falha do gateway (ou webhook `ESTORNO_FALHOU`) e consultar o detalhe do Pedido no painel do Administrador (`UC-ADM-08`).
  2. Restaurar o gateway, disparar o job de retentativa de Estornos e enviar o webhook assinado `ESTORNO_CONCLUIDO`.
- **Resultado esperado:** no passo 1, o Estorno fica em `FALHOU` e aparece claramente no detalhe do Pedido em `UC-ADM-08` (D-57); no passo 2, o job reenvia usando a mesma chave de idempotência do Estorno (`FOR UPDATE SKIP LOCKED`), o Estorno volta a `SOLICITADO` e, ao chegar `ESTORNO_CONCLUIDO`, passa a `CONCLUIDO` com o Pagamento `ESTORNADO`.
- **RF e RN cobertos:** RF-PAG-08, RF-ADM-11 | RN-CAN-03.
- **Nível do teste:** ponta a ponta da API.

---

## TC-CAN: Cancelamento

### TC-CAN-01 — Fluxo crítico Playwright 3: cancelamento pelo Cliente com Estorno e devolução de Estoque e Cupom
- **Objetivo:** validar de ponta a ponta no navegador o fluxo crítico de cancelamento de Pedido `Pago` ou `Em Separação` pelo Cliente (D-38).
- **Pré-condições:** Cliente autenticado com Pedido `Pago` (contendo 2 unidades de Produto A com Estoque atual 3 e Cupom de uso único aplicado).
- **Passos:**
  1. Abrir o Pedido em "Meus Pedidos", clicar em "Cancelar Pedido" e conferir a mensagem de confirmação com itens e aviso de Estorno.
  2. Confirmar o cancelamento (no máximo 2 cliques a partir da tela do Pedido).
  3. Verificar Status do Pedido, Histórico do Pedido, situação do Estorno, Estoque de A, disponibilidade do Cupom e Notificação.
- **Resultado esperado:** o Pedido passa a `Cancelado` com Histórico gravado; Estoque de A retorna de 3 para 5 por Movimentação de devolução; uso do Cupom é devolvido; Estorno do valor total é solicitado e exibido na tela do Pedido; Cliente recebe Notificação.
- **RF e RN cobertos:** RF-CAN-01, RF-PAG-07 | RN-CAN-01, RN-CAN-03, RN-CAN-06, RN-EST-04, RN-PRC-14, RN-PED-08, RN-PED-09, RN-NOT-01 | RNF-INT-15, RNF-MAN-05.
- **Nível do teste:** Playwright.

### TC-CAN-02 — Bloqueio de cancelamento após Enviado/Entregue e corrida com expedição
- **Objetivo:** verificar que nenhum papel consegue cancelar Pedido `Enviado` ou `Entregue` e que a corrida entre cancelamento e expedição preserva integridade.
- **Pré-condições:** Pedidos P1 (`Enviado`), P2 (`Entregue`) e P3 (`Em Separação`).
- **Passos:**
  1. Tentar cancelar P1 e P2 via API como Cliente e como Administrador.
  2. Abrir P1 na interface do Cliente e verificar botões e textos exibidos.
  3. No Pedido P3, expedir pelo Operador Logístico antes de a confirmação de cancelamento do Cliente executar a transação.
- **Resultado esperado:** passo 1 responde `409` em todas as chamadas sem alterar P1 nem P2; passo 2 não exibe botão de cancelar e mostra a política de arrependimento de 7 dias e aviso de devolução física fora do escopo; passo 3 recusa o cancelamento com `409` mantendo P3 `Enviado`.
- **RF e RN cobertos:** RF-CAN-02 | RN-CAN-05, RN-PED-08 | RNF-ADQ-04.
- **Nível do teste:** ponta a ponta da API.

### TC-CAN-03 — Cancelamento idempotente sobre Pedido já Cancelado
- **Objetivo:** verificar que cancelar um Pedido já `Cancelado` (por clique duplo ou simultaneidade com expiração) não duplica Movimentação de Estoque, devolução de Cupom, Histórico ou Estorno.
- **Pré-condições:** Pedido `Pago` com 2 unidades de Produto A e Cupom aplicado.
- **Passos:**
  1. Disparar duas chamadas de cancelamento para o mesmo Pedido (em paralelo e em sequência).
  2. Consultar `movimentacoes_estoque`, usos do Cupom, `historico_pedido` e `estornos`.
- **Resultado esperado:** ambas retornam o Pedido `Cancelado`; existe exatamente 1 Movimentação de devolução de +2 unidades, 1 devolução de Cupom, 1 entrada de `Cancelado` no Histórico e 1 Estorno.
- **RF e RN cobertos:** RF-CAN-03 | RN-CAN-03, RN-EST-04, RN-PRC-14.
- **Nível do teste:** ponta a ponta da API.

### TC-CAN-04 — Cancelamento pelo Administrador exigindo motivo obrigatório
- **Objetivo:** verificar que o Administrador cancela qualquer Pedido antes de `Enviado`, sendo bloqueado sem motivo e gravando autor e motivo no Histórico.
- **Pré-condições:** Pedido `Em Separação` de um Cliente; Administrador autenticado.
- **Passos:**
  1. Tentar cancelar o Pedido como Administrador com motivo vazio.
  2. Cancelar o Pedido informando motivo `"Avaria confirmada na conferência"`.
- **Resultado esperado:** passo 1 responde `400` sem alterar o Pedido; passo 2 cancela o Pedido, devolve Estoque e Cupom, aciona Estorno e grava o Administrador como autor e o motivo exato no Histórico do Pedido.
- **RF e RN cobertos:** RF-CAN-04 | RN-CAN-01, RN-CAN-02, RN-CAN-03, RN-CAN-06, RN-PED-09.
- **Nível do teste:** ponta a ponta da API.

### TC-CAN-05 — Proibição de cancelamento pelo Operador Logístico
- **Objetivo:** confirmar que o Operador Logístico não pode cancelar Pedidos em nenhum Status.
- **Pré-condições:** Pedido `Pago` e Pedido `Em Separação`; Operador Logístico autenticado.
- **Passos:**
  1. Chamar o endpoint de cancelamento para ambos os Pedidos usando o token do Operador Logístico.
- **Resultado esperado:** ambas as chamadas respondem `403`, e os Pedidos mantêm seus Status inalterados.
- **RF e RN cobertos:** RF-CAN-05 | RN-CAN-04, RN-PED-08 | RNF-ADQ-04, RNF-SEG-02.
- **Nível do teste:** ponta a ponta da API.

---

## TC-AVA: Avaliação

### TC-AVA-01 — Criação de Avaliação exigindo Pedido Entregue e recálculo da nota média
- **Objetivo:** verificar elegibilidade (Pedido `Entregue`), validação de nota e comentário e atualização imediata da nota média.
- **Pré-condições:** Cliente A possui Pedido `Enviado` (não `Entregue`) com Produto P; Cliente B possui Pedido `Entregue` com Produto P.
- **Passos:**
  1. Cliente A tenta criar Avaliação para Produto P.
  2. Cliente B envia Avaliação com nota 6, depois com comentário de 2.001 caracteres.
  3. Cliente B envia Avaliação válida com nota 5 e comentário de 200 caracteres.
- **Resultado esperado:** passo 1 é recusado explicando que só quem recebeu o Produto pode avaliar; passo 2 responde `400`; passo 3 publica a Avaliação imediatamente e atualiza a nota média de P para 5,0.
- **RF e RN cobertos:** RF-AVA-01 | RN-AVA-01, RN-AVA-02, RN-AVA-03, RN-CON-08.
- **Nível do teste:** ponta a ponta da API.

### TC-AVA-02 — Edição da Avaliação única pelo autor sem duplicata
- **Objetivo:** verificar que um Cliente tem no máximo uma Avaliação por Produto (mesmo comprando novamente) e pode editá-la recalculando a nota média.
- **Pré-condições:** Cliente B já avaliou Produto P (nota 5) e possui um segundo Pedido `Entregue` com Produto P.
- **Passos:**
  1. Tentar criar uma segunda Avaliação distinta para o mesmo Produto P.
  2. Editar a Avaliação existente alterando a nota para 3 e o comentário.
- **Resultado esperado:** passo 1 impede duplicata; passo 2 atualiza o registro existente (mantendo apenas 1 Avaliação de B para P) e recalcula a nota média de P para 3,0.
- **RF e RN cobertos:** RF-AVA-02 | RN-AVA-02, RN-AVA-03, RN-CON-08.
- **Nível do teste:** ponta a ponta da API.

### TC-AVA-03 — Moderação de Avaliação pelo Administrador: ocultar com motivo e reexibir
- **Objetivo:** verificar exigência de motivo ao ocultar, exclusão da página pública e da nota média, visibilidade ao autor com motivo e republicação.
- **Pré-condições:** Produto P possui 2 Avaliações visíveis: A1 (Cliente B, nota 1) e A2 (Cliente C, nota 5); nota média atual 3,0.
- **Passos:**
  1. Administrador tenta ocultar A1 com motivo vazio.
  2. Administrador oculta A1 com motivo `"Linguagem ofensiva"`.
  3. Consultar a página pública de P como Visitante e consultar as Avaliações como Cliente B (autor).
  4. Administrador volta a mostrar A1.
- **Resultado esperado:** passo 1 responde `400`; após passo 2, A1 some da página pública e a nota média sobe para 5,0, enquanto Cliente B continua vendo A1 marcada como oculta com o motivo `"Linguagem ofensiva"`; após passo 4, A1 volta à página pública e a nota média retorna a 3,0.
- **RF e RN cobertos:** RF-AVA-03 | RN-AVA-04, RN-AVA-05.
- **Nível do teste:** ponta a ponta da API.

---

## TC-NOT: Notificação

### TC-NOT-01 — Contador do sino em tempo real via SSE e isolamento de Notificações por Usuário
- **Objetivo:** verificar atualização do contador de não lidas em região `aria-live`, entrega exclusiva ao Usuário destinatário e ordenação cronológica inversa.
- **Pré-condições:** Cliente A e Cliente B autenticados em sessões distintas; Cliente A com Pedido `Pago`.
- **Passos:**
  1. Operador Logístico inicia a separação do Pedido de Cliente A.
  2. Observar o sino no navegador de Cliente A e no de Cliente B.
  3. Abrir o sino no navegador de Cliente A.
- **Resultado esperado:** o contador do sino de Cliente A incrementa em ≤ 2 s em região `aria-live` sem recarregar, listando a Notificação no topo como não lida; Cliente B não recebe nenhuma Notificação do Pedido de A.
- **RF e RN cobertos:** RF-NOT-01 | RN-NOT-01, RN-NOT-02, RN-NOT-03, RN-NOT-04 | RNF-DES-04, RNF-INT-07.
- **Nível do teste:** Playwright.

### TC-NOT-02 — Marcar Notificação como lida (com recurso acessível e inacessível) e marcar todas como lidas
- **Objetivo:** verificar marcação individual ao abrir, resiliência quando o recurso relacionado não está acessível e ação de zerar todas as não lidas.
- **Pré-condições:** Usuário possui 3 Notificações não lidas (N1 apontando para Pedido acessível, N2 para recurso inacessível, N3 não lida).
- **Passos:**
  1. Abrir N1 e verificar status de leitura e link retornado.
  2. Abrir N2 e verificar que o texto é exibido sem erro.
  3. Acionar "marcar todas como lidas" e consultar o contador de não lidas.
- **Resultado esperado:** N1 e N2 passam a lidas sem erro mesmo com recurso inacessível em N2; após o passo 3, todas as Notificações do Usuário ficam marcadas como lidas e o contador é 0.
- **RF e RN cobertos:** RF-NOT-02, RF-NOT-03 | RN-NOT-04.
- **Nível do teste:** ponta a ponta da API.

### TC-NOT-03 — Notificação ao Cliente quando o Estorno é concluído via webhook (`D-59`)
- **Objetivo:** verificar que a conclusão de um Estorno pelo webhook `ESTORNO_CONCLUIDO` grava evento no outbox, gera Notificação do tipo `ESTORNO_CONCLUIDO` para o Cliente dono do Pedido e entrega o evento em tempo real via SSE.
- **Pré-condições:** Cliente A autenticado com conexão SSE aberta em `GET /v1/notificacoes/stream` e Pedido `Cancelado` com Estorno em `SOLICITADO`; Cliente B autenticado em sessão distinta.
- **Passos:**
  1. Enviar webhook assinado `ESTORNO_CONCLUIDO` em `POST /v1/webhooks/pagamentos` para o Estorno do Cliente A.
  2. Aguardar a execução do relay do outbox (≤ 2 s) e inspecionar o evento recebido no fluxo SSE e `GET /v1/notificacoes` para o Cliente A e para o Cliente B.
  3. Reenviar o mesmo webhook (`eventoId` repetido) e conferir a quantidade de Notificações criadas.
- **Resultado esperado:** no passo 2, o Cliente A recebe evento SSE com `event: ESTORNO_CONCLUIDO` e uma Notificação não lida com `tipo = ESTORNO_CONCLUIDO` vinculada ao `pedidoId` do Pedido cancelado, enquanto o Cliente B não recebe nenhuma Notificação; no passo 3, a reentrega do webhook não duplica a Notificação.
- **RF e RN cobertos:** RF-PAG-07, RF-SIS-07, RF-NOT-01 | RN-NOT-01, RN-NOT-04, RN-CAN-03 | RNF-DES-04.
- **Nível do teste:** ponta a ponta da API.

---

## TC-ADM: Painel do Administrador

### TC-ADM-01 — Gestão de Categorias e Subcategorias (2 níveis, unicidade entre irmãs e bloqueio de exclusão)
- **Objetivo:** verificar limite de 2 níveis, recusa de nomes duplicados entre Categorias irmãs sem diferenciar maiúsculas de minúsculas (D-65), reordenação e bloqueio de exclusão com Subcategorias ou Produtos (inclusive Desativados).
- **Pré-condições:** Administrador autenticado; Categoria "Informática" com Subcategoria "Notebooks" contendo apenas 1 Produto Desativado e Categoria "Celulares".
- **Passos:**
  1. Tentar criar Subcategoria filha de "Notebooks" (3º nível) e tentar criar outra Categoria chamada "informática" (mesmo nome em minúsculas).
  2. Criar Subcategoria "Acessórios" dentro de "Informática" e outra Subcategoria "Acessórios" dentro de "Celulares"; depois tentar criar "acessórios" novamente dentro de "Informática".
  3. Renomear e alterar a ordem das Categorias e consultar o menu público.
  4. Tentar excluir "Notebooks" (contendo Produto Desativado) e "Informática" (contendo Subcategoria).
  5. Criar Subcategoria vazia "Cabos" e excluí-la.
- **Resultado esperado:** passo 1 recusa 3º nível e nome duplicado; passo 2 aceita "Acessórios" sob Categorias pai diferentes e recusa "acessórios" duplicada sob a mesma Categoria pai (D-65); passo 3 reflete a nova ordem no menu; passo 4 recusa ambas as exclusões informando as contagens; passo 5 exclui "Cabos" com sucesso.
- **RF e RN cobertos:** RF-ADM-01 | RN-CAT-01, RN-CAT-03.
- **Nível do teste:** ponta a ponta da API.

### TC-ADM-02 — Cadastro e edição de Produto com estado inicial desativado e imutabilidade de Pedidos
- **Objetivo:** verificar validação dos campos obrigatórios de Produto, vínculo a uma única Subcategoria, criação desativada com Estoque 0 e isolamento de Pedidos já feitos.
- **Pré-condições:** Administrador autenticado; Subcategoria válida existente; Pedido já realizado com Produto P1 (preço R$ 500,00).
- **Passos:**
  1. Tentar criar Produto sem Subcategoria, com preço 0 ou peso 0.
  2. Criar Produto P2 válido sem informar Estoque Mínimo.
  3. Editar nome e preço de P1 para R$ 650,00 e consultar o Pedido antigo.
- **Resultado esperado:** passo 1 retorna `400` marcando cada erro; passo 2 cria P2 desativado, com Estoque 0 e Estoque Mínimo padrão 5; passo 3 atualiza P1 mantendo R$ 500,00 e nome original no Pedido antigo.
- **RF e RN cobertos:** RF-ADM-02 | RN-CAT-02, RN-CAT-04, RN-CAT-09, RN-PED-02.
- **Nível do teste:** ponta a ponta da API.

### TC-ADM-03 — Upload de imagens de Produto: validação real, limite de 5 MB e 8 imagens, WebP sem EXIF
- **Objetivo:** verificar segurança e regras de upload de imagens de Produto (RN-CAT-05, RN-CAT-06, RNF-SEG-20).
- **Pré-condições:** Administrador autenticado e Produto P criado; Cliente autenticado.
- **Passos:**
  1. Tentar enviar imagem autenticado como Cliente.
  2. Enviar lote contendo: 1 JPEG válido com metadados EXIF/GPS, 1 arquivo SVG renomeado para `.jpg` e 1 PNG de 5 MB + 1 byte.
  3. Enviar mais 7 imagens válidas (total 8) e tentar enviar a 9ª imagem.
- **Resultado esperado:** passo 1 responde `403`; passo 2 recusa o SVG (`400`) e o arquivo > 5 MB (`413`), aceita o JPEG convertendo-o para WebP sem EXIF com nome UUID fora da pasta pública (servido em `/imagens/...`); passo 3 recusa a 9ª imagem.
- **RF e RN cobertos:** RF-ADM-03 | RN-CAT-05, RN-CAT-06 | RNF-DES-07, RNF-SEG-20.
- **Nível do teste:** ponta a ponta da API.

### TC-ADM-04 — Ativação exigindo imagem e desativação preservando histórico sem exclusão física
- **Objetivo:** verificar bloqueio de ativação sem imagem e todos os efeitos da desativação de Produto.
- **Pré-condições:** Produto P1 sem imagens (desativado); Produto P2 ativo presente num Carrinho, numa Lista de Desejos e num Pedido antigo.
- **Passos:**
  1. Tentar ativar P1 sem imagem; enviar 1 imagem e ativar P1.
  2. Desativar P2 e verificar sua presença na busca pública, no Carrinho, na Lista de Desejos e no Pedido antigo.
- **Resultado esperado:** passo 1 bloqueia ativação sem imagem e ativa após envio; passo 2 mantém P2 no banco sem exclusão, remove P2 da busca, marca como indisponível no Carrinho e na Lista de Desejos e mantém P2 intacto no Pedido antigo.
- **RF e RN cobertos:** RF-ADM-04 | RN-CAT-05, RN-CAT-07, RN-CAT-08, RN-CAR-07.
- **Nível do teste:** ponta a ponta da API.

### TC-ADM-05 — Movimentação de Estoque imutável, proteção contra Estoque negativo e Notificação de Estoque Mínimo
- **Objetivo:** verificar entradas e ajustes manuais com motivo obrigatório, imutabilidade do ledger, concorrência com Reserva e Notificação de Estoque Mínimo.
- **Pré-condições:** Produto P com Estoque 8 e Estoque Mínimo 5; Administrador autenticado.
- **Passos:**
  1. Tentar registrar ajuste sem motivo ou com quantidade 0; tentar ajuste de `-10` (deixaria Estoque negativo).
  2. Registrar ajuste de `-3` com motivo `"Avaria"` (Estoque vai de 8 para 5) e depois `-1` (de 5 para 4).
  3. Tentar executar `UPDATE` ou `DELETE` diretamente em `movimentacoes_estoque` e comparar a soma das movimentações com `produtos.estoque`.
- **Resultado esperado:** passo 1 recusa ambos os casos mantendo Estoque 8; passo 2 gera exatamente 1 Notificação aos Administradores na passagem de 8 para 5 (cruzando Estoque Mínimo) e não duplica na passagem de 5 para 4; passo 3 confirma que o banco recusa alteração/exclusão de movimentações e que `estoque == SUM(movimentacoes)`.
- **RF e RN cobertos:** RF-ADM-05 | RN-EST-01, RN-EST-02, RN-EST-05, RN-EST-06, RN-NOT-03 | RNF-CON-03.
- **Nível do teste:** ponta a ponta da API.

### TC-ADM-06 — Gestão de Promoções: preço válido, ausência de sobreposição, encerramento e exclusão
- **Objetivo:** verificar regras de criação, não sobreposição, encerramento antecipado de Promoção vigente e exclusão de Promoção futura.
- **Pré-condições:** Produto P com preço R$ 500,00; Promoção PR1 vigente de dia 1 a dia 10 (R$ 400,00) e Pedido já feito durante PR1.
- **Passos:**
  1. Tentar criar Promoção com preço R$ 500,00 (igual ao preço do Produto) e outra com período de dia 5 a dia 15 (sobreposto a PR1).
  2. Criar Promoção futura PR2 de dia 11 a dia 20 (R$ 420,00) e excluí-la.
  3. Encerrar PR1 antecipadamente e consultar preço atual de P e o Pedido antigo.
- **Resultado esperado:** passo 1 recusa ambos indicando a Promoção em conflito; passo 2 cria e remove PR2; passo 3 altera o fim de PR1 para agora, o preço vigente de P volta a R$ 500,00 e o Pedido antigo mantém R$ 400,00.
- **RF e RN cobertos:** RF-ADM-06 | RN-PRC-01, RN-PRC-02, RN-PRC-03, RN-PED-02.
- **Nível do teste:** ponta a ponta da API.

### TC-ADM-07 — Gestão de Cupons: unicidade, trava após primeiro uso e consulta de usos
- **Objetivo:** verificar unicidade case-insensitive do código, validações de valor/datas, trava de tipo e valor após primeiro uso e desativação.
- **Pré-condições:** Administrador autenticado; Cupom `PROMO10` (10%, teto R$ 50,00) já utilizado em 1 Pedido.
- **Passos:**
  1. Tentar criar Cupom `promo10`, Cupom percentual com 101% e Cupom com fim anterior ao início.
  2. Tentar alterar tipo e valor de `PROMO10`; em seguida alterar apenas validade e limite total de usos.
  3. Desativar `PROMO10`, consultar seu histórico de usos/devoluções e tentar aplicá-lo em novo Pedido.
- **Resultado esperado:** passo 1 recusa os três casos; passo 2 recusa mudança de tipo/valor (RN-PRC-15) e aceita mudança de validade e limite; passo 3 lista usos e Pedidos vinculados e impede novo uso mantendo o Pedido antigo intacto.
- **RF e RN cobertos:** RF-ADM-07 | RN-PRC-04, RN-PRC-05, RN-PRC-07, RN-PRC-14, RN-PRC-15.
- **Nível do teste:** ponta a ponta da API.

### TC-ADM-08 — Configuração das 10 Regiões de Frete e dos limites da loja
- **Objetivo:** verificar continuidade das faixas de peso (0 g até sem limite superior, sem buracos/sobreposição) e validação de valores positivos nos limites configuráveis.
- **Pré-condições:** Administrador autenticado.
- **Passos:**
  1. Tentar salvar tabela da Região 0 iniciando em 100 g, com buraco entre 1.000 g e 1.500 g, com sobreposição ou com última faixa fechada.
  2. Salvar tabela válida de 0 g a 1.000 g e acima de 1.000 g (sem limite superior).
  3. Tentar salvar valor de Frete grátis = 0 ou limite de unidades por Produto = -1; depois salvar valores positivos válidos.
- **Resultado esperado:** passos 1 e 3 (inválidos) são recusados com `400` indicando as faixas ou campos com problema; passos 2 e 3 (válidos) gravam e passam a valer para novos cálculos sem alterar Pedidos antigos.
- **RF e RN cobertos:** RF-ADM-08 | RN-FRT-01, RN-FRT-02, RN-FRT-04, RN-FRT-07, RN-PED-02, RN-PED-03, RN-PED-04, RN-PAG-02.
- **Nível do teste:** ponta a ponta da API.

### TC-ADM-09 — Criação, reativação e redefinição de senha de contas internas
- **Objetivo:** verificar unicidade de e-mail, geração de senha temporária de exibição única com troca obrigatória e revogação de sessões na redefinição.
- **Pré-condições:** Administrador autenticado; Operador Logístico O1 ativo com sessão aberta.
- **Passos:**
  1. Criar Operador O2 com e-mail novo e tentar criar outro com o mesmo e-mail.
  2. Redefinir a senha de O1 e testar a sessão anterior de O1.
  3. Desativar e depois reativar O2.
- **Resultado esperado:** criação de O2 retorna senha temporária uma única vez com flag de troca obrigatória; e-mail repetido é recusado; redefinição de O1 encerra a sessão anterior (`401`) e gera senha temporária; reativação de O2 gera nova senha temporária.
- **RF e RN cobertos:** RF-ADM-09 | RN-CON-01, RN-CON-03, RN-CON-05, RN-CON-09.
- **Nível do teste:** ponta a ponta da API.

### TC-ADM-10 — Mudança de papel e desativação de conta interna preservando último Administrador ativo
- **Objetivo:** verificar bloqueio de auto-desativação, proteção do último Administrador ativo, ausência de exclusão física e encerramento das sessões.
- **Pré-condições:** apenas 1 Administrador ativo (A1) e 1 Operador Logístico ativo (O1) com sessão aberta.
- **Passos:**
  1. A1 tenta desativar a própria conta e tenta mudar seu próprio papel para Operador Logístico.
  2. A1 cria segundo Administrador A2, altera o papel de O1 para Administrador e desativa A2 (que possui sessão ativa).
  3. Verificar se a sessão de A2 continua válida e se o registro de A2 permanece no banco.
- **Resultado esperado:** passo 1 recusa ambas as tentativas; passo 2 encerra as sessões de O1 e A2; passo 3 confirma `401` na sessão de A2 e que a conta foi apenas desativada, nunca excluída.
- **RF e RN cobertos:** RF-ADM-10 | RN-CON-01, RN-CON-06, RN-CON-07, RN-CON-09 | RNF-SEG-10.
- **Nível do teste:** ponta a ponta da API.

### TC-ADM-11 — Consulta administrativa de Pedidos com filtros e identificação de atrasados
- **Objetivo:** verificar todos os filtros administrativos de Pedidos, sinalização de Ocorrência aberta, cálculo de atraso (> 2 dias úteis) e detalhamento completo.
- **Pré-condições:** Pedidos em vários Status, incluindo 1 Pedido `Pago` há 3 dias úteis com Ocorrência aberta e 2 tentativas de Pagamento (1 recusada e 1 aprovada).
- **Passos:**
  1. Filtrar Pedidos por Status, período, nome/e-mail/CPF do Cliente, número do Pedido e `atrasado=true`.
  2. Abrir o detalhe do Pedido atrasado.
- **Resultado esperado:** o filtro `atrasado=true` retorna o Pedido `Pago` há mais de 2 dias úteis com indicador de Ocorrência aberta; o detalhe exibe itens, valores, Cliente, Endereço de Entrega, ambas as tentativas de Pagamento, Histórico do Pedido, Ocorrência e Estornos (inclusive os com falha, D-57).
- **RF e RN cobertos:** RF-ADM-11 | RN-LOG-06, RN-PED-09.
- **Nível do teste:** ponta a ponta da API.

### TC-ADM-12 — Resolução de Ocorrência pelo Administrador e bloqueio de resolução concorrente
- **Objetivo:** verificar resolução por liberação (com observação) ou cancelamento (com motivo) e garantia de que a Ocorrência só é resolvida uma vez.
- **Pré-condições:** Pedido P1 (`Em Separação`) com Ocorrência O1 aberta; Pedido P2 (`Pago`) com Ocorrência O2 aberta; dois Administradores (A1 e A2).
- **Passos:**
  1. A1 tenta liberar O1 sem observação; em seguida libera O1 com observação `"Estoque conferido"`.
  2. A2 tenta resolver O1 novamente.
  3. A1 resolve O2 escolhendo "cancelar o Pedido" com motivo `"Ruptura física"`.
- **Resultado esperado:** passo 1 recusa sem observação e, com observação, marca O1 resolvida, grava no Histórico e destrava P1; passo 2 recusa exibindo a decisão já tomada por A1; passo 3 resolve O2 e cancela P2 com devolução de Estoque/Cupom e Estorno.
- **RF e RN cobertos:** RF-ADM-12 | RN-LOG-02, RN-LOG-03, RN-LOG-04, RN-CAN-02, RN-PED-09.
- **Nível do teste:** ponta a ponta da API.

### TC-ADM-13 — Indicadores do painel administrativo e proteção contra divisão por zero
- **Objetivo:** verificar exatidão dos indicadores do painel (com e sem Pedidos pagos no período).
- **Pré-condições:** cenário 1 sem nenhum Pedido pago no mês; cenário 2 com 2 Pedidos pagos de R$ 300,00 e R$ 500,00, 1 Estorno de R$ 200,00, 1 Produto no Estoque Mínimo, 1 Pedido atrasado e 1 Ocorrência aberta.
- **Passos:**
  1. Consultar o painel no cenário 1.
  2. Consultar o painel no cenário 2.
- **Resultado esperado:** no cenário 1, receita e ticket médio exibem R$ 0,00 sem erro; no cenário 2, receita líquida = R$ 600,00, contagem por Status correta, ticket médio calculado corretamente, Produto no Estoque Mínimo listado, 1 atrasado e 1 Ocorrência aberta.
- **RF e RN cobertos:** RF-ADM-13 | RN-LOG-06, RN-EST-06.
- **Nível do teste:** ponta a ponta da API.

### TC-ADM-14 — Trilha de auditoria nas operações de escrita do painel administrativo
- **Objetivo:** verificar gravação de autor, data, entidade, valor anterior e valor novo em alterações administrativas.
- **Pré-condições:** Administrador autenticado e Produto P ativo.
- **Passos:**
  1. Alterar o preço de P, criar uma Promoção, desativar um Cupom e mudar o papel de uma conta interna.
  2. Consultar a trilha de auditoria.
- **Resultado esperado:** cada uma das 4 ações gerou registro de auditoria contendo ID do Administrador autor, timestamp UTC, entidade/ID afetado, estado anterior e estado novo.
- **RF e RN cobertos:** RF-ADM-14 | RN-CON-01 | RNF-SEG-22.
- **Nível do teste:** ponta a ponta da API.

---

## TC-LOG: Logística

### TC-LOG-01 — Fila de separação ordenada, destaque de atrasados e chegada em tempo real via SSE
- **Objetivo:** verificar ordenação FIFO da fila de Pedidos `Pago`, destaque de atrasados (> 2 dias úteis), marcação de Ocorrência e atualização SSE sem recarregar.
- **Pré-condições:** Operador Logístico autenticado na tela da fila; 1 Pedido `Pago` há 3 dias úteis (atrasado) e 1 Pedido `Pago` há 1 hora com Ocorrência aberta.
- **Passos:**
  1. Abrir a fila de separação e verificar a ordem e os marcadores visuais.
  2. Aprovar um novo Pagamento PIX via webhook enquanto a tela está aberta.
- **Resultado esperado:** o Pedido mais antigo aparece primeiro com destaque de atrasado; o Pedido com Ocorrência aparece marcado e sem botão "Iniciar separação"; o novo Pedido `Pago` surge na fila em ≤ 2 s via SSE e o sino do Operador incrementa.
- **RF e RN cobertos:** RF-LOG-01 | RN-LOG-03, RN-LOG-06, RN-NOT-02 | RNF-DES-04.
- **Nível do teste:** Playwright.

### TC-LOG-02 — Iniciar separação com bloqueio por Ocorrência e concorrência (`409`)
- **Objetivo:** verificar transição `Pago` → `Em Separação`, bloqueio quando há Ocorrência aberta e resposta `409` em corrida entre dois Operadores ou com cancelamento.
- **Pré-condições:** Pedidos P1 (`Pago`, sem Ocorrência) e P2 (`Pago`, com Ocorrência aberta); Operadores Logísticos O1 e O2.
- **Passos:**
  1. O1 tenta iniciar separação de P2.
  2. O1 e O2 disparam simultaneamente "Iniciar separação" em P1.
- **Resultado esperado:** passo 1 é recusado com `409` mantendo P2 `Pago`; no passo 2, exatamente um Operador move P1 para `Em Separação` gravando seu nome no Histórico e evento no outbox, e o outro recebe `409` visualizando quem assumiu.
- **RF e RN cobertos:** RF-LOG-02 | RN-PED-08, RN-PED-09, RN-LOG-03, RN-NOT-01 | RNF-ADQ-04.
- **Nível do teste:** ponta a ponta da API.

### TC-LOG-03 — Registrar Ocorrência sem mudar Status, trava de avanço e limite de uma aberta
- **Objetivo:** verificar registro de Ocorrência em `Pago`/`Em Separação`, preservação do Status, bloqueio de segunda Ocorrência aberta, bloqueio de avanço e Notificação aos Administradores.
- **Pré-condições:** Pedido P1 `Em Separação`; Pedido P2 `Enviado`; Operador Logístico autenticado.
- **Passos:**
  1. Tentar registrar Ocorrência em P2 (`Enviado`) e em P1 com descrição vazia.
  2. Registrar Ocorrência em P1 com tipo `avaria` e descrição `"Caixa violada"`.
  3. Tentar registrar segunda Ocorrência em P1 e tentar expedir P1.
- **Resultado esperado:** passo 1 é recusado; passo 2 grava a Ocorrência aberta mantendo P1 em `Em Separação` e gera evento no outbox para notificar os Administradores; passo 3 recusa segunda Ocorrência e impede expedição até resolução pelo Administrador.
- **RF e RN cobertos:** RF-LOG-03 | RN-LOG-02, RN-LOG-03, RN-LOG-04, RN-CAN-04, RN-NOT-03.
- **Nível do teste:** ponta a ponta da API.

### TC-LOG-04 — Expedir Pedido com Transportadora fixa, Código de Rastreio e corrida com cancelamento
- **Objetivo:** verificar transição `Em Separação` → `Enviado` exigindo Transportadora da lista fixa e Código de Rastreio, e resposta `409` se Pedido for cancelado ou estiver em outro Status.
- **Pré-condições:** Pedido P1 `Pago`; Pedido P2 `Em Separação` sem Ocorrência; Pedido P3 `Em Separação` cancelado pelo Cliente antes do envio.
- **Passos:**
  1. Tentar expedir P1 (`Pago`).
  2. Tentar expedir P2 com Transportadora fora da lista fixa ou com Código de Rastreio vazio.
  3. Expedir P2 com Transportadora `Correios` e código `BR123456789BR`.
  4. Tentar expedir P3 (já `Cancelado`).
- **Resultado esperado:** passo 1 e passo 4 respondem `409`; passo 2 responde `400`; passo 3 grava Transportadora e Código de Rastreio (imutáveis após `Enviado`, D-62), muda P2 para `Enviado`, grava Histórico e dispara Notificação ao Cliente com o rastreio.
- **RF e RN cobertos:** RF-LOG-04 | RN-PED-08, RN-PED-09, RN-LOG-01, RN-LOG-03, RN-EST-04, RN-NOT-01 | RNF-ADQ-04.
- **Nível do teste:** ponta a ponta da API.

### TC-LOG-05 — Confirmar entrega manual (Status final) e idempotência de confirmação dupla
- **Objetivo:** verificar transição `Enviado` → `Entregue`, liberação de Avaliação, caráter final do Status e ausência de duplicidade em confirmação repetida.
- **Pré-condições:** Pedido P1 `Enviado`; dois Operadores Logísticos (O1 e O2).
- **Passos:**
  1. O1 confirma a entrega de P1.
  2. O2 confirma a entrega de P1 imediatamente depois.
  3. Tentar qualquer nova transição de Status a partir de `Entregue`.
- **Resultado esperado:** passo 1 muda P1 para `Entregue`, grava 1 entrada no Histórico e 1 evento no outbox liberando Avaliação ao Cliente; passo 2 retorna P1 `Entregue` sem duplicar Histórico nem Notificação; passo 3 é recusado (`409`).
- **RF e RN cobertos:** RF-LOG-05 | RN-PED-08, RN-PED-09, RN-LOG-05, RN-AVA-01, RN-CAN-05, RN-NOT-01 | RNF-ADQ-04.
- **Nível do teste:** ponta a ponta da API.

---

## TC-SIS: Processos automáticos

### TC-SIS-01 — Webhook: assinatura HMAC-SHA256 inválida e timestamp fora da janela de 5 minutos
- **Objetivo:** verificar rejeição imediata de webhooks com assinatura inválida (`401`) ou timestamp antigo (`400`) sem nenhuma escrita no banco.
- **Pré-condições:** Pedido em `Aguardando Pagamento` com Pagamento PIX pendente.
- **Passos:**
  1. Enviar webhook de aprovação com assinatura HMAC adulterada sobre o corpo bruto.
  2. Enviar webhook com assinatura válida mas timestamp de 10 minutos atrás.
  3. Consultar tabela de eventos recebidos, Pagamento e Pedido.
- **Resultado esperado:** passo 1 responde `401`; passo 2 responde `400`; nenhum evento foi gravado e o Pagamento/Pedido continuam inalterados.
- **RF e RN cobertos:** RF-SIS-01 | RN-PAG-06 | RNF-SEG-16.
- **Nível do teste:** ponta a ponta da API.

### TC-SIS-02 — Webhook: evento repetido entregue várias vezes em paralelo e em sequência
- **Objetivo:** verificar deduplicação transacional por `UNIQUE(provedor, evento_id)` com resposta `200` e efeito único.
- **Pré-condições:** Pedido em `Aguardando Pagamento` com Pagamento PIX pendente.
- **Passos:**
  1. Enviar o mesmo webhook válido (`evento_id = EVT-001`) 5 vezes em paralelo e mais 1 vez em seguida.
  2. Consultar tabela de eventos recebidos, `historico_pedido` e `outbox_eventos`.
- **Resultado esperado:** todas as 6 chamadas respondem `200`; existe exatamente 1 registro de `EVT-001`, 1 transição do Pedido para `Pago`, 1 entrada no Histórico do Pedido e 1 evento no outbox.
- **RF e RN cobertos:** RF-SIS-02 | RN-PAG-06 | RNF-CON-07, RNF-SEG-16.
- **Nível do teste:** ponta a ponta da API.

### TC-SIS-03 — Webhook: evento fora de ordem e evento com valor divergente
- **Objetivo:** verificar que um Pagamento aprovado ou estornado nunca volta para pendente e que divergência de valor impede aprovação.
- **Pré-condições:** Pagamento PG1 já aprovado (Pedido `Pago`); Pagamento PG2 pendente no valor de R$ 200,00 (Pedido `Aguardando Pagamento`).
- **Passos:**
  1. Enviar webhook válido com novo `evento_id` informando status `pendente` para PG1.
  2. Enviar webhook válido de aprovação para PG2 informando valor de R$ 100,00 (diferente de R$ 200,00).
- **Resultado esperado:** passo 1 responde `200` e PG1 continua `aprovado`; passo 2 grava o evento como recebido, responde `200`, registra o erro nos logs com `correlationId`, mantém PG2 pendente e o Pedido em `Aguardando Pagamento`.
- **RF e RN cobertos:** RF-SIS-02 | RN-PAG-06, RN-PAG-07 | RNF-CON-07.
- **Nível do teste:** ponta a ponta da API.

### TC-SIS-04 — Webhook de aprovação de PIX e boleto mudando Pedido para Pago
- **Objetivo:** verificar o caminho completo de confirmação assíncrona de PIX e boleto até a gravação no outbox.
- **Pré-condições:** Pedido P1 com PIX pendente e Pedido P2 com boleto pendente, ambos em `Aguardando Pagamento`.
- **Passos:**
  1. Enviar webhooks válidos de aprovação com valor exato para P1 e P2.
- **Resultado esperado:** ambos respondem `200`; Pagamentos passam a `aprovado`; Pedidos passam a `Pago`; Histórico registra autor `Sistema`; eventos são gravados no outbox na mesma transação para notificar Clientes e Operadores Logísticos.
- **RF e RN cobertos:** RF-SIS-03 | RN-PAG-06, RN-PAG-07, RN-PED-08, RN-PED-09, RN-NOT-01, RN-NOT-02.
- **Nível do teste:** ponta a ponta da API.

### TC-SIS-05 — Webhook de recusa ou expiração de PIX ou boleto
- **Objetivo:** verificar que recusa/expiração assíncrona marca o Pagamento como recusado, mantém o Pedido em `Aguardando Pagamento` e notifica o Cliente.
- **Pré-condições:** Pedido em `Aguardando Pagamento` dentro do Prazo de Pagamento com Pagamento PIX pendente.
- **Passos:**
  1. Enviar webhook válido de recusa/expiração do PIX.
- **Resultado esperado:** o Pagamento muda para `recusado`, o Pedido permanece em `Aguardando Pagamento` permitindo nova tentativa dentro do prazo (RN-PAG-04) e o outbox recebe evento de Notificação de Pagamento recusado para o Cliente.
- **RF e RN cobertos:** RF-SIS-04 | RN-PAG-04, RN-NOT-01.
- **Nível do teste:** ponta a ponta da API.

### TC-SIS-06 — Webhook de aprovação tardia após cancelamento ou após outro Pagamento aprovado
- **Objetivo:** verificar que um Pedido `Cancelado` nunca volta a `Pago` e que aprovação tardia ou duplicada aciona Estorno integral automaticamente.
- **Pré-condições:** Pedido P1 já `Cancelado` por expiração; Pedido P2 já `Pago` por outro Pagamento.
- **Passos:**
  1. Enviar webhook válido de aprovação do Pagamento original de P1.
  2. Enviar webhook válido de aprovação de um segundo Pagamento associado a P2.
- **Resultado esperado:** P1 permanece `Cancelado` e P2 permanece `Pago` sem duplicação de Histórico; ambos os Pagamentos ficam `aprovado` e geram Estorno pendente do valor total (RF-PAG-07).
- **RF e RN cobertos:** RF-SIS-05, RF-PAG-07 | RN-PAG-08, RN-CAN-03 | RNF-CON-09.
- **Nível do teste:** ponta a ponta da API.

### TC-SIS-07 — Expiração do Prazo de Pagamento com duas instâncias da API simultâneas
- **Objetivo:** comprovar que 2 processos da API executando o job de expiração ao mesmo tempo com `FOR UPDATE SKIP LOCKED` cancelam cada Pedido vencido exatamente uma vez em até 1 minuto, devolvendo Estoque e Cupom.
- **Pré-condições:** 100 Pedidos em `Aguardando Pagamento` com Prazo de Pagamento vencido (PIX > 30 min e boleto > 3 dias), contendo itens com Estoque reservado e Cupons aplicados, além de 1 Pedido que passou a `Pago` antes da execução.
- **Passos:**
  1. Iniciar o job de expiração simultaneamente em 2 instâncias da API apontando para o mesmo PostgreSQL.
  2. Aguardar a conclusão de todos os lotes (≤ 1 min).
  3. Verificar Status dos 101 Pedidos, contagem de Movimentações de devolução, devoluções de Cupom, Pagamentos expirados e eventos no outbox.
- **Resultado esperado:** exatamente os 100 Pedidos vencidos ficam `Cancelado` (o Pedido `Pago` permanece intacto), cada item tem exatamente 1 Movimentação de devolução (sem duplicação), todos os Cupons usados são devolvidos, Pagamentos pendentes ficam `expirado` e 100 eventos de cancelamento entram no outbox em ≤ 1 min.
- **RF e RN cobertos:** RF-SIS-06 | RN-PAG-03, RN-CAN-06, RN-EST-04, RN-PRC-14, RN-PED-08, RN-PED-09, RN-NOT-01 | RNF-CON-08, RNF-DES-05, RNF-FLX-05.
- **Nível do teste:** ponta a ponta da API.

### TC-SIS-08 — Publicação do outbox, tolerância a queda da API e entrega at-least-once por `Last-Event-ID`
- **Objetivo:** verificar criação única de Notificações por papel com `SKIP LOCKED` (lotes de até 50 a cada 1 s, D-60), resiliência após queda da API entre `COMMIT` e SSE e reenvio de eventos publicados nas últimas 24 horas via `Last-Event-ID` (D-45).
- **Pré-condições:** eventos no `outbox_eventos` de: Pedido `Pago`, Pagamento recusado, Estorno concluído (D-59), Ocorrência aberta e Produto no Estoque Mínimo; 2 instâncias rodando o relay para validar a proteção de `SKIP LOCKED` (D-43).
- **Passos:**
  1. Executar o relay simultaneamente nas 2 instâncias.
  2. Simular queda da API logo após gravar um novo evento no outbox (antes do envio SSE), reiniciar a API e reconectar cliente SSE enviando `Last-Event-ID` do penúltimo evento.
- **Resultado esperado:** no passo 1, cada evento é marcado publicado uma única vez e gera exatamente 1 Notificação por destinatário correto (Cliente, Operadores Logísticos ativos ou Administradores ativos); no passo 2, o evento gravado antes da queda é publicado e entregue ao reconectar com `Last-Event-ID` dentro da retenção de 24 horas (D-45).
- **RF e RN cobertos:** RF-SIS-07 | RN-NOT-01, RN-NOT-02, RN-NOT-03, RN-NOT-04, RN-EST-06 | RNF-CON-06, RNF-FLX-05.
- **Nível do teste:** ponta a ponta da API.

---

## TC-LEG: Obrigações legais e LGPD

### TC-LEG-01 — Identificação da loja no rodapé e página de contato estática
- **Objetivo:** verificar presença dos dados obrigatórios do Decreto 7.962/2013 art. 2º e da página de contato estática (D-40).
- **Pré-condições:** aplicação web em execução.
- **Passos:**
  1. Abrir home, listagem de Categoria e página de Produto.
  2. Clicar no link de contato/institucional no rodapé.
- **Resultado esperado:** todas as páginas exibem no rodapé razão social, CNPJ (fictícios), endereço físico e eletrônico; a página de contato exibe e-mail, telefone, horário de atendimento e textos legais, sem formulário de atendimento.
- **RF e RN cobertos:** RF-LEG-01 | RN-LEG-01.
- **Nível do teste:** Playwright.

### TC-LEG-02 — Exibição legal de preço à vista, parcelamento, garantia legal e arrependimento
- **Objetivo:** verificar conformidade visual e textual com Lei 10.962/2004, Decreto 5.903/2006 e CDC arts. 26 e 49.
- **Pré-condições:** Produto ativo com parcelamento em até 12x sem juros e garantia contratual de 12 meses; Pedido `Entregue` do Cliente.
- **Passos:**
  1. Inspecionar a página do Produto e a tela de revisão do Pedido (idioma `pt-BR`, moeda `BRL`).
  2. Abrir o Pedido `Entregue` em "Meus Pedidos".
- **Resultado esperado:** o preço à vista aparece em destaque no formato `R$ X.XXX,XX`, nunca apenas em parcelas; o parcelamento exibe número de parcelas, valor de cada parcela e total; a página do Produto exibe garantia legal de 90 dias e contratual de 12 meses; o Pedido `Entregue` exibe a política de arrependimento de 7 dias.
- **RF e RN cobertos:** RF-LEG-02 | RN-LEG-02, RN-LEG-03, RN-CAT-09, RN-PAG-10 | RNF-ADQ-05.
- **Nível do teste:** Playwright.

### TC-LEG-03 — Exportação LGPD de dados pessoais em JSON, limite de 24 horas e guarda apenas da mais recente
- **Objetivo:** verificar exigência de senha, geração imediata do JSON completo do titular sem credenciais, trava de nova geração em 24 horas e substituição da exportação anterior após 24 horas (D-66).
- **Pré-condições:** Cliente autenticado com Endereço de Entrega, Pedido, Avaliação, Lista de Desejos e registro de consentimento.
- **Passos:**
  1. Solicitar exportação com senha incorreta.
  2. Solicitar exportação com senha correta e inspecionar o JSON retornado.
  3. Solicitar nova exportação 1 hora depois.
  4. Avançar o relógio controlado em 25 horas, solicitar nova exportação e consultar `exportacoes_dados`.
- **Resultado esperado:** passo 1 recusa (`401`/`403`); passo 2 retorna JSON contendo apenas os dados do próprio Cliente (conta, Endereços, Pedidos, Avaliações, Lista de Desejos e consentimentos) com zero ocorrências de senha, hash ou tokens; passo 3 não gera novo arquivo e oferece o download do arquivo anterior; passo 4 gera nova exportação e mantém apenas a mais recente no banco (D-66).
- **RF e RN cobertos:** RF-LEG-03 | RN-LEG-04, RN-LEG-07, RN-CON-08 | RNF-SEG-18.
- **Nível do teste:** ponta a ponta da API.

### TC-LEG-04 — Exclusão de conta LGPD: bloqueio por Pedidos ativos, anonimização e retenção por 5 anos
- **Objetivo:** verificar bloqueio quando há Pedido não finalizado e execução completa da anonimização (incluindo exclusão da exportação de dados, D-66) preservando Pedidos fiscais por 5 anos.
- **Pré-condições:** Cliente A com 1 Pedido `Em Separação`; Cliente B com 1 Pedido `Entregue`, 1 Avaliação publicada, Carrinho, Lista de Desejos, Notificações e 1 exportação de dados salva.
- **Passos:**
  1. Cliente A solicita exclusão da conta com senha correta.
  2. Cliente B solicita exclusão da conta com senha incorreta; depois confirma com senha correta.
  3. Tentar entrar com o e-mail antigo de Cliente B; consultar a página do Produto avaliado por B; consultar o Pedido antigo de B autenticado como Administrador; cadastrar novo Cliente usando o mesmo e-mail e CPF antigos de B.
- **Resultado esperado:** passo 1 bloqueia listando o Pedido `Em Separação`; passo 2 recusa senha errada e, com senha correta, anonimiza nome, e-mail, CPF, telefone e Endereços salvos de B, apaga Carrinho, Lista de Desejos, Notificações, consentimentos e exportações de dados (D-66), e revoga todas as sessões; passo 3 recusa acesso antigo de B, exibe a Avaliação de B como de `"Cliente"`, mantém o Pedido e seu Endereço gravado consultáveis pelo Administrador e permite novo cadastro com e-mail/CPF liberados.
- **RF e RN cobertos:** RF-LEG-04 | RN-LEG-05, RN-LEG-07, RN-LEG-08, RN-CON-06, RN-CON-09 | RNF-SEG-18.
- **Nível do teste:** ponta a ponta da API.

### TC-LEG-05 — Consentimento de marketing desmarcado por padrão, registro auditável e retirada
- **Objetivo:** verificar ausência de pré-marcação (RNF-INT-15), gravação de data/hora/versão no aceite e retirada a qualquer momento sem excluir a conta.
- **Pré-condições:** formulário de cadastro aberto e Cliente autenticado em "Privacidade".
- **Passos:**
  1. Abrir a página de cadastro e conferir o estado inicial da caixa de consentimento de marketing.
  2. Cadastrar-se marcando o consentimento e conferir o registro gravado (data, hora, versão do texto).
  3. Acessar "Privacidade", retirar o consentimento de marketing e verificar que a conta continua ativa e o Cliente sai de qualquer lista de marketing.
- **Resultado esperado:** no passo 1, a caixa inicia desmarcada; no passo 2, o aceite é gravado com timestamp e versão; no passo 3, a retirada grava novo registro com timestamp/versão, o Cliente permanece ativo e fora das comunicações de marketing.
- **RF e RN cobertos:** RF-LEG-05 | RN-LEG-06 | RNF-INT-15, RNF-SEG-17.
- **Nível do teste:** Playwright.

---

## TC-SEG: Segurança transversal e contrato

### TC-SEG-01 — BOLA/IDOR: isolamento de recursos entre Clientes (`RNF-SEG-01`)
- **Objetivo:** comprovar que nenhum Cliente consegue ler ou modificar recursos pertencentes a outro Cliente.
- **Pré-condições:** Clientes A e B autenticados; Cliente B possui Pedido, Endereço de Entrega, item no Carrinho, item na Lista de Desejos, Avaliação e exportação LGPD.
- **Passos:**
  1. Autenticado como Cliente A, executar `GET`, `PATCH` e `DELETE` informando os identificadores do Pedido, Endereço de Entrega, Carrinho, Lista de Desejos, Avaliação e exportação do Cliente B.
  2. Consultar todos os recursos do Cliente B após as tentativas.
- **Resultado esperado:** 100% das chamadas respondem `403` ou `404` sem revelar a existência do recurso, e nenhum dado do Cliente B sofre alteração.
- **RF e RN cobertos:** RF-CON-13 | RN-CON-08 | RNF-SEG-01.
- **Nível do teste:** ponta a ponta da API.

### TC-SEG-02 — Mass assignment: recusa de campos fora do esquema (`RNF-SEG-03`)
- **Objetivo:** comprovar que campos extras não declarados no esquema OpenAPI são recusados e nunca alteram o banco de dados.
- **Pré-condições:** Visitante, Cliente e Administrador autenticados.
- **Passos:**
  1. Enviar `papel: "ADMINISTRADOR"` no cadastro de Cliente.
  2. Enviar `precoCentavos: 1` e `descontoCentavos: 99999` na adição ao Carrinho e na criação do Pedido.
  3. Enviar `status: "PAGO"` e `clienteId` de outro Cliente na atualização de Pedido ou Endereço de Entrega.
  4. Enviar `estoque: 999` na edição de dados cadastrais de Produto.
- **Resultado esperado:** 100% das chamadas respondem `400` em Problem Details (`additionalProperties: false` / validação estrita), e nenhum campo protegido é alterado no banco de dados.
- **RF e RN cobertos:** RF-CON-01, RF-CAR-01, RF-PED-03, RF-ADM-02 | RN-PRC-13, RN-CON-01 | RNF-SEG-03, RNF-SEG-04.
- **Nível do teste:** ponta a ponta da API.

### TC-SEG-03 — Negação por padrão (RBAC) e matriz completa das 36 transições de Status
- **Objetivo:** comprovar que todas as rotas internas exigem autenticação e papel explícito e que apenas as 7 transições previstas na tabela de RN-PED-08 são aceitas.
- **Pré-condições:** lista completa de rotas internas (Administrador e Operador Logístico) e Pedidos em cada um dos 6 Status.
- **Passos:**
  1. Chamar 100% das rotas de Administrador e de Operador Logístico sem token, com token de Cliente e com token do papel trocado.
  2. Testar os 36 pares `(Status de origem, Status de destino)` para cada papel (Cliente, Administrador, Operador Logístico e Sistema).
- **Resultado esperado:** no passo 1, 100% das chamadas não autorizadas respondem `401` ou `403`; no passo 2, exatamente as 7 transições previstas em RN-PED-08 com seus papéis e pré-condições são aceitas, e todas as demais são recusadas sem modificar o Pedido.
- **RF e RN cobertos:** RF-ADM-01 a RF-ADM-14, RF-LOG-01 a RF-LOG-05, RF-CAN-05 | RN-CON-01, RN-PED-08, RN-CAN-04 | RNF-SEG-02, RNF-ADQ-04.
- **Nível do teste:** ponta a ponta da API.

### TC-SEG-04 — Validação de contrato OpenAPI 3.1, Problem Details (RFC 9457) e paginação
- **Objetivo:** validar aderência das respostas reais da API ao `openapi.yaml`, formato de erro RFC 9457 com `correlationId` e limite de paginação (`size` de 1 a 50).
- **Pré-condições:** `packages/contrato/openapi.yaml` disponível e API em execução em modo `NODE_ENV=production`.
- **Passos:**
  1. Validar o documento `openapi.yaml` contra OpenAPI 3.1 (prefixo `/v1`, `additionalProperties: false` nos corpos de entrada, campos monetários `*Centavos` inteiros).
  2. Validar respostas de sucesso e erro (`400`, `401`, `403`, `404`, `409`, `422`, `500` forçado) contra o esquema do contrato.
  3. Chamar uma rota paginada com `size=51` e com `size=20`.
- **Resultado esperado:** zero violações de esquema; 100% das respostas `4xx`/`5xx` trazem `Content-Type: application/problem+json`, `type`, `title`, `status`, `detail` e `correlationId`, sem *stack trace* nem SQL; `size=51` responde `400` e `size=20` retorna itens mais o total de resultados.
- **RF e RN cobertos:** RF-CAT-01, RF-PED-06, RF-CON-13 | RN-PRC-12 | RNF-ADQ-01, RNF-COM-02, RNF-COM-03, RNF-DES-06, RNF-MAN-01, RNF-MAN-02, RNF-SEG-24.
- **Nível do teste:** contrato.
