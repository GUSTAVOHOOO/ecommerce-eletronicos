# Modelo de dados

Esquema PostgreSQL completo da API: convenções, diagramas ER por área, dicionário de dados e a divisão entre o que o banco garante sozinho e o que depende da aplicação. O ponto de partida foi a seção "Modelo de dados de referência" de [`pesquisa/02-backend-api.md`](pesquisa/02-backend-api.md), mas quem manda são as [regras de negócio](regras-de-negocio.md), as [ADRs](adr/) e as [decisões](decisoes.md). Onde as duas fontes divergem, este documento segue as regras. Os termos seguem o [`GLOSSARY.md`](../GLOSSARY.md).

O esquema é criado por migrações escritas à mão, com o `synchronize` do TypeORM sempre desligado (ADR-0011). Toda restrição listada aqui como "garantida pelo banco" está numa migração e não depende do ORM.

## Sumário

1. [Convenções](#1-convenções)
2. [Diagramas ER](#2-diagramas-er)
3. [Dicionário de dados](#3-dicionário-de-dados)
4. [Operações que dependem do esquema](#4-operações-que-dependem-do-esquema)
5. [Regras garantidas pelo banco × regras garantidas pela aplicação](#5-regras-garantidas-pelo-banco--regras-garantidas-pela-aplicação)

---

## 1. Convenções

### Nomes

- Tabelas e colunas em `snake_case` e em português, com os termos do glossário: `pedidos`, `movimentacoes_estoque`, `prazo_pagamento_em`. Tabelas no plural, colunas no singular.
- Chave estrangeira: `<entidade>_id` (`pedido_id`, `cliente_id`). Quando a coluna aponta para `usuarios` com um papel específico, o nome diz o papel: `cliente_id`, `autor_id`, `aberta_por_id`.
- Instantes terminam em `_em` (`pago_em`, `expira_em`). Dinheiro termina em `_centavos`. Peso termina em `_gramas`.
- Restrições com nome explícito, para que a mensagem de erro do PostgreSQL diga qual regra falhou: `pk_`, `fk_`, `uq_` (único), `ck_` (`CHECK`), `ex_` (`EXCLUDE`) e `ix_` (índice comum), seguidos da tabela e do assunto. Exemplo: `ck_produtos_estoque_nao_negativo`. A API traduz o nome da restrição para o erro Problem Details correspondente.

### Chave primária: `id uuid` versão 7

Toda tabela tem `id uuid PRIMARY KEY DEFAULT uuidv7()`. Escolhemos a versão 7, e não a 4, por três motivos:

1. **Índice.** O UUID v7 começa pelo instante de criação em milissegundos, então cada nova linha entra no fim da árvore B do índice da chave primária. Com o v4, que é aleatório, cada inserção cai numa página qualquer, o que espalha escritas e aumenta o índice. Isso pesa nas tabelas que mais crescem: `movimentacoes_estoque`, `historico_pedido`, `outbox_eventos`, `notificacoes` e `auditoria`.
2. **Paginação.** A paginação por cursor da pesquisa 02 ordena por `(criado_em, id)`. Com o v7, a ordem do `id` acompanha a de `criado_em`, e o desempate fica estável.
3. **Sem custo de segurança relevante.** O v7 revela o instante de criação, que a loja já mostra (data do Pedido, data da Avaliação). Nenhuma autorização depende de o `id` ser difícil de adivinhar: o dono de cada recurso é conferido em toda consulta (RN-CON-08).

Duas coisas continuam aleatórias e não são chaves primárias: os tokens de sessão, de verificação e de recuperação, guardados só como hash SHA-256 (ADR-0010), e a `Idempotency-Key`, que é um UUID v4 gerado pelo BFF (ADR-0007). O Docker Compose usa PostgreSQL 18 (`postgres:18`), com `DEFAULT uuidv7()` nativo nas migrações (D-29, D-64).

**Exceção:** `pedidos.numero` é um `bigint` sequencial, mostrado ao Cliente e usado na busca do Administrador (UC-ADM-08). Ele não substitui o `id`, que continua sendo a chave usada nas rotas e nas chaves estrangeiras.

### Datas e horas

- Todo instante é `timestamptz`, gravado em UTC (D-37). A conexão da API usa `SET TIME ZONE 'UTC'`, e a conversão para `America/Sao_Paulo` acontece só na exibição, no front.
- As tabelas que mudam têm `criado_em timestamptz NOT NULL DEFAULT now()` e `atualizado_em timestamptz NOT NULL DEFAULT now()`. O `atualizado_em` é mantido por um gatilho `BEFORE UPDATE` (`definir_atualizado_em()`), e não pelo TypeORM, porque várias escritas críticas são SQL direto pelo `QueryRunner` (ADR-0011) e passariam por fora do `@UpdateDateColumn`.
- As tabelas só de inserção (`movimentacoes_estoque`, `historico_pedido`, `itens_pedido`, `auditoria`, `webhook_eventos_processados`, `idempotency_keys`) têm só `criado_em`. As tabelas de token e de Notificação também não têm `atualizado_em`: a única mudança que sofrem é registrada numa coluna própria (`usado_em`, `revogado_em`, `lida_em`).

### Dinheiro

Todo valor em dinheiro é `bigint` em centavos de real, com sufixo `_centavos` (pesquisa 02). Nenhuma coluna usa `numeric`, `real`, `double precision` ou `money`, e nenhum cálculo usa ponto flutuante ([convenções das regras](regras-de-negocio.md)). O arredondamento *half-even* e a distribuição da diferença de centavos (RN-PRC-12) são feitos pela API, que grava o resultado já em centavos inteiros. Os valores têm `CHECK` de sinal: preços maiores que zero (RN-CAT-04, RN-PRC-01) e descontos e Frete maiores ou iguais a zero.

A única coluna `numeric` é `produtos.nota_media`, que é uma média de notas e não um valor em dinheiro.

### Valores enumerados: `text` com `CHECK`

Os valores fixos (papel, Status do Pedido, forma de pagamento, tipo de Movimentação etc.) são `text` com `CHECK (coluna IN (...))`, em maiúsculas com sublinhado: `AGUARDANDO_PAGAMENTO`, `CARTAO_CREDITO`. Quando a mesma lista aparece em mais de uma tabela, ela vira um `DOMAIN`, para não repetir o `CHECK`.

Descartamos o tipo `ENUM` do PostgreSQL porque:

- um valor de `ENUM` não pode ser removido nem renomeado sem recriar o tipo, e as migrações são escritas à mão (ADR-0011). Trocar um `CHECK` é um `DROP CONSTRAINT` e um `ADD CONSTRAINT` na mesma migração;
- o valor novo de um `ALTER TYPE ... ADD VALUE` não pode ser usado na mesma transação que o criou, o que complica migrações que acrescentam um valor e já gravam linhas com ele;
- o `text` chega ao TypeORM e ao contrato OpenAPI (ADR-0001) como string, sem mapeamento de tipo próprio. A lista do `CHECK` é a mesma do `enum` do `openapi.yaml`.

```sql
CREATE DOMAIN papel_usuario AS text
  CHECK (VALUE IN ('CLIENTE', 'ADMINISTRADOR', 'OPERADOR_LOGISTICO'));

CREATE DOMAIN status_pedido AS text
  CHECK (VALUE IN ('AGUARDANDO_PAGAMENTO', 'PAGO', 'EM_SEPARACAO',
                   'ENVIADO', 'ENTREGUE', 'CANCELADO'));

CREATE DOMAIN forma_pagamento AS text
  CHECK (VALUE IN ('PIX', 'CARTAO_CREDITO', 'BOLETO'));

CREATE DOMAIN uf AS char(2)
  CHECK (VALUE IN ('AC','AL','AP','AM','BA','CE','DF','ES','GO','MA','MT','MS','MG',
                   'PA','PB','PR','PE','PI','RJ','RN','RS','RO','RR','SC','SP','SE','TO'));

CREATE DOMAIN cep AS char(8) CHECK (VALUE ~ '^[0-9]{8}$');
```

### Exclusão lógica e exclusão física

O padrão é a exclusão física, e a lógica aparece só onde uma regra pede que o registro continue existindo.

| Tabela | Como "remove" | Por quê |
|---|---|---|
| `produtos` | `ativo = false` (Produto Desativado). Nunca `DELETE`. | RN-CAT-07: o Produto continua nos Pedidos antigos. |
| `usuarios` | `ativo = false` (desativação) ou anonimização com `anonimizado_em`. Nunca `DELETE`. | RN-CON-06, RN-LEG-05. |
| `cupons` | `ativo = false`. Nunca `DELETE`. | UC-ADM-05 *a: o Cupom continua valendo nos Pedidos já feitos. |
| `avaliacoes` | `oculta = true`, com motivo. Nunca `DELETE`. | RN-AVA-04, UC-ADM-10. |
| `movimentacoes_estoque`, `historico_pedido`, `itens_pedido`, `auditoria` | Nem `UPDATE` nem `DELETE`: um gatilho recusa os dois. | RN-EST-02, RN-PED-02, RN-PED-09. |
| `pedidos`, `pagamentos`, `estornos` | Nunca `DELETE`. Guardados por 5 anos. | RN-LEG-05. |
| `usos_cupom` | Devolução registrada em `devolvido_em`. | RN-PRC-14, RN-PRC-15. |
| `webhook_eventos_processados` | Só inserção, com gatilho que protege o registro contra alterações e exclusões. | ADR-0008, RN-PAG-06. |
| `categorias` | `DELETE`, recusado pela chave estrangeira se houver Subcategoria ou Produto. | RN-CAT-03. |
| `promocoes` | `DELETE` só da Promoção que ainda não começou. A vigente é encerrada mudando `fim_em`. | UC-ADM-04, extensões 2a e 2b. |
| `enderecos_entrega` | `DELETE`. O Pedido guarda a própria cópia do endereço. | RN-FRT-06, RN-PED-02. |
| `carrinhos`, `itens_carrinho`, `itens_lista_desejos` | `DELETE`. | RN-CAR-03, UC-CAR-01, UC-CAR-02. |
| `idempotency_keys`, tokens, `tentativas_login` | `DELETE` por job de limpeza depois do prazo. | ADR-0007, ADR-0010. |

O papel de banco usado pela API tem `DELETE` revogado nas tabelas com exclusão lógica, retenção permanente do registro ou guarda legal.

### Chaves estrangeiras

Toda chave estrangeira é `ON DELETE RESTRICT` (o padrão), exceto `itens_carrinho.carrinho_id`, que é `ON DELETE CASCADE` porque o item não existe sem o Carrinho, e `notificacoes.evento_id`, que é `ON DELETE SET NULL` para que a limpeza do outbox não apague Notificações. Como Produtos, Usuários e Pedidos nunca são apagados, as chaves estrangeiras que apontam para eles nunca quebram, nem depois da anonimização da LGPD (seção [4.4](#44-anonimização-da-conta-lgpd)).

Algumas chaves estrangeiras são compostas e servem para o banco garantir uma regra que envolve duas tabelas:

- `produtos (categoria_id, categoria_nivel) → categorias (id, nivel)`: o Produto só aponta para uma Subcategoria (RN-CAT-02).
- `categorias (categoria_pai_id, nivel_pai) → categorias (id, nivel)`: uma Subcategoria só fica dentro de uma Categoria de primeiro nível (RN-CAT-01).
- `pagamentos (pedido_id, valor_centavos) → pedidos (id, total_centavos)`: todo Pagamento é do total do Pedido.
- `estornos (pagamento_id, valor_centavos) → pagamentos (id, valor_centavos)`: o Estorno é do valor total pago (RN-CAN-03).

### Linhas que nunca mudam

```sql
CREATE FUNCTION impedir_alteracao() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'A tabela % só aceita inserções', TG_TABLE_NAME
    USING ERRCODE = 'restrict_violation';
END $$;

-- Aplicado a movimentacoes_estoque, historico_pedido, itens_pedido e auditoria:
CREATE TRIGGER tg_movimentacoes_estoque_imutavel
  BEFORE UPDATE OR DELETE ON movimentacoes_estoque
  FOR EACH ROW EXECUTE FUNCTION impedir_alteracao();
```

Além do gatilho, o papel de banco usado pela API não recebe `UPDATE` nem `DELETE` nessas quatro tabelas. O gatilho cobre o caso de alguém rodar SQL com outro papel.

### Extensões e funções de apoio

```sql
CREATE EXTENSION IF NOT EXISTS citext;      -- e-mail e código de Cupom sem diferenciar maiúsculas
CREATE EXTENSION IF NOT EXISTS unaccent;    -- busca sem diferenciar acentos (D-20)
CREATE EXTENSION IF NOT EXISTS pg_trgm;     -- tolerância a erro de digitação (D-20)
CREATE EXTENSION IF NOT EXISTS btree_gist;  -- igualdade de uuid dentro de EXCLUDE USING gist

-- Configuração de busca em português que ignora acentos.
CREATE TEXT SEARCH CONFIGURATION portugues_sem_acento (COPY = pg_catalog.portuguese);
ALTER TEXT SEARCH CONFIGURATION portugues_sem_acento
  ALTER MAPPING FOR hword, hword_part, word WITH unaccent, portuguese_stem;

-- unaccent() não é IMMUTABLE e por isso não pode entrar num índice.
-- Este invólucro fixa o dicionário e pode.
CREATE FUNCTION f_unaccent(text) RETURNS text
  LANGUAGE sql IMMUTABLE PARALLEL SAFE STRICT
  RETURN public.unaccent('public.unaccent'::regdictionary, $1);

CREATE FUNCTION definir_atualizado_em() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  NEW.atualizado_em := now();
  RETURN NEW;
END $$;
```

---

## 2. Diagramas ER

O esquema está dividido em nove áreas. Em cada diagrama, as tabelas de outras áreas aparecem só com a chave primária, para mostrar a ligação. As colunas `criado_em` e `atualizado_em` foram omitidas quando não têm papel na regra. O dicionário completo está na [seção 3](#3-dicionário-de-dados).

Leitura das cardinalidades: `||` é exatamente um, `o|` é zero ou um, `o{` é zero ou muitos e `|{` é um ou muitos.

### 2.1 Contas e sessões

```mermaid
erDiagram
    usuarios ||--o{ tokens_renovacao : "abre sessões"
    usuarios ||--o{ tokens_verificacao_email : "recebe"
    usuarios ||--o{ tokens_recuperacao_senha : "recebe"
    usuarios |o--o{ usuarios : "cria conta interna"
    tokens_renovacao |o--o| tokens_renovacao : "substituído por"

    usuarios {
        uuid id PK
        papel_usuario papel "CLIENTE, ADMINISTRADOR ou OPERADOR_LOGISTICO"
        varchar nome
        citext email UK "nulo só depois da anonimização"
        text senha_hash "Argon2id"
        char cpf UK "só Cliente"
        varchar telefone "só Cliente"
        timestamptz email_verificado_em
        boolean consentimento_marketing
        boolean troca_senha_obrigatoria
        boolean ativo
        uuid criado_por_id FK
        timestamptz anonimizado_em
    }
    tokens_renovacao {
        uuid id PK
        uuid usuario_id FK
        uuid sessao_id "família de rotação"
        bytea token_hash UK "SHA-256"
        timestamptz expira_em
        timestamptz usado_em
        uuid substituido_por_id FK
        timestamptz revogado_em
    }
    tokens_verificacao_email {
        uuid id PK
        uuid usuario_id FK
        bytea token_hash UK
        timestamptz expira_em "24 h"
        timestamptz usado_em
        timestamptz invalidado_em
    }
    tokens_recuperacao_senha {
        uuid id PK
        uuid usuario_id FK
        bytea token_hash UK
        timestamptz expira_em "30 min"
        timestamptz usado_em
        timestamptz invalidado_em
    }
    tentativas_login {
        uuid id PK
        citext email UK "sem FK, de propósito"
        smallint falhas
        timestamptz janela_inicio_em
        timestamptz bloqueado_ate
    }
```

`tentativas_login` não se liga a `usuarios`: ela guarda o e-mail digitado, exista ou não a conta, para que o bloqueio funcione igual nos dois casos (RN-CON-10, RN-CON-13).

### 2.2 Catálogo

```mermaid
erDiagram
    categorias |o--o{ categorias : "tem Subcategorias"
    categorias ||--o{ produtos : "Subcategoria de"
    produtos ||--o{ especificacoes_produto : "descrito por"
    produtos ||--o{ imagens_produto : "ilustrado por"
    produtos ||--o{ avaliacoes : "recebe"
    usuarios ||--o{ avaliacoes : "Cliente escreve"

    categorias {
        uuid id PK
        uuid categoria_pai_id FK "nulo no primeiro nível"
        smallint nivel "1 ou 2"
        smallint nivel_pai "1 ou nulo"
        varchar nome
        varchar slug
        integer ordem
    }
    produtos {
        uuid id PK
        uuid categoria_id FK "sempre Subcategoria"
        smallint categoria_nivel "sempre 2"
        varchar nome
        varchar slug UK
        varchar marca
        text descricao
        bigint preco_centavos "maior que 0"
        integer peso_gramas "maior que 0"
        integer estoque "maior ou igual a 0"
        integer estoque_minimo "padrão 5"
        smallint garantia_contratual_meses
        boolean ativo
        numeric nota_media
        integer total_avaliacoes
        tsvector busca_vetor "gerada"
    }
    especificacoes_produto {
        uuid id PK
        uuid produto_id FK
        varchar nome
        varchar valor
        smallint ordem
    }
    imagens_produto {
        uuid id PK
        uuid produto_id FK
        varchar arquivo UK "UUID.webp"
        smallint ordem "1 a 8"
        boolean principal
    }
    avaliacoes {
        uuid id PK
        uuid cliente_id FK
        uuid produto_id FK
        smallint nota "1 a 5"
        text comentario "até 2.000 caracteres"
        boolean oculta
        varchar motivo_ocultacao
        uuid ocultada_por_id FK
    }
    usuarios {
        uuid id PK
    }
```

### 2.3 Preço e Cupom

```mermaid
erDiagram
    produtos ||--o{ promocoes : "tem"
    cupons ||--o{ usos_cupom : "é usado em"
    usuarios ||--o{ usos_cupom : "Cliente usa"
    pedidos ||--o| usos_cupom : "aplica no máximo um"
    usuarios ||--o{ cupons : "Administrador cria"

    promocoes {
        uuid id PK
        uuid produto_id FK
        bigint preco_promocional_centavos
        timestamptz inicio_em
        timestamptz fim_em "EXCLUDE sem sobreposição"
        uuid criado_por_id FK
    }
    cupons {
        uuid id PK
        citext codigo UK
        text tipo "VALOR_FIXO ou PERCENTUAL"
        bigint valor_centavos "só VALOR_FIXO"
        smallint percentual "1 a 100"
        bigint teto_desconto_centavos "só PERCENTUAL"
        timestamptz valido_de
        timestamptz valido_ate
        integer limite_usos
        integer usos "nunca passa do limite"
        bigint valor_minimo_pedido_centavos
        boolean um_uso_por_cliente
        boolean acumula_com_promocao
        boolean ativo
    }
    usos_cupom {
        uuid id PK
        uuid cupom_id FK
        uuid cliente_id FK
        uuid pedido_id FK,UK
        boolean exclusivo_por_cliente
        bigint desconto_centavos
        timestamptz devolvido_em
    }
    produtos {
        uuid id PK
    }
    pedidos {
        uuid id PK
    }
    usuarios {
        uuid id PK
    }
```

### 2.4 Carrinho e Lista de Desejos

```mermaid
erDiagram
    usuarios |o--o| carrinhos : "Cliente tem"
    carrinhos ||--o{ itens_carrinho : "contém"
    produtos ||--o{ itens_carrinho : "aparece em"
    usuarios ||--o{ itens_lista_desejos : "Cliente marca"
    produtos ||--o{ itens_lista_desejos : "aparece em"

    carrinhos {
        uuid id PK
        uuid cliente_id FK,UK "nulo no Carrinho do Visitante"
        bytea token_visitante_hash UK "nulo no Carrinho do Cliente"
        timestamptz ultimo_uso_em "expira em 30 dias"
    }
    itens_carrinho {
        uuid id PK
        uuid carrinho_id FK
        uuid produto_id FK
        integer quantidade "maior que 0"
        bigint preco_referencia_centavos "só para o aviso de RN-CAR-02"
    }
    itens_lista_desejos {
        uuid id PK
        uuid cliente_id FK
        uuid produto_id FK
    }
    usuarios {
        uuid id PK
    }
    produtos {
        uuid id PK
    }
```

Não existe uma tabela `listas_desejos`: cada Cliente tem uma única Lista de Desejos, então o próprio Cliente identifica a lista, e `itens_lista_desejos` liga o Cliente direto ao Produto.

### 2.5 Pedido e Pagamento

```mermaid
erDiagram
    usuarios ||--o{ pedidos : "Cliente faz"
    pedidos ||--|{ itens_pedido : "contém"
    produtos ||--o{ itens_pedido : "copiado em"
    promocoes |o--o{ itens_pedido : "aplicada em"
    pedidos ||--|{ historico_pedido : "registra"
    usuarios |o--o{ historico_pedido : "é autor de"
    pedidos ||--o{ pagamentos : "tem tentativas"
    pagamentos ||--o{ estornos : "é devolvido por"

    pedidos {
        uuid id PK
        bigint numero UK
        uuid cliente_id FK
        status_pedido status
        forma_pagamento forma_pagamento
        smallint parcelas "1 a 12"
        bigint subtotal_centavos
        bigint desconto_cupom_centavos
        citext cupom_codigo "cópia"
        bigint frete_centavos
        bigint total_centavos "subtotal menos desconto mais Frete"
        smallint prazo_entrega_dias_uteis
        char entrega_cep "cópia do Endereço"
        timestamptz prazo_pagamento_em
        timestamptz pago_em
        timestamptz enviado_em
        timestamptz cancelado_em
        text transportadora
        varchar codigo_rastreio
    }
    itens_pedido {
        uuid id PK
        uuid pedido_id FK
        uuid produto_id FK
        varchar produto_nome "cópia"
        integer quantidade
        bigint preco_unitario_original_centavos "cópia do preço do Produto"
        bigint preco_unitario_centavos "preço vigente na criação"
        uuid promocao_id FK
        bigint desconto_cupom_centavos
        bigint total_centavos
    }
    historico_pedido {
        uuid id PK
        uuid pedido_id FK
        status_pedido status_anterior
        status_pedido status_novo
        uuid autor_id FK "nulo quando o autor é o Sistema"
        text autor_papel
        text observacao
        timestamptz criado_em
    }
    pagamentos {
        uuid id PK
        uuid pedido_id FK
        forma_pagamento forma
        text status
        bigint valor_centavos FK "igual ao total do Pedido"
        smallint parcelas
        varchar referencia_externa UK
        varchar cartao_bandeira
        char cartao_ultimos4
        timestamptz expira_em
        timestamptz aprovado_em
    }
    estornos {
        uuid id PK
        uuid pagamento_id FK
        bigint valor_centavos FK "igual ao valor pago"
        text status
        text motivo
        uuid solicitado_por_id FK
    }
    usuarios {
        uuid id PK
    }
    produtos {
        uuid id PK
    }
    promocoes {
        uuid id PK
    }
```

### 2.6 Estoque

```mermaid
erDiagram
    produtos ||--o{ movimentacoes_estoque : "tem"
    pedidos |o--o{ movimentacoes_estoque : "reserva e devolve"
    usuarios |o--o{ movimentacoes_estoque : "é autor de"

    produtos {
        uuid id PK
        integer estoque "CHECK maior ou igual a 0"
        integer estoque_minimo
    }
    movimentacoes_estoque {
        uuid id PK
        uuid produto_id FK
        text tipo "ENTRADA, RESERVA, DEVOLUCAO ou AJUSTE"
        integer quantidade "diferente de 0"
        integer estoque_resultante "maior ou igual a 0"
        varchar motivo
        uuid pedido_id FK "só RESERVA e DEVOLUCAO"
        uuid autor_id FK "nulo quando o autor é o Sistema"
        timestamptz criado_em
    }
    pedidos {
        uuid id PK
    }
    usuarios {
        uuid id PK
    }
```

### 2.7 Logística

```mermaid
erDiagram
    usuarios ||--o{ enderecos_entrega : "Cliente salva"
    regioes_frete ||--|{ faixas_frete : "tem"
    pedidos ||--o{ ocorrencias : "recebe"
    usuarios ||--o{ ocorrencias : "Operador Logístico abre"
    usuarios |o--o{ ocorrencias : "Administrador resolve"

    enderecos_entrega {
        uuid id PK
        uuid cliente_id FK
        varchar apelido
        varchar destinatario
        cep cep
        varchar logradouro
        varchar numero
        varchar bairro
        varchar cidade
        uf uf
        boolean padrao "um por Cliente"
    }
    regioes_frete {
        uuid id PK
        char digito_cep UK "0 a 9"
        smallint prazo_entrega_dias_uteis
    }
    faixas_frete {
        uuid id PK
        uuid regiao_frete_id FK
        integer peso_min_gramas
        integer peso_max_gramas "nulo na última faixa"
        bigint valor_centavos
    }
    ocorrencias {
        uuid id PK
        uuid pedido_id FK
        text tipo "ESTOQUE_DIVERGENTE, AVARIA ou ENDERECO_INVALIDO"
        text descricao
        text status "ABERTA ou RESOLVIDA"
        uuid aberta_por_id FK
        text resolucao
        text observacao_resolucao
        uuid resolvida_por_id FK
    }
    usuarios {
        uuid id PK
    }
    pedidos {
        uuid id PK
        text transportadora
        varchar codigo_rastreio
    }
```

A Transportadora não é uma tabela: a lista é fixa (RN-LOG-01) e fica num `CHECK` de `pedidos.transportadora`. O Pedido não aponta para `enderecos_entrega`, porque guarda a própria cópia do endereço (RN-PED-02) e o Endereço pode ser excluído depois (RN-FRT-06).

### 2.8 Notificações, outbox e webhooks

```mermaid
erDiagram
    usuarios ||--o{ notificacoes : "recebe"
    outbox_eventos |o--o{ notificacoes : "gera"
    pedidos |o--o{ notificacoes : "assunto de"
    produtos |o--o{ notificacoes : "assunto de"
    ocorrencias |o--o{ notificacoes : "assunto de"
    pagamentos |o--o{ webhook_eventos_processados : "confirmado por"
    usuarios ||--o{ idempotency_keys : "envia"

    notificacoes {
        uuid id PK
        uuid usuario_id FK
        text tipo
        varchar titulo
        varchar texto
        uuid pedido_id FK
        uuid produto_id FK
        uuid ocorrencia_id FK
        uuid evento_id FK "UK com usuario_id"
        timestamptz lida_em
    }
    outbox_eventos {
        uuid id PK
        bigint sequencia UK "id do evento SSE"
        text tipo
        text agregado_tipo
        uuid agregado_id
        jsonb payload
        timestamptz publicado_em "nulo enquanto pendente"
        integer tentativas
    }
    webhook_eventos_processados {
        uuid id PK
        varchar provedor "UK com evento_id"
        varchar evento_id
        varchar tipo
        uuid pagamento_id FK
        timestamptz criado_em
    }
    idempotency_keys {
        uuid id PK
        uuid usuario_id FK "UK com chave"
        uuid chave "UUID v4 do BFF"
        text operacao
        bytea corpo_hash "SHA-256"
        smallint resposta_status
        jsonb resposta_corpo
        timestamptz expira_em "24 h"
    }
    usuarios {
        uuid id PK
    }
    pedidos {
        uuid id PK
    }
    produtos {
        uuid id PK
    }
    ocorrencias {
        uuid id PK
    }
    pagamentos {
        uuid id PK
    }
```

### 2.9 Auditoria e configurações

```mermaid
erDiagram
    usuarios |o--o{ auditoria : "é autor de"
    usuarios |o--o{ configuracoes_loja : "alterou por último"
    usuarios ||--o| exportacoes_dados : "Cliente guarda a mais recente"

    auditoria {
        uuid id PK
        uuid autor_id FK
        varchar entidade
        uuid entidade_id
        text acao
        jsonb antes
        jsonb depois
        varchar correlation_id
        timestamptz criado_em
    }
    configuracoes_loja {
        uuid id PK "uma linha só"
        bigint frete_gratis_acima_de_centavos "29900"
        smallint max_unidades_por_produto "5"
        smallint max_pedidos_aguardando "3"
        bigint parcela_minima_centavos "5000"
        uuid atualizado_por_id FK
    }
    exportacoes_dados {
        uuid id PK
        uuid cliente_id FK
        jsonb conteudo
        integer tamanho_bytes
        timestamptz criado_em
    }
    usuarios {
        uuid id PK
    }
```

---

## 3. Dicionário de dados

Cada tabela tem duas partes: as colunas e, logo abaixo, as restrições e os índices, cada um com a regra que garante. Na coluna **Nulo?**, "não" significa `NOT NULL`. As colunas `criado_em` e `atualizado_em` seguem a [convenção de datas](#datas-e-horas) e aparecem em toda tabela que as tem. Toda tabela com `atualizado_em` tem o gatilho `BEFORE UPDATE` que chama `definir_atualizado_em()`.

### 3.1 Contas e sessões

#### `usuarios`

Toda conta autenticável. Um Usuário tem exatamente um papel (RN-CON-01). O perfil do Cliente (CPF, telefone, consentimento de marketing) fica na mesma tabela, porque são poucas colunas e só o Cliente as preenche.

| Coluna | Tipo | Nulo? | Padrão | Restrições | Descrição |
|---|---|---|---|---|---|
| `id` | `uuid` | não | `uuidv7()` | PK | Identificador. |
| `papel` | `papel_usuario` | não | | domínio | Cliente, Administrador ou Operador Logístico (RN-CON-01). |
| `nome` | `varchar(120)` | não | | `ck_usuarios_nome` | Nome. Vira `'Cliente'` na anonimização (RN-LEG-08). |
| `email` | `citext` | sim | | `uq_usuarios_email` | E-mail de login, sem diferenciar maiúsculas. Nulo só depois da anonimização. |
| `senha_hash` | `text` | sim | | | Hash Argon2id no formato PHC (ADR-0010). Nulo só depois da anonimização. |
| `cpf` | `char(11)` | sim | | `uq_usuarios_cpf`, `ck_usuarios_cpf_formato` | CPF só com dígitos. Obrigatório para o Cliente (RN-CON-02). Os dígitos verificadores são conferidos pela API. |
| `telefone` | `varchar(11)` | sim | | `ck_usuarios_telefone_formato` | DDD e número, só dígitos. Obrigatório para o Cliente (RN-CON-02). |
| `email_verificado_em` | `timestamptz` | sim | | | Quando o Cliente verificou o e-mail (RN-CON-04, RN-PED-01). Nulo enquanto não verificou. |
| `consentimento_marketing` | `boolean` | não | `false` | | Consentimento para comunicação de marketing, desmarcado por padrão (RN-LEG-06, UC-CON-01). |
| `consentimento_marketing_em` | `timestamptz` | sim | | | Quando o Cliente deu ou retirou o consentimento pela última vez. O histórico das mudanças fica na `auditoria`. |
| `troca_senha_obrigatoria` | `boolean` | não | `false` | `ck_usuarios_troca_senha_interna` | Senha temporária que precisa ser trocada no próximo acesso (RN-CON-05, UC-ADM-07). |
| `ativo` | `boolean` | não | `true` | `ck_usuarios_desativacao` | Conta desativada não entra (RN-CON-06). |
| `desativado_em` | `timestamptz` | sim | | `ck_usuarios_desativacao` | Quando a conta foi desativada. Limpo na reativação (UC-ADM-07 *d). |
| `ultimo_acesso_em` | `timestamptz` | sim | | | Último login bem-sucedido (UC-ADM-07, passo 1). |
| `criado_por_id` | `uuid` | sim | | FK `usuarios(id)` | Administrador que criou a conta interna (RN-CON-05). Nulo para Cliente e para o primeiro Administrador, criado pelo seed (D-19). |
| `anonimizado_em` | `timestamptz` | sim | | `ck_usuarios_anonimizado` | Quando a conta foi excluída a pedido do Cliente e os dados pessoais foram apagados (RN-LEG-05). |
| `criado_em` | `timestamptz` | não | `now()` | | |
| `atualizado_em` | `timestamptz` | não | `now()` | | |

| Restrição ou índice | Definição | Garante |
|---|---|---|
| `uq_usuarios_email` | `UNIQUE (email)`. Como é `citext`, `Ana@x.com` e `ana@x.com` colidem. Os nulos dos anonimizados não colidem. | RN-CON-02, UC-ADM-07 2a, UC-CON-09 (e-mail livre depois da exclusão) |
| `uq_usuarios_cpf` | `UNIQUE (cpf)` | RN-CON-02, UC-CON-09 (CPF livre depois da exclusão) |
| `ck_usuarios_nome` | `CHECK (char_length(btrim(nome)) > 0)` | RN-CON-02 |
| `ck_usuarios_cpf_formato` | `CHECK (cpf ~ '^[0-9]{11}$')` | RN-CON-02 (formato; dígitos verificadores pela API) |
| `ck_usuarios_telefone_formato` | `CHECK (telefone ~ '^[0-9]{10,11}$')` | RN-CON-02 |
| `ck_usuarios_dados_cliente` | `CHECK (papel <> 'CLIENTE' OR anonimizado_em IS NOT NULL OR (cpf IS NOT NULL AND telefone IS NOT NULL))` | RN-CON-02 |
| `ck_usuarios_interno` | `CHECK (papel = 'CLIENTE' OR (cpf IS NULL AND anonimizado_em IS NULL))`. Contas internas não têm CPF e não são anonimizadas, só desativadas. O telefone é opcional para elas (UC-CON-07). | RN-CON-05, RN-CON-06 |
| `ck_usuarios_troca_senha_interna` | `CHECK (papel <> 'CLIENTE' OR NOT troca_senha_obrigatoria)` | RN-CON-05 |
| `ck_usuarios_credenciais` | `CHECK (anonimizado_em IS NOT NULL OR (email IS NOT NULL AND senha_hash IS NOT NULL))` | RN-CON-02 |
| `ck_usuarios_desativacao` | `CHECK (ativo = (desativado_em IS NULL))` | RN-CON-06 |
| `ck_usuarios_anonimizado` | `CHECK (anonimizado_em IS NULL OR (NOT ativo AND email IS NULL AND cpf IS NULL AND telefone IS NULL AND senha_hash IS NULL AND NOT consentimento_marketing))` | RN-LEG-05 |
| `ix_usuarios_papel_ativos` | `(papel) WHERE ativo` | RN-CON-07 (contar Administradores ativos), RN-NOT-02 e RN-NOT-03 (Notificar todos os Operadores ou Administradores) |

RN-CON-07 (sempre um Administrador ativo) é garantida pela API: antes de desativar ou rebaixar um Administrador, ela trava as linhas dos Administradores ativos com `SELECT ... FOR UPDATE` e conta quantos sobram.

#### `tokens_renovacao`

Tokens de renovação opacos, de 7 dias, trocados a cada uso (ADR-0010). Neste recorte, não existe uma tabela `sessoes`.

| Coluna | Tipo | Nulo? | Padrão | Restrições | Descrição |
|---|---|---|---|---|---|
| `id` | `uuid` | não | `uuidv7()` | PK | |
| `usuario_id` | `uuid` | não | | FK `usuarios(id)` | Dono da sessão. |
| `sessao_id` | `uuid` | não | | índice `ix_tokens_renovacao_sessao` | Igual para todos os tokens de uma mesma sessão. Agrupa a família e permite revogá-la inteira; não é FK para uma tabela `sessoes`. |
| `token_hash` | `bytea` | não | | `uq_tokens_renovacao_hash`, `ck_tokens_renovacao_hash` | SHA-256 do token. O token em si nunca é gravado (ADR-0010). |
| `expira_em` | `timestamptz` | não | | `ck_tokens_renovacao_prazo` | Fim da validade, 7 dias depois da emissão (ADR-0010). |
| `usado_em` | `timestamptz` | sim | | | Quando o token foi trocado por um novo. Na renovação concorrente, reapresentá-lo dentro de 10 s devolve o mesmo par novo sem revogar (D-48); fora dessa janela, revoga a sessão inteira (UC-CON-03 *b). |
| `substituido_por_id` | `uuid` | sim | | FK `tokens_renovacao(id)` | Token emitido na troca. |
| `revogado_em` | `timestamptz` | sim | | | Quando a sessão foi encerrada. |
| `motivo_revogacao` | `text` | sim | | `ck_tokens_renovacao_motivo` | `LOGOUT`, `TROCA_SENHA`, `MUDANCA_PAPEL`, `DESATIVACAO`, `REUSO_DETECTADO` ou `EXCLUSAO_CONTA` (RN-CON-09). |
| `criado_em` | `timestamptz` | não | `now()` | | Emissão. |

| Restrição ou índice | Definição | Garante |
|---|---|---|
| `uq_tokens_renovacao_hash` | `UNIQUE (token_hash)` | ADR-0010 (busca do token pelo hash) |
| `ck_tokens_renovacao_hash` | `CHECK (octet_length(token_hash) = 32)` | ADR-0010 |
| `ck_tokens_renovacao_prazo` | `CHECK (expira_em > criado_em)` | ADR-0010 |
| `ck_tokens_renovacao_motivo` | `CHECK (motivo_revogacao IN (...))` e `CHECK ((revogado_em IS NULL) = (motivo_revogacao IS NULL))` | RN-CON-09 |
| `ix_tokens_renovacao_sessao` | `(sessao_id)` | ADR-0010 (revogar a família inteira no reuso) |
| `ix_tokens_renovacao_ativos` | `(usuario_id) WHERE revogado_em IS NULL AND usado_em IS NULL` | RN-CON-06, RN-CON-09 (encerrar todas as sessões do Usuário) |
| `ix_tokens_renovacao_expira` | `(expira_em)` | Job de limpeza dos tokens vencidos |

#### `tokens_verificacao_email`

| Coluna | Tipo | Nulo? | Padrão | Restrições | Descrição |
|---|---|---|---|---|---|
| `id` | `uuid` | não | `uuidv7()` | PK | |
| `usuario_id` | `uuid` | não | | FK `usuarios(id)` | Cliente que precisa verificar o e-mail. |
| `token_hash` | `bytea` | não | | `uq_tokens_verificacao_hash`, `CHECK (octet_length(token_hash) = 32)` | SHA-256 do token do link. |
| `expira_em` | `timestamptz` | não | | `CHECK (expira_em > criado_em)` | 24 horas depois da emissão (RN-CON-11). |
| `usado_em` | `timestamptz` | sim | | | Quando o link foi aberto com sucesso. |
| `invalidado_em` | `timestamptz` | sim | | | Quando um novo envio invalidou este token (RN-CON-11). |
| `criado_em` | `timestamptz` | não | `now()` | | Envio. |

| Restrição ou índice | Definição | Garante |
|---|---|---|
| `uq_tokens_verificacao_hash` | `UNIQUE (token_hash)` | RN-CON-11 |
| `uq_tokens_verificacao_aberto` | `UNIQUE (usuario_id) WHERE usado_em IS NULL AND invalidado_em IS NULL` | RN-CON-11 (um novo envio invalida o anterior: só um token aberto por Cliente) |
| `ck_tokens_verificacao_estado` | `CHECK (usado_em IS NULL OR invalidado_em IS NULL)` | RN-CON-11 (vale uma vez só) |
| `ix_tokens_verificacao_usuario` | `(usuario_id, criado_em DESC)` | RN-CON-11 (no máximo um envio a cada 60 segundos) |

#### `tokens_recuperacao_senha`

| Coluna | Tipo | Nulo? | Padrão | Restrições | Descrição |
|---|---|---|---|---|---|
| `id` | `uuid` | não | `uuidv7()` | PK | |
| `usuario_id` | `uuid` | não | | FK `usuarios(id)` | Usuário que pediu a recuperação. Só é criado se a conta existir e estiver ativa (UC-CON-04, passo 3). |
| `token_hash` | `bytea` | não | | `uq_tokens_recuperacao_hash`, `CHECK (octet_length(token_hash) = 32)` | SHA-256 do token do link (RNF-SEG-13). |
| `expira_em` | `timestamptz` | não | | `CHECK (expira_em > criado_em)` | 30 minutos depois da emissão (RN-CON-12). |
| `usado_em` | `timestamptz` | sim | | | Quando a senha foi trocada com este link. |
| `invalidado_em` | `timestamptz` | sim | | | Quando outro link do mesmo Usuário foi usado. |
| `criado_em` | `timestamptz` | não | `now()` | | Envio. |

| Restrição ou índice | Definição | Garante |
|---|---|---|
| `uq_tokens_recuperacao_hash` | `UNIQUE (token_hash)` | RN-CON-12 |
| `ck_tokens_recuperacao_estado` | `CHECK (usado_em IS NULL OR invalidado_em IS NULL)` | RN-CON-12 (vale uma vez só) |
| `ix_tokens_recuperacao_usuario` | `(usuario_id, criado_em DESC)` | RN-CON-12 (no máximo 3 links a cada 15 minutos) |

Ao concluir uma recuperação de senha, a API marca `invalidado_em` em todos os outros tokens de recuperação abertos do Usuário (RN-CON-12, D-47) e encerra todas as sessões (RN-CON-09, D-41).

#### `tentativas_login`

Contador de falhas de login por e-mail, para cumprir RN-CON-10. Uma linha por e-mail digitado, exista ou não a conta, para que a resposta seja igual nos dois casos (RN-CON-13).

| Coluna | Tipo | Nulo? | Padrão | Restrições | Descrição |
|---|---|---|---|---|---|
| `id` | `uuid` | não | `uuidv7()` | PK | |
| `email` | `citext` | não | | `uq_tentativas_login_email` | E-mail digitado, normalizado. Não é chave estrangeira, de propósito. |
| `falhas` | `smallint` | não | `0` | `CHECK (falhas BETWEEN 0 AND 5)` | Falhas dentro da janela atual. |
| `janela_inicio_em` | `timestamptz` | não | `now()` | | Instante da primeira falha da janela de 15 minutos. |
| `bloqueado_ate` | `timestamptz` | sim | | | Até quando novas tentativas para esse e-mail são recusadas sem conferir a senha. |
| `criado_em` | `timestamptz` | não | `now()` | | |
| `atualizado_em` | `timestamptz` | não | `now()` | | |

| Restrição ou índice | Definição | Garante |
|---|---|---|
| `uq_tentativas_login_email` | `UNIQUE (email)` | RN-CON-10 (um contador por e-mail, atualizado com `INSERT ... ON CONFLICT (email) DO UPDATE`) |
| `ix_tentativas_login_atualizado` | `(atualizado_em)` | Job de limpeza das linhas sem atividade há mais de 15 minutos |

A lógica está na [seção 4.5](#45-bloqueio-de-login-rn-con-10). O limite por IP (RNF-SEG-14) fica no `@nestjs/throttler`, em memória, e não usa esta tabela.

### 3.2 Catálogo

#### `categorias`

Categorias e Subcategorias, em no máximo dois níveis (RN-CAT-01).

| Coluna | Tipo | Nulo? | Padrão | Restrições | Descrição |
|---|---|---|---|---|---|
| `id` | `uuid` | não | `uuidv7()` | PK | |
| `categoria_pai_id` | `uuid` | sim | | `fk_categorias_pai` | Categoria de primeiro nível que contém esta Subcategoria. Nulo numa Categoria de primeiro nível. |
| `nivel` | `smallint` | não | | `ck_categorias_hierarquia` | 1 para Categoria, 2 para Subcategoria. |
| `nivel_pai` | `smallint` | sim | | `ck_categorias_hierarquia` | Sempre 1 quando há pai. Existe só para a chave estrangeira composta. |
| `nome` | `varchar(80)` | não | | `uq_categorias_nome`, `CHECK (char_length(btrim(nome)) > 0)` | Nome exibido no menu. |
| `slug` | `varchar(100)` | não | | `uq_categorias_slug`, `CHECK (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$')` | Trecho da URL da listagem, que guarda os filtros (UC-CAT-01, passo 4). |
| `ordem` | `integer` | não | `0` | | Posição no menu, definida pelo Administrador (RN-CAT-03, UC-ADM-01). |
| `criado_em` | `timestamptz` | não | `now()` | | |
| `atualizado_em` | `timestamptz` | não | `now()` | | |

| Restrição ou índice | Definição | Garante |
|---|---|---|
| `uq_categorias_id_nivel` | `UNIQUE (id, nivel)` | Alvo das chaves estrangeiras compostas. |
| `ck_categorias_hierarquia` | `CHECK ((categoria_pai_id IS NULL AND nivel = 1 AND nivel_pai IS NULL) OR (categoria_pai_id IS NOT NULL AND nivel = 2 AND nivel_pai IS NOT NULL AND nivel_pai = 1))` | RN-CAT-01 |
| `fk_categorias_pai` | `FOREIGN KEY (categoria_pai_id, nivel_pai) REFERENCES categorias (id, nivel) ON DELETE RESTRICT`. O pai precisa ser de nível 1, então não existe Subcategoria dentro de Subcategoria. | RN-CAT-01, RN-CAT-03 (não exclui Categoria com Subcategorias) |
| `uq_categorias_nome` | `UNIQUE INDEX (categoria_pai_id, lower(nome)) NULLS NOT DISTINCT` | RN-CAT-03, D-65, UC-ADM-01 3a (nome único entre Categorias irmãs, sem diferenciar maiúsculas de minúsculas) |
| `uq_categorias_slug` | `UNIQUE INDEX (categoria_pai_id, slug) NULLS NOT DISTINCT` | UC-CAT-01 (URL única) |
| `ix_categorias_menu` | `(categoria_pai_id, ordem)` | UC-ADM-01 passo 4 (ordem do menu) |

Duas Categorias de primeiro nível não podem ter o mesmo nome, nem duas Subcategorias da mesma Categoria, sem diferenciar maiúsculas de minúsculas; o mesmo nome pode existir sob Categorias pai diferentes (RN-CAT-03, D-65).

#### `produtos`

| Coluna | Tipo | Nulo? | Padrão | Restrições | Descrição |
|---|---|---|---|---|---|
| `id` | `uuid` | não | `uuidv7()` | PK | |
| `categoria_id` | `uuid` | não | | `fk_produtos_subcategoria` | Subcategoria do Produto (RN-CAT-02). |
| `categoria_nivel` | `smallint` | não | `2` | `CHECK (categoria_nivel = 2)` | Constante, só para a chave estrangeira composta. |
| `nome` | `varchar(200)` | não | | `CHECK (char_length(btrim(nome)) > 0)` | RN-CAT-04. |
| `slug` | `varchar(220)` | não | | `uq_produtos_slug` | Trecho da URL da página do Produto. |
| `marca` | `varchar(80)` | não | | `CHECK (char_length(btrim(marca)) > 0)` | RN-CAT-04. Também é filtro da busca (RN-CAT-10). |
| `descricao` | `text` | não | | `CHECK (char_length(btrim(descricao)) > 0)` | RN-CAT-04. |
| `preco_centavos` | `bigint` | não | | `ck_produtos_preco_positivo` | Preço do Produto sem Promoção (RN-CAT-04). |
| `peso_gramas` | `integer` | não | | `ck_produtos_peso_positivo` | Peso usado no Frete (RN-CAT-04, RN-FRT-03). |
| `estoque` | `integer` | não | `0` | `ck_produtos_estoque_nao_negativo` | Estoque do Produto, igual à soma das Movimentações de Estoque (RN-EST-01, ADR-0005). Todo Produto nasce com zero (UC-ADM-02, passo 3). |
| `estoque_minimo` | `integer` | não | `5` | `CHECK (estoque_minimo >= 0)` | Estoque Mínimo (RN-CAT-04, RN-EST-06). |
| `garantia_contratual_meses` | `smallint` | sim | | `CHECK (garantia_contratual_meses > 0)` | Garantia contratual opcional (RN-CAT-09). |
| `ativo` | `boolean` | não | `false` | | Produto Desativado quando `false`. Nasce desativado (UC-ADM-02, passo 3; RN-CAT-07, RN-CAT-08). |
| `nota_media` | `numeric(3,2)` | sim | | `ck_produtos_nota` | Média das Avaliações visíveis (RN-AVA-04). Recalculada na mesma transação que cria, edita, oculta ou mostra uma Avaliação. |
| `total_avaliacoes` | `integer` | não | `0` | `ck_produtos_nota` | Número de Avaliações visíveis. |
| `busca_vetor` | `tsvector` | não | gerada | | `GENERATED ALWAYS AS (setweight(to_tsvector('portugues_sem_acento'::regconfig, nome), 'A') \|\| setweight(to_tsvector('portugues_sem_acento'::regconfig, marca), 'B') \|\| setweight(to_tsvector('portugues_sem_acento'::regconfig, descricao), 'C')) STORED` (D-20). Com a configuração passada como `regconfig`, o `to_tsvector` é `IMMUTABLE` e pode entrar numa coluna gerada. |
| `criado_em` | `timestamptz` | não | `now()` | | Também ordena "novidades" (RN-CAT-10). |
| `atualizado_em` | `timestamptz` | não | `now()` | | |

| Restrição ou índice | Definição | Garante |
|---|---|---|
| `fk_produtos_subcategoria` | `FOREIGN KEY (categoria_id, categoria_nivel) REFERENCES categorias (id, nivel) ON DELETE RESTRICT` | RN-CAT-02 (só Subcategoria), RN-CAT-03 (não exclui Categoria com Produto, nem Desativado) |
| `uq_produtos_slug` | `UNIQUE (slug)` | URL única do Produto |
| `ck_produtos_preco_positivo` | `CHECK (preco_centavos > 0)` | RN-CAT-04 |
| `ck_produtos_peso_positivo` | `CHECK (peso_gramas > 0)` | RN-CAT-04 |
| `ck_produtos_estoque_nao_negativo` | `CHECK (estoque >= 0)` | RN-EST-01, ADR-0005, ADR-0011 |
| `ck_produtos_nota` | `CHECK (total_avaliacoes >= 0 AND (total_avaliacoes = 0) = (nota_media IS NULL) AND (nota_media IS NULL OR nota_media BETWEEN 1 AND 5))` | RN-AVA-03, RN-AVA-04 |
| `ix_produtos_busca` | `GIN (busca_vetor)` | D-20, RN-CAT-10 (busca full-text em português sem acentos) |
| `ix_produtos_nome_trgm` | `GIN (f_unaccent(lower(nome)) gin_trgm_ops)` | D-20, UC-CAT-01 passo 2 e extensão 2a (erro de digitação e termos parecidos) |
| `ix_produtos_listagem` | `(categoria_id, preco_centavos) WHERE ativo` | RN-CAT-08, RN-CAT-10 (filtro por Categoria e faixa de preço) |
| `ix_produtos_novidades` | `(criado_em DESC) WHERE ativo` | RN-CAT-10 (ordenação por novidades) |
| `ix_produtos_avaliados` | `(nota_media DESC NULLS LAST) WHERE ativo` | RN-CAT-10 (filtro por nota média e "mais bem avaliados") |
| `ix_produtos_marca` | `(lower(marca)) WHERE ativo` | RN-CAT-10 (filtro por marca) |
| `ix_produtos_estoque_minimo` | `(id) WHERE estoque <= estoque_minimo` | RN-EST-06, UC-ADM-11 (lista de Produtos no Estoque Mínimo) |

O preço usado nos filtros e na ordenação é o vigente (RN-PRC-03). A consulta junta a Promoção vigente com `LEFT JOIN LATERAL` e usa `COALESCE(promocao.preco_promocional_centavos, produto.preco_centavos)`. O índice `ix_produtos_listagem` filtra pela Categoria, e o preço vigente é calculado sobre esse recorte, o que basta para os 10 mil Produtos de D-36.

#### `especificacoes_produto`

| Coluna | Tipo | Nulo? | Padrão | Restrições | Descrição |
|---|---|---|---|---|---|
| `id` | `uuid` | não | `uuidv7()` | PK | |
| `produto_id` | `uuid` | não | | FK `produtos(id)` | |
| `nome` | `varchar(80)` | não | | `uq_especificacoes_nome`, `CHECK (char_length(btrim(nome)) > 0)` | Nome da Especificação, como "Memória RAM". |
| `valor` | `varchar(255)` | não | | `CHECK (char_length(btrim(valor)) > 0)` | Valor, como "16 GB". |
| `ordem` | `smallint` | não | `0` | | Posição na página do Produto. |
| `criado_em` | `timestamptz` | não | `now()` | | |
| `atualizado_em` | `timestamptz` | não | `now()` | | |

| Restrição ou índice | Definição | Garante |
|---|---|---|
| `uq_especificacoes_nome` | `UNIQUE INDEX (produto_id, lower(nome))` | UC-CAT-03 passo 4 (uma linha por Especificação na comparação) |

As Especificações não têm índice de busca nem de filtro, porque não servem de filtro (RN-CAT-10, D-20).

#### `imagens_produto`

| Coluna | Tipo | Nulo? | Padrão | Restrições | Descrição |
|---|---|---|---|---|---|
| `id` | `uuid` | não | `uuidv7()` | PK | |
| `produto_id` | `uuid` | não | | FK `produtos(id)` | |
| `arquivo` | `varchar(64)` | não | | `uq_imagens_arquivo` | Nome do arquivo WebP no armazenamento, um UUID gerado pela API (D-22, RNF-SEG-20). |
| `ordem` | `smallint` | não | | `ck_imagens_ordem`, `uq_imagens_ordem` | Posição na galeria, de 1 a 8. |
| `principal` | `boolean` | não | `false` | `uq_imagens_principal` | Imagem principal (UC-ADM-02, passo 4). |
| `largura_px` | `integer` | não | | `CHECK (largura_px > 0)` | Largura depois da conversão, usada no `<img>` para evitar salto de layout. |
| `altura_px` | `integer` | não | | `CHECK (altura_px > 0)` | Altura depois da conversão. |
| `criado_em` | `timestamptz` | não | `now()` | | |
| `atualizado_em` | `timestamptz` | não | `now()` | | |

| Restrição ou índice | Definição | Garante |
|---|---|---|
| `uq_imagens_arquivo` | `UNIQUE (arquivo)` | D-22 |
| `ck_imagens_ordem` | `CHECK (ordem BETWEEN 1 AND 8)` | RN-CAT-05 (no máximo 8 imagens, junto com `uq_imagens_ordem`) |
| `uq_imagens_ordem` | `UNIQUE (produto_id, ordem) DEFERRABLE INITIALLY IMMEDIATE`. A reordenação roda com `SET CONSTRAINTS uq_imagens_ordem DEFERRED`. | RN-CAT-05, UC-ADM-02 passo 4 |
| `uq_imagens_principal` | `UNIQUE (produto_id) WHERE principal` | UC-ADM-02 passo 4 (uma imagem principal) |

O endpoint público `GET /v1/imagens/{arquivo}` entrega o arquivo WebP solicitado por UUID, mantido em `STORAGE_DIR` fora da pasta pública. A conversão usa `sharp`; o upload HTTP de imagens é uma operação administrativa prevista para o Marco 4.

O tipo, o tamanho e o conteúdo real do arquivo enviado (RN-CAT-06) são conferidos pela API antes da conversão, e o banco só vê o resultado. A remoção da única imagem restante de um Produto ativo é recusada pela API com `409 ULTIMA_IMAGEM_PRODUTO_ATIVO`, para manter RN-CAT-05 verdadeira (`openapi.yaml`, `DELETE /v1/admin/produtos/{produtoId}/imagens/{imagemId}`).

#### `avaliacoes`

| Coluna | Tipo | Nulo? | Padrão | Restrições | Descrição |
|---|---|---|---|---|---|
| `id` | `uuid` | não | `uuidv7()` | PK | |
| `cliente_id` | `uuid` | não | | FK `usuarios(id)` | Autor. Continua apontando para o Usuário depois da anonimização, que aparece como "Cliente" (RN-LEG-08). |
| `produto_id` | `uuid` | não | | FK `produtos(id)` | |
| `nota` | `smallint` | não | | `CHECK (nota BETWEEN 1 AND 5)` | RN-AVA-03. |
| `comentario` | `text` | sim | | `CHECK (char_length(comentario) <= 2000)` | Comentário opcional (RN-AVA-03). |
| `oculta` | `boolean` | não | `false` | `ck_avaliacoes_ocultacao` | Avaliação oculta pelo Administrador (RN-AVA-04). |
| `motivo_ocultacao` | `varchar(500)` | sim | | `ck_avaliacoes_ocultacao` | Motivo, visível ao autor (RN-AVA-05). |
| `ocultada_por_id` | `uuid` | sim | | FK `usuarios(id)` | Administrador que ocultou. |
| `ocultada_em` | `timestamptz` | sim | | | |
| `criado_em` | `timestamptz` | não | `now()` | | Publicação, que é imediata (RN-AVA-03). |
| `atualizado_em` | `timestamptz` | não | `now()` | | Última edição pelo autor ou ocultação. |

| Restrição ou índice | Definição | Garante |
|---|---|---|
| `uq_avaliacoes_cliente_produto` | `UNIQUE (cliente_id, produto_id)` | RN-AVA-02 (uma Avaliação por Cliente por Produto, mesmo com várias compras) |
| `ck_avaliacoes_ocultacao` | `CHECK ((oculta AND motivo_ocultacao IS NOT NULL AND ocultada_por_id IS NOT NULL AND ocultada_em IS NOT NULL) OR (NOT oculta AND motivo_ocultacao IS NULL AND ocultada_por_id IS NULL AND ocultada_em IS NULL))` | RN-AVA-04, UC-ADM-10 2a (motivo obrigatório) |
| `ix_avaliacoes_produto_visiveis` | `(produto_id, criado_em DESC) WHERE NOT oculta` | RN-AVA-04 (página do Produto e nota média sem as ocultas) |
| `ix_avaliacoes_moderacao` | `(criado_em DESC, nota)` | UC-ADM-10 passo 1 (filtro por nota e período) |

Quando a Avaliação volta a ser mostrada (UC-ADM-10 *a), as colunas de ocultação são limpas e o histórico fica na `auditoria`.

### 3.3 Preço e Cupom

#### `promocoes`

| Coluna | Tipo | Nulo? | Padrão | Restrições | Descrição |
|---|---|---|---|---|---|
| `id` | `uuid` | não | `uuidv7()` | PK | |
| `produto_id` | `uuid` | não | | FK `produtos(id)` | |
| `preco_promocional_centavos` | `bigint` | não | | `CHECK (preco_promocional_centavos > 0)` | Preço final durante a Promoção (RN-PRC-01). |
| `inicio_em` | `timestamptz` | não | | `ck_promocoes_periodo` | Início, incluído no período. |
| `fim_em` | `timestamptz` | não | | `ck_promocoes_periodo` | Fim, fora do período. Encerrar antes do tempo muda este valor para agora (UC-ADM-04 2a). |
| `criado_por_id` | `uuid` | não | | FK `usuarios(id)` | Administrador que criou. |
| `criado_em` | `timestamptz` | não | `now()` | | |
| `atualizado_em` | `timestamptz` | não | `now()` | | |

| Restrição ou índice | Definição | Garante |
|---|---|---|
| `ck_promocoes_periodo` | `CHECK (fim_em > inicio_em)` | RN-PRC-01, UC-ADM-04 passo 3 |
| `ex_promocoes_sem_sobreposicao` | `EXCLUDE USING gist (produto_id WITH =, tstzrange(inicio_em, fim_em, '[)') WITH &&)` | RN-PRC-02, UC-ADM-04 3a (nunca duas Promoções do mesmo Produto ao mesmo tempo) |

O índice GiST criado pelo `EXCLUDE` também serve à busca da Promoção vigente: `WHERE produto_id = $1 AND tstzrange(inicio_em, fim_em, '[)') @> now()` (RN-PRC-03). Como o intervalo é fechado no início e aberto no fim, uma Promoção pode começar no mesmo instante em que a anterior termina. O preço promocional menor que o preço do Produto (RN-PRC-01) envolve duas tabelas e é conferido pela API ao gravar a Promoção.

#### `cupons`

A migração manual `1764374402000-Cupons.ts` cria `cupons` no Marco 1 para a cotação pública. A tabela `usos_cupom` entra no Marco 2, quando os Pedidos passam a registrar consumo e a verificar a restrição de um uso por Cliente.

| Coluna | Tipo | Nulo? | Padrão | Restrições | Descrição |
|---|---|---|---|---|---|
| `id` | `uuid` | não | `uuidv7()` | PK | |
| `codigo` | `citext` | não | | `uq_cupons_codigo`, `CHECK (char_length(btrim(codigo)) > 0)` | Código digitado pelo Cliente, sem diferenciar maiúsculas (RN-PRC-04). |
| `tipo` | `text` | não | | `CHECK (tipo IN ('VALOR_FIXO', 'PERCENTUAL'))` | RN-PRC-04. |
| `valor_centavos` | `bigint` | sim | | `ck_cupons_valor` | Desconto do Cupom de valor fixo. |
| `percentual` | `smallint` | sim | | `ck_cupons_valor` | Desconto do Cupom percentual, de 1 a 100 (RN-PRC-05). |
| `teto_desconto_centavos` | `bigint` | sim | | `ck_cupons_valor` | Teto opcional do Cupom percentual (RN-PRC-05). |
| `valido_de` | `timestamptz` | não | | `ck_cupons_validade` | Início da validade. |
| `valido_ate` | `timestamptz` | não | | `ck_cupons_validade` | Fim da validade, fora do período. |
| `limite_usos` | `integer` | sim | | `CHECK (limite_usos > 0)` | Limite total de usos, opcional (RN-PRC-04). |
| `usos` | `integer` | não | `0` | `ck_cupons_limite` | Usos não devolvidos. Sobe ao criar o Pedido e desce ao cancelar (RN-PRC-07, RN-PRC-14). |
| `valor_minimo_pedido_centavos` | `bigint` | sim | | `CHECK (valor_minimo_pedido_centavos > 0)` | Valor mínimo do Pedido, comparado com o subtotal antes do desconto do Cupom (RN-PRC-11). |
| `um_uso_por_cliente` | `boolean` | não | `false` | | RN-PRC-04, RN-PRC-07. |
| `acumula_com_promocao` | `boolean` | não | `false` | | RN-PRC-04, RN-PRC-08. |
| `ativo` | `boolean` | não | `true` | | Cupom desativado não é aceito em novos Pedidos (UC-ADM-05 *a). |
| `criado_por_id` | `uuid` | não | | FK `usuarios(id)` | Administrador que criou. |
| `criado_em` | `timestamptz` | não | `now()` | | |
| `atualizado_em` | `timestamptz` | não | `now()` | | |

| Restrição ou índice | Definição | Garante |
|---|---|---|
| `uq_cupons_codigo` | `UNIQUE (codigo)` | RN-PRC-04, UC-ADM-05 3a |
| `ck_cupons_valor` | `CHECK ((tipo = 'VALOR_FIXO' AND valor_centavos > 0 AND percentual IS NULL AND teto_desconto_centavos IS NULL) OR (tipo = 'PERCENTUAL' AND percentual BETWEEN 1 AND 100 AND valor_centavos IS NULL AND (teto_desconto_centavos IS NULL OR teto_desconto_centavos > 0)))` | RN-PRC-04, RN-PRC-05, UC-ADM-05 3b |
| `ck_cupons_validade` | `CHECK (valido_ate > valido_de)` | UC-ADM-05 3b |
| `ck_cupons_limite` | `CHECK (usos >= 0 AND (limite_usos IS NULL OR usos <= limite_usos))` | RN-PRC-07, UC-ADM-05 (o número de usos nunca passa do limite) |

O consumo é um `UPDATE` atômico, como o do Estoque: `UPDATE cupons SET usos = usos + 1 WHERE id = $1 AND ativo AND now() >= valido_de AND now() < valido_ate AND (limite_usos IS NULL OR usos < limite_usos)`. Se nenhuma linha muda, o Cupom não pode ser usado, e o `CHECK` segura qualquer caminho que esqueça a condição. A cotação pública aplica as regras do Cupom sobre o subtotal calculado com preços vigentes, sem consumir uso; o contador só muda na criação ou no cancelamento do Pedido. A restrição de um uso por Cliente é conferida pela relação com o Pedido no Marco 2. A trava de tipo e valor depois do primeiro uso (RN-PRC-15) é da API, que confere se existe linha em `usos_cupom` antes de aceitar a alteração.

#### `usos_cupom`

| Coluna | Tipo | Nulo? | Padrão | Restrições | Descrição |
|---|---|---|---|---|---|
| `id` | `uuid` | não | `uuidv7()` | PK | |
| `cupom_id` | `uuid` | não | | FK `cupons(id)` | |
| `cliente_id` | `uuid` | não | | FK `usuarios(id)` | |
| `pedido_id` | `uuid` | não | | FK `pedidos(id)`, `uq_usos_cupom_pedido` | Pedido em que o Cupom foi aplicado. |
| `exclusivo_por_cliente` | `boolean` | não | | | Cópia de `cupons.um_uso_por_cliente` no momento do uso. A cópia existe porque um índice parcial não pode consultar outra tabela. Ela não perde a validade porque a opção fica travada depois do primeiro uso (RN-PRC-15). |
| `desconto_centavos` | `bigint` | não | | `CHECK (desconto_centavos > 0)` | Desconto dado neste Pedido. Um Cupom sem item elegível é recusado (RN-PRC-08). |
| `criado_em` | `timestamptz` | não | `now()` | | Uso. |
| `devolvido_em` | `timestamptz` | sim | | | Quando o cancelamento do Pedido devolveu o uso (RN-PRC-14). |

| Restrição ou índice | Definição | Garante |
|---|---|---|
| `uq_usos_cupom_pedido` | `UNIQUE (pedido_id)` | RN-PRC-06 (no máximo um Cupom por Pedido) |
| `uq_usos_cupom_um_por_cliente` | `UNIQUE (cupom_id, cliente_id) WHERE exclusivo_por_cliente AND devolvido_em IS NULL` | RN-PRC-07 (um uso por Cliente, liberado quando devolvido), RN-PRC-14 |
| `ix_usos_cupom_cupom` | `(cupom_id, criado_em DESC)` | UC-ADM-05 passo 4 (usos, devolvidos e Pedidos de cada Cupom) |

### 3.4 Carrinho e Lista de Desejos

#### `carrinhos`

| Coluna | Tipo | Nulo? | Padrão | Restrições | Descrição |
|---|---|---|---|---|---|
| `id` | `uuid` | não | `uuidv7()` | PK | |
| `cliente_id` | `uuid` | sim | | FK `usuarios(id)`, `uq_carrinhos_cliente` | Dono, quando é o Carrinho de um Cliente. |
| `token_visitante_hash` | `bytea` | sim | | `uq_carrinhos_visitante`, `CHECK (octet_length(token_visitante_hash) = 32)` | SHA-256 do valor do cookie httpOnly do BFF que identifica o Carrinho do Visitante (D-05). |
| `ultimo_uso_em` | `timestamptz` | não | `now()` | | Última leitura ou alteração. Base da expiração de 30 dias (RN-CAR-03). |
| `criado_em` | `timestamptz` | não | `now()` | | |
| `atualizado_em` | `timestamptz` | não | `now()` | | |

| Restrição ou índice | Definição | Garante |
|---|---|---|
| `uq_carrinhos_cliente` | `UNIQUE (cliente_id)` | Um Carrinho por Cliente (RN-CAR-04) |
| `uq_carrinhos_visitante` | `UNIQUE (token_visitante_hash)` | D-05 |
| `ck_carrinhos_dono` | `CHECK (num_nonnulls(cliente_id, token_visitante_hash) = 1)` | O Carrinho é do Cliente ou do Visitante, nunca dos dois (RN-CAR-03, RN-CAR-04) |
| `ix_carrinhos_visitante_expiracao` | `(ultimo_uso_em) WHERE cliente_id IS NULL` | RN-CAR-03 (job que apaga os Carrinhos de Visitante sem uso há 30 dias) |

Na união do RN-CAR-04, a API move os itens do Carrinho do Visitante para o do Cliente e apaga o do Visitante, na mesma transação.

#### `itens_carrinho`

| Coluna | Tipo | Nulo? | Padrão | Restrições | Descrição |
|---|---|---|---|---|---|
| `id` | `uuid` | não | `uuidv7()` | PK | |
| `carrinho_id` | `uuid` | não | | FK `carrinhos(id) ON DELETE CASCADE` | |
| `produto_id` | `uuid` | não | | FK `produtos(id)` | |
| `quantidade` | `integer` | não | | `CHECK (quantidade > 0)` | O teto de RN-PED-03 é configurável e por isso é conferido pela API. |
| `preco_referencia_centavos` | `bigint` | não | | `CHECK (preco_referencia_centavos > 0)` | Preço vigente quando o item foi adicionado. Serve só para o aviso de RN-CAR-02 e nunca entra em cálculo: o Carrinho sempre mostra o preço vigente (RN-CAR-01). |
| `criado_em` | `timestamptz` | não | `now()` | | |
| `atualizado_em` | `timestamptz` | não | `now()` | | |

| Restrição ou índice | Definição | Garante |
|---|---|---|
| `uq_itens_carrinho_produto` | `UNIQUE (carrinho_id, produto_id)` | UC-CAR-01 2a (o mesmo Produto soma a quantidade, não duplica) |

Conforme RN-CAR-01 e RN-CAR-02, `preco_referencia_centavos` serve apenas para exibir o aviso de alteração de preço e nunca entra em cálculo: todo cálculo usa o preço vigente (RN-PRC-03).

#### `itens_lista_desejos`

| Coluna | Tipo | Nulo? | Padrão | Restrições | Descrição |
|---|---|---|---|---|---|
| `id` | `uuid` | não | `uuidv7()` | PK | |
| `cliente_id` | `uuid` | não | | FK `usuarios(id)` | Dono da Lista de Desejos. |
| `produto_id` | `uuid` | não | | FK `produtos(id)` | Continua na lista mesmo Desativado (RN-CAR-07). |
| `criado_em` | `timestamptz` | não | `now()` | | Ordem de exibição. |

| Restrição ou índice | Definição | Garante |
|---|---|---|
| `uq_itens_lista_desejos` | `UNIQUE (cliente_id, produto_id)` | RN-CAR-06 (sem repetição), UC-CAR-02 2a |

O teto de 100 Produtos (RN-CAR-06) é conferido pela API, que trava a linha do Cliente em `usuarios` com `FOR UPDATE` antes de contar, para que duas inclusões simultâneas não passem do limite.

#### `revisoes_pedido`

Retrato da tela de revisão guardado no servidor (Marco 3, decisão de 01/12/2026). Quando os valores mudam entre a revisão e a confirmação, o `409 VALORES_ALTERADOS` usa esse retrato para dizer o que mudou em `novosValores.alteracoes` (RN-PED-06). O dado é efêmero: expira em 30 minutos.

| Coluna | Tipo | Nulo? | Padrão | Restrições | Descrição |
|---|---|---|---|---|---|
| `id` | `uuid` | não | `uuidv7()` | PK | |
| `cliente_id` | `uuid` | não | | FK `usuarios(id)` `ON DELETE CASCADE` | Cliente que revisou. |
| `revisao_hash` | `text` | não | | | O `revisaoHash` devolvido pela revisão. |
| `retrato` | `jsonb` | não | | | Itens (`produtoId`, `quantidade`, `precoUnitarioCentavos`, `promocaoId`) e os totais mostrados. |
| `criado_em` | `timestamptz` | não | `now()` | | |
| `expira_em` | `timestamptz` | não | | | A revisão grava ou renova o retrato por 30 minutos. |

| Restrição ou índice | Definição | Garante |
|---|---|---|
| `uq_revisoes_pedido` | `UNIQUE (cliente_id, revisao_hash)` | Um retrato por revisão do Cliente (upsert). |
| `ix_revisoes_pedido_expira_em` | `(expira_em)` | Limpeza dos retratos vencidos, feita pela própria revisão (até 100 por chamada). |

### 3.5 Pedido e Pagamento

#### `pedidos`

O Pedido guarda a cópia de tudo o que valia na criação (RN-PED-02). Nada nele é recalculado a partir do Produto, do Cupom, do Endereço ou da configuração atual.

| Coluna | Tipo | Nulo? | Padrão | Restrições | Descrição |
|---|---|---|---|---|---|
| `id` | `uuid` | não | `uuidv7()` | PK | |
| `numero` | `bigint` | não | `GENERATED ALWAYS AS IDENTITY (START WITH 100001)` | `uq_pedidos_numero` | Número mostrado ao Cliente e no comprovante (RN-PED-10, UC-ADM-08). |
| `cliente_id` | `uuid` | não | | FK `usuarios(id)` | |
| `status` | `status_pedido` | não | `'AGUARDANDO_PAGAMENTO'` | domínio, `ck_pedidos_*` | Status do Pedido (RN-PED-08). |
| `forma_pagamento` | `forma_pagamento` | não | | domínio | Forma escolhida na criação (RN-PAG-01). Uma nova tentativa pode trocar cartão por PIX (RN-PAG-04), e a forma de cada tentativa fica em `pagamentos.forma`. |
| `parcelas` | `smallint` | não | `1` | `ck_pedidos_parcelas` | Parcelas escolhidas na criação (RN-PAG-02). |
| `subtotal_centavos` | `bigint` | não | | `CHECK (subtotal_centavos > 0)` | Soma dos itens com o preço vigente (RN-PRC-10, passo 1). |
| `desconto_cupom_centavos` | `bigint` | não | `0` | `ck_pedidos_desconto` | Desconto do Cupom (RN-PRC-10, passo 2). |
| `cupom_codigo` | `citext` | sim | | `ck_pedidos_desconto` | Cópia do código do Cupom aplicado (RN-PED-02). A ligação com o Cupom está em `usos_cupom`. |
| `frete_centavos` | `bigint` | não | | `CHECK (frete_centavos >= 0)` | Frete cobrado (RN-PRC-10, passo 3). |
| `frete_gratis` | `boolean` | não | `false` | `ck_pedidos_frete_gratis` | O subtotal com desconto passou do valor de Frete grátis (RN-FRT-04). |
| `total_centavos` | `bigint` | não | | `ck_pedidos_total`, `uq_pedidos_id_total` | Total do Pedido (RN-PRC-10, passo 4). |
| `peso_total_gramas` | `integer` | não | | `CHECK (peso_total_gramas > 0)` | Soma de peso vezes quantidade (RN-FRT-03). |
| `regiao_frete_digito` | `char(1)` | não | | `ck_pedidos_regiao` | Região de Frete usada no cálculo (RN-FRT-05). |
| `prazo_entrega_dias_uteis` | `smallint` | não | | `CHECK (prazo_entrega_dias_uteis > 0)` | Prazo de entrega copiado da Região de Frete (RN-PED-02). |
| `entrega_destinatario` | `varchar(120)` | não | | | Cópia do Endereço de Entrega (RN-PED-02, RN-FRT-06). |
| `entrega_cep` | `cep` | não | | domínio | |
| `entrega_logradouro` | `varchar(200)` | não | | | |
| `entrega_numero` | `varchar(20)` | não | | | |
| `entrega_complemento` | `varchar(100)` | sim | | | |
| `entrega_bairro` | `varchar(100)` | não | | | |
| `entrega_cidade` | `varchar(100)` | não | | | |
| `entrega_uf` | `uf` | não | | domínio | |
| `prazo_pagamento_em` | `timestamptz` | não | | `ck_pedidos_prazo` | Fim do Prazo de Pagamento: criação mais 30 minutos para PIX e cartão, mais 3 dias para boleto (RN-PAG-03). Nunca é renovado. |
| `pago_em` | `timestamptz` | sim | | `ck_pedidos_pago` | Quando o Pedido passou a Pago. Base da receita do painel (UC-ADM-11) e do atraso (RN-LOG-06). |
| `enviado_em` | `timestamptz` | sim | | `ck_pedidos_envio` | Quando passou a Enviado. |
| `entregue_em` | `timestamptz` | sim | | `ck_pedidos_entregue` | Quando passou a Entregue. |
| `cancelado_em` | `timestamptz` | sim | | `ck_pedidos_cancelado` | Quando passou a Cancelado. |
| `motivo_cancelamento` | `text` | sim | | | Motivo mostrado ao Cliente (UC-COM-05 4a). Obrigatório quando quem cancela é o Administrador (RN-CAN-02, ver `historico_pedido`). |
| `transportadora` | `text` | sim | | `ck_pedidos_transportadora` | Transportadora escolhida no envio (RN-LOG-01). |
| `codigo_rastreio` | `varchar(50)` | sim | | `ck_pedidos_envio` | Código de Rastreio (RN-LOG-01). |
| `criado_em` | `timestamptz` | não | `now()` | | Início do Prazo de Pagamento (RN-PAG-03). |
| `atualizado_em` | `timestamptz` | não | `now()` | | |

| Restrição ou índice | Definição | Garante |
|---|---|---|
| `uq_pedidos_numero` | `UNIQUE (numero)` | RN-PED-10 |
| `uq_pedidos_id_total` | `UNIQUE (id, total_centavos)` | Alvo de `fk_pagamentos_pedido_valor` |
| `ck_pedidos_total` | `CHECK (total_centavos = subtotal_centavos - desconto_cupom_centavos + frete_centavos)` | RN-PRC-10 |
| `ck_pedidos_desconto` | `CHECK (desconto_cupom_centavos >= 0 AND desconto_cupom_centavos <= subtotal_centavos AND (cupom_codigo IS NOT NULL OR desconto_cupom_centavos = 0))` | RN-PRC-09 (o desconto nunca passa dos itens), RN-PRC-06 |
| `ck_pedidos_frete_gratis` | `CHECK (NOT frete_gratis OR frete_centavos = 0)` | RN-FRT-04 |
| `ck_pedidos_parcelas` | `CHECK (parcelas BETWEEN 1 AND 12 AND (forma_pagamento = 'CARTAO_CREDITO' OR parcelas = 1))` | RN-PAG-02 (até 12x; PIX e boleto à vista) |
| `ck_pedidos_regiao` | `CHECK (regiao_frete_digito = left(entrega_cep, 1))` | RN-FRT-01, RN-FRT-05 |
| `ck_pedidos_prazo` | `CHECK (prazo_pagamento_em > criado_em)` | RN-PAG-03 |
| `ck_pedidos_pago` | `CHECK (status NOT IN ('PAGO', 'EM_SEPARACAO', 'ENVIADO', 'ENTREGUE') OR pago_em IS NOT NULL)` | RN-PED-08 |
| `ck_pedidos_envio` | `CHECK (status NOT IN ('ENVIADO', 'ENTREGUE') OR (enviado_em IS NOT NULL AND transportadora IS NOT NULL AND codigo_rastreio IS NOT NULL))` | RN-LOG-01 |
| `ck_pedidos_transportadora` | `CHECK (transportadora IN ('CORREIOS', 'JADLOG', 'LOGGI', 'ENTREGA_PROPRIA'))` | RN-LOG-01, D-18 |
| `ck_pedidos_entregue` | `CHECK (status <> 'ENTREGUE' OR entregue_em IS NOT NULL)` | RN-LOG-05 |
| `ck_pedidos_cancelado` | `CHECK ((status = 'CANCELADO') = (cancelado_em IS NOT NULL))` | RN-PED-08 |
| `ck_pedidos_cancelado_antes_envio` | `CHECK (NOT (status = 'CANCELADO' AND enviado_em IS NOT NULL))` | RN-CAN-05 (ninguém cancela depois de Enviado) |
| `ix_pedidos_expiracao` | `(status, prazo_pagamento_em) WHERE status = 'AGUARDANDO_PAGAMENTO'` | ADR-0009, RN-PAG-03 (job de expiração com `FOR UPDATE SKIP LOCKED`) |
| `ix_pedidos_cliente` | `(cliente_id, criado_em DESC, id DESC)` | UC-COM-05 (Meus Pedidos com cursor), RN-CON-08, RN-PED-04 (contar os Pedidos em Aguardando Pagamento do Cliente), RN-LEG-08 |
| `ix_pedidos_status` | `(status, criado_em DESC)` | UC-ADM-08 (filtro por Status), UC-ADM-11 (Pedidos por Status), fila do Operador Logístico |
| `ix_pedidos_pago_em` | `(pago_em) WHERE pago_em IS NOT NULL` | UC-ADM-11 (receita do dia e do mês), RN-LOG-06 (Pedidos atrasados) |

As transições de Status (RN-PED-08) são feitas pela API com `UPDATE pedidos SET status = $novo WHERE id = $1 AND status = $esperado`. Se nenhuma linha muda, outro processo mudou o Status antes, como no UC-COM-06 4a. Os limites de RN-PED-03 e RN-PED-04 são configuráveis e conferidos pela API dentro da transação de criação, com a linha do Cliente travada.

#### `itens_pedido`

| Coluna | Tipo | Nulo? | Padrão | Restrições | Descrição |
|---|---|---|---|---|---|
| `id` | `uuid` | não | `uuidv7()` | PK | |
| `pedido_id` | `uuid` | não | | FK `pedidos(id)` | |
| `produto_id` | `uuid` | não | | FK `produtos(id)` | O Produto nunca é apagado, então a ligação nunca quebra (RN-CAT-07). |
| `produto_nome` | `varchar(200)` | não | | | Cópia do nome (RN-PED-02). |
| `produto_marca` | `varchar(80)` | não | | | Cópia da marca. |
| `quantidade` | `integer` | não | | `CHECK (quantidade > 0)` | |
| `preco_unitario_original_centavos` | `bigint` | não | | `ck_itens_pedido_preco` | Cópia do preço do Produto, sem Promoção. Mostra o preço riscado no comprovante. |
| `preco_unitario_centavos` | `bigint` | não | | `ck_itens_pedido_preco` | Preço vigente na criação (RN-PRC-03). |
| `promocao_id` | `uuid` | sim | | FK `promocoes(id)` | Promoção aplicada, se houver (RN-PED-02). |
| `desconto_cupom_centavos` | `bigint` | não | `0` | `ck_itens_pedido_total` | Parte do desconto do Cupom que coube a este item, com a diferença de centavos no primeiro item (RN-PRC-12). |
| `total_centavos` | `bigint` | não | | `ck_itens_pedido_total` | Preço vigente vezes quantidade, menos o desconto do Cupom. |
| `peso_unitario_gramas` | `integer` | não | | `CHECK (peso_unitario_gramas > 0)` | Cópia do peso usado no Frete (RN-FRT-03). |
| `criado_em` | `timestamptz` | não | `now()` | | |

| Restrição ou índice | Definição | Garante |
|---|---|---|
| `uq_itens_pedido_produto` | `UNIQUE (pedido_id, produto_id)` | Um item por Produto no Pedido, base de RN-PED-03 |
| `ck_itens_pedido_preco` | `CHECK (preco_unitario_centavos > 0 AND ((promocao_id IS NULL AND preco_unitario_centavos = preco_unitario_original_centavos) OR (promocao_id IS NOT NULL AND preco_unitario_centavos < preco_unitario_original_centavos)))` | RN-PRC-01, RN-PRC-03 |
| `ck_itens_pedido_total` | `CHECK (desconto_cupom_centavos >= 0 AND desconto_cupom_centavos <= preco_unitario_centavos * quantidade AND total_centavos = preco_unitario_centavos * quantidade - desconto_cupom_centavos)` | RN-PRC-09, RN-PRC-10 |
| `ix_itens_pedido_produto` | `(produto_id)` | RN-AVA-01 (conferir se o Cliente tem Pedido Entregue com o Produto) |
| `tg_itens_pedido_imutavel` | gatilho `impedir_alteracao()` | RN-PED-02 (o Pedido não muda se o Produto mudar) |

A soma dos itens igual ao subtotal do Pedido envolve várias linhas e é garantida pela API, que calcula tudo no servidor (RN-PRC-13).

#### `historico_pedido`

Cada mudança de Status, com data, autor e observação (RN-PED-09). É o que o Cliente vê como linha do tempo.

| Coluna | Tipo | Nulo? | Padrão | Restrições | Descrição |
|---|---|---|---|---|---|
| `id` | `uuid` | não | `uuidv7()` | PK | |
| `pedido_id` | `uuid` | não | | FK `pedidos(id)` | |
| `status_anterior` | `status_pedido` | sim | | `ck_historico_transicao` | Nulo só na linha de criação. |
| `status_novo` | `status_pedido` | não | | `ck_historico_transicao` | |
| `autor_id` | `uuid` | sim | | FK `usuarios(id)`, `ck_historico_autor` | Quem fez a mudança. Nulo quando o autor é o Sistema (pagamento aprovado, prazo vencido). |
| `autor_papel` | `text` | não | | `ck_historico_autor` | `CLIENTE`, `ADMINISTRADOR`, `OPERADOR_LOGISTICO` ou `SISTEMA`. É uma cópia, porque o papel do Usuário pode mudar depois (UC-ADM-07 *a). |
| `observacao` | `text` | sim | | `ck_historico_motivo_admin` | Motivo do cancelamento, observação da liberação de Ocorrência (UC-ADM-09, passo 4) etc. |
| `criado_em` | `timestamptz` | não | `now()` | | Data da mudança. |

| Restrição ou índice | Definição | Garante |
|---|---|---|
| `ck_historico_autor` | `CHECK (autor_papel IN ('CLIENTE', 'ADMINISTRADOR', 'OPERADOR_LOGISTICO', 'SISTEMA') AND (autor_papel = 'SISTEMA') = (autor_id IS NULL))` | RN-PED-09 |
| `ck_historico_transicao` | ver abaixo | RN-PED-08 (só as transições da tabela, cada uma pelo papel certo) |
| `ck_historico_motivo_admin` | `CHECK (status_novo <> 'CANCELADO' OR autor_papel <> 'ADMINISTRADOR' OR observacao IS NOT NULL)` | RN-CAN-02 |
| `ix_historico_pedido` | `(pedido_id, criado_em)` | UC-COM-05 passo 4 (linha do tempo) |
| `tg_historico_pedido_imutavel` | gatilho `impedir_alteracao()` | RN-PED-09 |

```sql
ALTER TABLE historico_pedido ADD CONSTRAINT ck_historico_transicao CHECK ((
     (status_anterior IS NULL AND status_novo = 'AGUARDANDO_PAGAMENTO' AND autor_papel = 'CLIENTE')
  OR (status_anterior = status_novo AND observacao IS NOT NULL AND autor_papel = 'ADMINISTRADOR')
  OR (status_anterior, status_novo, autor_papel) IN (
       ('AGUARDANDO_PAGAMENTO', 'PAGO',         'SISTEMA'),
       ('AGUARDANDO_PAGAMENTO', 'CANCELADO',    'CLIENTE'),
       ('AGUARDANDO_PAGAMENTO', 'CANCELADO',    'ADMINISTRADOR'),
       ('AGUARDANDO_PAGAMENTO', 'CANCELADO',    'SISTEMA'),
       ('PAGO',                 'EM_SEPARACAO', 'OPERADOR_LOGISTICO'),
       ('PAGO',                 'CANCELADO',    'CLIENTE'),
       ('PAGO',                 'CANCELADO',    'ADMINISTRADOR'),
       ('EM_SEPARACAO',         'CANCELADO',    'CLIENTE'),
       ('EM_SEPARACAO',         'CANCELADO',    'ADMINISTRADOR'),
       ('EM_SEPARACAO',         'ENVIADO',      'OPERADOR_LOGISTICO'),
       ('ENVIADO',              'ENTREGUE',     'OPERADOR_LOGISTICO')
     )
) IS TRUE);
```

A linha com `status_anterior = status_novo` registra a observação de uma Ocorrência liberada, que não muda o Status (RN-LOG-03, UC-ADM-09). Este `CHECK` garante que o Histórico só registra transições válidas. Ele não impede um `UPDATE` direto em `pedidos.status` sem Histórico, e é por isso que a API faz as duas escritas na mesma transação.

#### `pagamentos`

Cada tentativa de pagar um Pedido (RN-PAG-04). O Pagamento tem um ciclo próprio, separado do Status do Pedido (pesquisa 02).

| Coluna | Tipo | Nulo? | Padrão | Restrições | Descrição |
|---|---|---|---|---|---|
| `id` | `uuid` | não | `uuidv7()` | PK | |
| `pedido_id` | `uuid` | não | | `fk_pagamentos_pedido_valor` | |
| `forma` | `forma_pagamento` | não | | domínio | Forma desta tentativa (RN-PAG-04). |
| `status` | `text` | não | `'PENDENTE'` | `ck_pagamentos_status`, `tg_pagamentos_transicao` | `PENDENTE`, `APROVADO`, `RECUSADO`, `EXPIRADO`, `CANCELADO` ou `ESTORNADO`. |
| `valor_centavos` | `bigint` | não | | `fk_pagamentos_pedido_valor`, `uq_pagamentos_id_valor` | Sempre o total do Pedido. |
| `parcelas` | `smallint` | não | `1` | `ck_pagamentos_parcelas` | RN-PAG-02. |
| `referencia_externa` | `varchar(100)` | sim | | `uq_pagamentos_referencia` | Identificador do Pagamento no gateway (ADR-0003). Preenchido quando o gateway responde. |
| `cartao_bandeira` | `varchar(20)` | sim | | `ck_pagamentos_cartao` | Bandeira, a única informação do cartão além dos 4 últimos dígitos (RN-PAG-09). |
| `cartao_ultimos4` | `char(4)` | sim | | `ck_pagamentos_cartao` | Os 4 últimos dígitos. Número completo e CVV nunca são gravados (RN-PAG-09, RNF-SEG-15). |
| `pix_copia_e_cola` | `text` | sim | | | Código PIX. O QR Code é gerado a partir dele na tela (UC-COM-02). |
| `boleto_linha_digitavel` | `varchar(60)` | sim | | | Linha digitável do boleto (UC-COM-04). O PDF e o código de barras são gerados a partir dela. |
| `expira_em` | `timestamptz` | sim | | `ck_pagamentos_expira` | Expiração do PIX ou vencimento do boleto, igual ao fim do Prazo de Pagamento (UC-COM-02, UC-COM-04). |
| `motivo_recusa` | `varchar(200)` | sim | | `ck_pagamentos_recusa` | Motivo mostrado ao Cliente (UC-COM-03 4a). |
| `aprovado_em` | `timestamptz` | sim | | `ck_pagamentos_aprovado` | |
| `duplicado_para_estorno` | `boolean` | não | `false` | `uq_pagamentos_aprovado` | `true` quando um segundo Pagamento é aprovado num Pedido já Pago e aguarda Estorno automático por webhook (RN-PAG-08, D-46, D-54). |
| `criado_em` | `timestamptz` | não | `now()` | | |
| `atualizado_em` | `timestamptz` | não | `now()` | | |

| Restrição ou índice | Definição | Garante |
|---|---|---|
| `fk_pagamentos_pedido_valor` | `FOREIGN KEY (pedido_id, valor_centavos) REFERENCES pedidos (id, total_centavos)` | RN-PRC-13 (o valor cobrado é o total calculado do Pedido) |
| `uq_pagamentos_id_valor` | `UNIQUE (id, valor_centavos)` | Alvo de `fk_estornos_pagamento_valor` |
| `uq_pagamentos_referencia` | `UNIQUE (referencia_externa)` | ADR-0008 (o webhook encontra um Pagamento só) |
| `uq_pagamentos_aprovado` | `UNIQUE (pedido_id) WHERE status = 'APROVADO' AND NOT duplicado_para_estorno` | RN-PAG-05 (no máximo um Pagamento aprovado principal por Pedido), permitindo registrar um segundo Pagamento confirmado para Estorno automático enquanto aguarda o webhook `ESTORNO_CONCLUIDO` (RN-PAG-08, D-46, D-54) |
| `uq_pagamentos_pendente` | `UNIQUE (pedido_id) WHERE status = 'PENDENTE'` | RN-PAG-05 (enquanto houver um pendente, não pode haver outro), UC-COM-02 e UC-COM-04 (garantia mínima) |
| `ck_pagamentos_status` | `CHECK (status IN ('PENDENTE', 'APROVADO', 'RECUSADO', 'EXPIRADO', 'CANCELADO', 'ESTORNADO'))` | RN-PAG-04 a RN-PAG-08 |
| `ck_pagamentos_parcelas` | `CHECK (parcelas BETWEEN 1 AND 12 AND (forma = 'CARTAO_CREDITO' OR parcelas = 1))` | RN-PAG-02 |
| `ck_pagamentos_cartao` | `CHECK ((forma = 'CARTAO_CREDITO') = (cartao_bandeira IS NOT NULL AND cartao_ultimos4 IS NOT NULL) AND (cartao_ultimos4 IS NULL OR cartao_ultimos4 ~ '^[0-9]{4}$'))` | RN-PAG-09 |
| `ck_pagamentos_expira` | `CHECK (forma = 'CARTAO_CREDITO' OR expira_em IS NOT NULL)` | RN-PAG-03 |
| `ck_pagamentos_recusa` | `CHECK (status <> 'RECUSADO' OR motivo_recusa IS NOT NULL)` | UC-COM-03 4a |
| `ck_pagamentos_aprovado` | `CHECK (status NOT IN ('APROVADO', 'ESTORNADO') OR aprovado_em IS NOT NULL)` | RN-PAG-07 |
| `ix_pagamentos_pedido` | `(pedido_id, criado_em)` | UC-ADM-08 passo 3 (tentativas do Pedido, inclusive as recusadas) |
| `tg_pagamentos_transicao` | gatilho `BEFORE UPDATE OF status`, ver abaixo | RN-PAG-07 (as transições só avançam), RN-PAG-08 |

```sql
CREATE FUNCTION validar_transicao_pagamento() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF (OLD.status, NEW.status) NOT IN (
       ('PENDENTE',  'APROVADO'), ('PENDENTE', 'RECUSADO'),
       ('PENDENTE',  'EXPIRADO'), ('PENDENTE', 'CANCELADO'),
       ('EXPIRADO',  'APROVADO'), ('CANCELADO', 'APROVADO'),  -- confirmação tardia (RN-PAG-08, D-55)
       ('APROVADO',  'ESTORNADO')) THEN
    RAISE EXCEPTION 'Transição de Pagamento inválida: % para %', OLD.status, NEW.status
      USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END $$;

CREATE TRIGGER tg_pagamentos_transicao
  BEFORE UPDATE OF status ON pagamentos
  FOR EACH ROW WHEN (OLD.status IS DISTINCT FROM NEW.status)
  EXECUTE FUNCTION validar_transicao_pagamento();
```

Na confirmação tardia depois do cancelamento do Pedido, o Pagamento passa de `EXPIRADO` ou `CANCELADO` para `APROVADO` e depois para `ESTORNADO` na conclusão do Estorno, mantendo o Pedido Cancelado (RN-PAG-08, D-55, ADR-0009). O mesmo Estorno automático se aplica se um segundo Pagamento for confirmado num Pedido já Pago (RN-PAG-08, D-54). O índice `uq_pagamentos_aprovado` só vê o `APROVADO`, então um Pagamento que já foi estornado não impede o registro de outra confirmação tardia, que também é estornada.

#### `estornos`

| Coluna | Tipo | Nulo? | Padrão | Restrições | Descrição |
|---|---|---|---|---|---|
| `id` | `uuid` | não | `uuidv7()` | PK | |
| `pagamento_id` | `uuid` | não | | `fk_estornos_pagamento_valor` | Pagamento aprovado que está sendo devolvido, pelo mesmo meio (RN-CAN-03). |
| `valor_centavos` | `bigint` | não | | `fk_estornos_pagamento_valor` | Sempre o valor total pago (RN-CAN-03). |
| `status` | `text` | não | `'SOLICITADO'` | `CHECK (status IN ('SOLICITADO', 'CONCLUIDO', 'FALHOU'))` | |
| `motivo` | `text` | não | | `CHECK (char_length(btrim(motivo)) > 0)` | Cancelamento pelo Cliente, pelo Administrador, ou confirmação depois do cancelamento (RN-CAN-03, RN-PAG-08). |
| `solicitado_por_id` | `uuid` | sim | | FK `usuarios(id)` | Quem cancelou o Pedido. Nulo quando o Estorno é do Sistema (RN-PAG-08). |
| `referencia_externa` | `varchar(100)` | sim | | `UNIQUE` | Identificador do Estorno no gateway. |
| `concluido_em` | `timestamptz` | sim | | `ck_estornos_conclusao` | |
| `criado_em` | `timestamptz` | não | `now()` | | |
| `atualizado_em` | `timestamptz` | não | `now()` | | |

| Restrição ou índice | Definição | Garante |
|---|---|---|
| `fk_estornos_pagamento_valor` | `FOREIGN KEY (pagamento_id, valor_centavos) REFERENCES pagamentos (id, valor_centavos)` | RN-CAN-03 (o Estorno é do valor total pago) |
| `uq_estornos_um_por_pagamento` | `UNIQUE (pagamento_id)` | RN-CAN-03 (um único Estorno por Pagamento; o total estornado nunca passa do valor pago), UC-COM-06 e UC-ADM-08 (cancelar duas vezes não gera dois Estornos) |
| `ck_estornos_conclusao` | `CHECK ((status = 'CONCLUIDO') = (concluido_em IS NOT NULL))` | RN-CAN-03 |

O Estorno não tem endpoint próprio e usa o próprio `id` como chave de idempotência na chamada ao gateway (ADR-0007). Um Estorno pendente ou em `FALHOU` é tentado novamente na mesma linha pelo job a cada minuto com `FOR UPDATE SKIP LOCKED`, sem limite de tentativas, voltando a `SOLICITADO` com o mesmo `id` até a chegada do webhook `ESTORNO_CONCLUIDO` (D-46, D-57).

### 3.6 Estoque

#### `movimentacoes_estoque`

Registro permanente de cada mudança no Estoque (RN-EST-02, ADR-0005). Gravada na mesma transação que muda `produtos.estoque`.

| Coluna | Tipo | Nulo? | Padrão | Restrições | Descrição |
|---|---|---|---|---|---|
| `id` | `uuid` | não | `uuidv7()` | PK | |
| `produto_id` | `uuid` | não | | FK `produtos(id)` | |
| `tipo` | `text` | não | | `ck_movimentacoes_tipo` | `ENTRADA`, `RESERVA`, `DEVOLUCAO` ou `AJUSTE` (RN-EST-02). |
| `quantidade` | `integer` | não | | `ck_movimentacoes_sinal` | Quanto o Estoque mudou: positiva na entrada e na devolução, negativa na Reserva, e com qualquer sinal no ajuste. Nunca zero (RN-EST-02). |
| `estoque_resultante` | `integer` | não | | `CHECK (estoque_resultante >= 0)` | Estoque do Produto logo depois desta Movimentação. Permite conferir o histórico sem somar a tabela inteira. |
| `motivo` | `varchar(500)` | não | | `CHECK (char_length(btrim(motivo)) > 0)` | Motivo informado pelo Administrador (RN-EST-05) ou gerado pelo sistema ("Pedido 100123"). |
| `pedido_id` | `uuid` | sim | | FK `pedidos(id)`, `ck_movimentacoes_pedido` | `1764374403000-CarrinhosEPedidos.ts` substitui o `CHECK` temporário do Marco 1 pela FK para `pedidos(id)`. |
| `autor_id` | `uuid` | sim | | FK `usuarios(id)`, `ck_movimentacoes_autor` | Quem fez: o Administrador na entrada e no ajuste, o Cliente na Reserva e no cancelamento dele. Nulo quando o autor é o Sistema (expiração, ADR-0009). |
| `criado_em` | `timestamptz` | não | `now()` | | |

| Restrição ou índice | Definição | Garante |
|---|---|---|
| `ck_movimentacoes_tipo` | `CHECK (tipo IN ('ENTRADA', 'RESERVA', 'DEVOLUCAO', 'AJUSTE'))` | RN-EST-02 |
| `ck_movimentacoes_sinal` | `CHECK (quantidade <> 0 AND ((tipo IN ('ENTRADA', 'DEVOLUCAO') AND quantidade > 0) OR (tipo = 'RESERVA' AND quantidade < 0) OR tipo = 'AJUSTE'))` | RN-EST-02 |
| `ck_movimentacoes_pedido` | `CHECK ((tipo IN ('RESERVA', 'DEVOLUCAO')) = (pedido_id IS NOT NULL))` | RN-EST-03, RN-EST-04 |
| `fk_movimentacoes_pedido` | `FOREIGN KEY (pedido_id) REFERENCES pedidos(id) ON DELETE RESTRICT` | Reservas e devoluções apontam para um Pedido existente. |
| `ck_movimentacoes_autor` | `CHECK (tipo NOT IN ('ENTRADA', 'AJUSTE') OR autor_id IS NOT NULL)` | RN-EST-05 (o ajuste manual tem autor; o papel Administrador é conferido pela API) |
| `uq_movimentacoes_reserva` | `UNIQUE (pedido_id, produto_id) WHERE tipo = 'RESERVA'` | RN-EST-03 (uma Reserva por item do Pedido) |
| `uq_movimentacoes_devolucao` | `UNIQUE (pedido_id, produto_id) WHERE tipo = 'DEVOLUCAO'` | RN-EST-04, UC-COM-06 4b (cancelar de novo não devolve o Estoque duas vezes) |
| `ix_movimentacoes_produto` | `(produto_id, criado_em DESC)` | UC-ADM-03 passo 1 (histórico de Movimentações do Produto) |
| `tg_movimentacoes_estoque_imutavel` | gatilho `impedir_alteracao()` | RN-EST-02 (nunca alterada nem excluída) |

O Estoque fica em `produtos.estoque`, com `CHECK (estoque >= 0)`, e cada mudança grava uma linha aqui na mesma transação (ADR-0005). A [seção 4.1](#41-reserva-de-estoque-na-criação-do-pedido) mostra a Reserva, e a [seção 4.2](#42-conferência-do-estoque) mostra a consulta que confere se o Estoque é a soma das Movimentações (RN-EST-01).

### 3.7 Logística

#### `enderecos_entrega`

| Coluna | Tipo | Nulo? | Padrão | Restrições | Descrição |
|---|---|---|---|---|---|
| `id` | `uuid` | não | `uuidv7()` | PK | |
| `cliente_id` | `uuid` | não | | FK `usuarios(id)` | Dono do Endereço de Entrega (RN-CON-08). |
| `apelido` | `varchar(40)` | não | | `CHECK (char_length(btrim(apelido)) > 0)` | Nome dado pelo Cliente, como "Casa" (UC-CON-06, passo 4). |
| `destinatario` | `varchar(120)` | não | | `CHECK (char_length(btrim(destinatario)) > 0)` | Quem recebe. |
| `cep` | `cep` | não | | domínio | Também define a Região de Frete (RN-FRT-05). |
| `logradouro` | `varchar(200)` | não | | | Preenchido pelo ViaCEP ou à mão (D-24, UC-CON-06 3a). |
| `numero` | `varchar(20)` | não | | | |
| `complemento` | `varchar(100)` | sim | | | |
| `bairro` | `varchar(100)` | não | | | |
| `cidade` | `varchar(100)` | não | | | |
| `uf` | `uf` | não | | domínio | UC-CON-06 5a (UF inválida). |
| `padrao` | `boolean` | não | `false` | `uq_enderecos_padrao` | Endereço sugerido no checkout (RN-FRT-06, UC-COM-01 passo 2). |
| `criado_em` | `timestamptz` | não | `now()` | | |
| `atualizado_em` | `timestamptz` | não | `now()` | | |

| Restrição ou índice | Definição | Garante |
|---|---|---|
| `uq_enderecos_padrao` | `UNIQUE (cliente_id) WHERE padrao` | RN-FRT-06 (um Endereço padrão) |
| `ix_enderecos_cliente` | `(cliente_id)` | UC-CON-06, RN-CON-08 |

O teto de 5 Endereços (RN-FRT-06) e a escolha de um novo padrão quando o padrão é excluído (UC-CON-06 1c) são da API, com a linha do Cliente travada.

#### `regioes_frete`

| Coluna | Tipo | Nulo? | Padrão | Restrições | Descrição |
|---|---|---|---|---|---|
| `id` | `uuid` | não | `uuidv7()` | PK | |
| `digito_cep` | `char(1)` | não | | `uq_regioes_digito`, `CHECK (digito_cep ~ '^[0-9]$')` | Primeiro dígito do CEP (RN-FRT-01). |
| `prazo_entrega_dias_uteis` | `smallint` | não | | `CHECK (prazo_entrega_dias_uteis > 0)` | Prazo de entrega da Região (RN-FRT-02). |
| `criado_em` | `timestamptz` | não | `now()` | | |
| `atualizado_em` | `timestamptz` | não | `now()` | | |

| Restrição ou índice | Definição | Garante |
|---|---|---|
| `uq_regioes_digito` | `UNIQUE (digito_cep)` | RN-FRT-01 (com o `CHECK`, no máximo 10 Regiões, uma por dígito) |

As 10 Regiões (dígitos `0` a `9`) são criadas pela migração manual `1764374401000-CatalogoEFrete.ts`. A API não oferece criar nem excluir Região, só editar o prazo e as faixas (UC-ADM-06). As faixas ficam disponíveis após a execução do seed, ainda pendente no Marco 1.

#### `faixas_frete`

| Coluna | Tipo | Nulo? | Padrão | Restrições | Descrição |
|---|---|---|---|---|---|
| `id` | `uuid` | não | `uuidv7()` | PK | |
| `regiao_frete_id` | `uuid` | não | | FK `regioes_frete(id)` | |
| `peso_min_gramas` | `integer` | não | | `CHECK (peso_min_gramas >= 0)` | Início da faixa, incluído. |
| `peso_max_gramas` | `integer` | sim | | `ck_faixas_intervalo` | Fim da faixa, não incluído. Nulo na última faixa, que não tem limite superior (RN-FRT-07). |
| `valor_centavos` | `bigint` | não | | `CHECK (valor_centavos >= 0)` | Frete da faixa (RN-FRT-02). |
| `criado_em` | `timestamptz` | não | `now()` | | |
| `atualizado_em` | `timestamptz` | não | `now()` | | |

| Restrição ou índice | Definição | Garante |
|---|---|---|
| `ck_faixas_intervalo` | `CHECK (peso_max_gramas IS NULL OR peso_max_gramas > peso_min_gramas)` | RN-FRT-02 |
| `ex_faixas_sem_sobreposicao` | `EXCLUDE USING gist (regiao_frete_id WITH =, int4range(peso_min_gramas, peso_max_gramas, '[)') WITH &&)` | RN-FRT-02 (sem sobreposição), UC-ADM-06 3a |
| `uq_faixas_ultima` | `UNIQUE (regiao_frete_id) WHERE peso_max_gramas IS NULL` | RN-FRT-07 (uma só faixa sem limite superior) |

A busca da faixa usa o mesmo índice GiST: `WHERE regiao_frete_id = $1 AND int4range(peso_min_gramas, peso_max_gramas, '[)') @> $peso` (RN-FRT-03). A ausência de buracos e o começo em 0 g (RN-FRT-02, RN-FRT-07) dependem de todas as faixas da Região juntas. A API confere isso antes de gravar e substitui a tabela inteira numa transação.

#### `ocorrencias`

| Coluna | Tipo | Nulo? | Padrão | Restrições | Descrição |
|---|---|---|---|---|---|
| `id` | `uuid` | não | `uuidv7()` | PK | |
| `pedido_id` | `uuid` | não | | FK `pedidos(id)` | |
| `tipo` | `text` | não | | `CHECK (tipo IN ('ESTOQUE_DIVERGENTE', 'AVARIA', 'ENDERECO_INVALIDO'))` | RN-LOG-02. |
| `descricao` | `text` | não | | `CHECK (char_length(btrim(descricao)) > 0)` | RN-LOG-02. |
| `status` | `text` | não | `'ABERTA'` | `ck_ocorrencias_resolucao` | `ABERTA` ou `RESOLVIDA`. |
| `aberta_por_id` | `uuid` | não | | FK `usuarios(id)` | Operador Logístico que abriu (RN-LOG-02). |
| `resolucao` | `text` | sim | | `ck_ocorrencias_resolucao` | `SEPARACAO_LIBERADA` ou `PEDIDO_CANCELADO` (RN-LOG-04). |
| `observacao_resolucao` | `text` | sim | | `ck_ocorrencias_resolucao` | Obrigatória na liberação (RN-LOG-04). No cancelamento, o motivo vai para o Histórico do Pedido (RN-CAN-02). |
| `resolvida_por_id` | `uuid` | sim | | FK `usuarios(id)` | Administrador que resolveu (RN-LOG-04). |
| `resolvida_em` | `timestamptz` | sim | | | |
| `criado_em` | `timestamptz` | não | `now()` | | Abertura. |
| `atualizado_em` | `timestamptz` | não | `now()` | | |

| Restrição ou índice | Definição | Garante |
|---|---|---|
| `ck_ocorrencias_resolucao` | `CHECK ((status = 'ABERTA' AND resolucao IS NULL AND resolvida_por_id IS NULL AND resolvida_em IS NULL) OR (status = 'RESOLVIDA' AND resolucao IN ('SEPARACAO_LIBERADA', 'PEDIDO_CANCELADO') AND resolvida_por_id IS NOT NULL AND resolvida_em IS NOT NULL AND (resolucao <> 'SEPARACAO_LIBERADA' OR observacao_resolucao IS NOT NULL)))` | RN-LOG-04 |
| `ix_ocorrencias_abertas` | `(pedido_id) WHERE status = 'ABERTA'` | RN-LOG-03 (o Pedido não avança com Ocorrência aberta), UC-ADM-08 passo 2, UC-ADM-11 |
| `ix_ocorrencias_status` | `(status, criado_em DESC)` | UC-ADM-09 passo 1 |

A resolução é um `UPDATE ocorrencias SET status = 'RESOLVIDA', ... WHERE id = $1 AND status = 'ABERTA'`. Se nenhuma linha muda, outro Administrador resolveu antes (UC-ADM-09 4a). Abrir só em Pedido Pago ou Em Separação (RN-LOG-02) depende do Status do Pedido e é conferido pela API.

### 3.8 Notificações, outbox e webhooks

#### `notificacoes`

| Coluna | Tipo | Nulo? | Padrão | Restrições | Descrição |
|---|---|---|---|---|---|
| `id` | `uuid` | não | `uuidv7()` | PK | |
| `usuario_id` | `uuid` | não | | FK `usuarios(id)` | Destinatário. Cada Usuário só vê as próprias (UC-COM-08). |
| `tipo` | `text` | não | | `ck_notificacoes_tipo` | `STATUS_PEDIDO`, `PAGAMENTO_RECUSADO` e `ESTORNO_CONCLUIDO` para o Cliente (RN-NOT-01, D-59), `PEDIDO_PAGO` para o Operador Logístico (RN-NOT-02), `ESTOQUE_MINIMO` e `OCORRENCIA_ABERTA` para o Administrador (RN-NOT-03). |
| `titulo` | `varchar(120)` | não | | | |
| `texto` | `varchar(500)` | não | | | |
| `pedido_id` | `uuid` | sim | | FK `pedidos(id)` | Assunto, para o link da Notificação (UC-COM-08, passo 5). |
| `produto_id` | `uuid` | sim | | FK `produtos(id)` | |
| `ocorrencia_id` | `uuid` | sim | | `CHECK (ocorrencia_id IS NULL)` no Marco 2. FK `ocorrencias(id)` no Marco 3. | A migração de Logística substitui o `CHECK` temporário pela FK ao criar `ocorrencias`. |
| `evento_id` | `uuid` | sim | | FK `outbox_eventos(id) ON DELETE SET NULL`, `uq_notificacoes_evento` | Evento do outbox que gerou a Notificação. |
| `lida_em` | `timestamptz` | sim | | | Nulo enquanto não lida (RN-NOT-04). |
| `criado_em` | `timestamptz` | não | `now()` | | |

| Restrição ou índice | Definição | Garante |
|---|---|---|
| `ck_notificacoes_tipo` | `CHECK ((tipo IN ('STATUS_PEDIDO', 'PAGAMENTO_RECUSADO', 'ESTORNO_CONCLUIDO', 'PEDIDO_PAGO') AND pedido_id IS NOT NULL) OR (tipo = 'ESTOQUE_MINIMO' AND produto_id IS NOT NULL) OR (tipo = 'OCORRENCIA_ABERTA' AND ocorrencia_id IS NOT NULL AND pedido_id IS NOT NULL))` | RN-NOT-01 a RN-NOT-03, D-59 |
| `uq_notificacoes_evento` | `UNIQUE (evento_id, usuario_id)` | ADR-0008 (a entrega é pelo menos uma vez; publicar o mesmo evento de novo não duplica a Notificação) |
| `ix_notificacoes_usuario` | `(usuario_id, criado_em DESC)` | UC-COM-08 passo 3 |
| `ix_notificacoes_nao_lidas` | `(usuario_id) WHERE lida_em IS NULL` | UC-COM-08 passo 1 (contador do sino), extensão 4a |

#### `outbox_eventos`

Eventos gravados na mesma transação que muda o Status do Pedido, para publicação no SSE e criação das Notificações (ADR-0008). O Pagamento recusado, o Estorno concluído (D-59), o Estoque Mínimo e a Ocorrência aberta também passam pelo outbox, porque também geram Notificação (RN-NOT-01, RN-NOT-03) e chegam por SSE (D-27).

| Coluna | Tipo | Nulo? | Padrão | Restrições | Descrição |
|---|---|---|---|---|---|
| `id` | `uuid` | não | `uuidv7()` | PK | |
| `sequencia` | `bigint` | não | `GENERATED ALWAYS AS IDENTITY` | `uq_outbox_sequencia` | Ordem de publicação e `id` do evento SSE, usado no `Last-Event-ID` da reconexão (ADR-0006, ADR-0008). |
| `tipo` | `text` | não | | `CHECK (tipo IN ('PEDIDO_STATUS_ALTERADO', 'PAGAMENTO_RECUSADO', 'ESTORNO_CONCLUIDO', 'ESTOQUE_MINIMO_ATINGIDO', 'OCORRENCIA_ABERTA'))` | |
| `agregado_tipo` | `text` | não | | `CHECK (agregado_tipo IN ('PEDIDO', 'PRODUTO', 'OCORRENCIA'))` | Entidade de que o evento trata. |
| `agregado_id` | `uuid` | não | | | `id` da entidade. Não é chave estrangeira porque aponta para tabelas diferentes conforme o tipo. |
| `payload` | `jsonb` | não | | | Dados do evento: Status novo, número do Pedido etc. Sem dados de cartão nem tokens (RNF-SEG-22). |
| `publicado_em` | `timestamptz` | sim | | | Nulo enquanto o evento não foi publicado. |
| `tentativas` | `integer` | não | `0` | `CHECK (tentativas >= 0)` | Quantas vezes a publicação falhou. |
| `ultimo_erro` | `text` | sim | | | |
| `criado_em` | `timestamptz` | não | `now()` | | |

| Restrição ou índice | Definição | Garante |
|---|---|---|
| `uq_outbox_sequencia` | `UNIQUE (sequencia)` | ADR-0006 (`Last-Event-ID`) |
| `ix_outbox_pendentes` | `(sequencia) WHERE publicado_em IS NULL` | ADR-0008 (o publicador lê os pendentes em ordem com `FOR UPDATE SKIP LOCKED`) |
| `ix_outbox_agregado` | `(agregado_tipo, agregado_id, sequencia)` | ADR-0006 (reenviar os eventos de um Pedido depois de `Last-Event-ID`) |

Um job de limpeza apaga os eventos publicados há mais de 24 horas (D-45), prazo em que o `Last-Event-ID` permanece atendido. As Notificações geradas continuam, porque `notificacoes.evento_id` é `ON DELETE SET NULL`.

#### `webhook_eventos_processados`

| Coluna | Tipo | Nulo? | Padrão | Restrições | Descrição |
|---|---|---|---|---|---|
| `id` | `uuid` | não | `uuidv7()` | PK | |
| `provedor` | `varchar(40)` | não | | `uq_webhook_evento` | Gateway que enviou, como `simulador` (ADR-0003). |
| `evento_id` | `varchar(100)` | não | | `uq_webhook_evento` | Identificador do evento no provedor. |
| `tipo` | `varchar(60)` | não | | | Tipo do evento: aprovado, recusado, expirado, estorno concluído, estorno falhou (D-46). |
| `pagamento_id` | `uuid` | sim | | FK `pagamentos(id)` | Pagamento afetado. Nulo se a referência não corresponder a nenhum Pagamento. |
| `criado_em` | `timestamptz` | não | `now()` | | Recebimento. |

| Restrição ou índice | Definição | Garante |
|---|---|---|
| `uq_webhook_evento` | `UNIQUE (provedor, evento_id)` | ADR-0008, RN-PAG-06 (o mesmo aviso, recebido mais de uma vez, tem efeito uma vez só) |

O registro entra com `INSERT ... ON CONFLICT (provedor, evento_id) DO NOTHING RETURNING id`, na mesma transação que atualiza o Pagamento. Se o `RETURNING` vier vazio, é uma reentrega e a API responde `200` sem efeito. A assinatura HMAC e o limite de 5 minutos do timestamp (ADR-0008) são conferidos antes, pela API.

#### `idempotency_keys`

| Coluna | Tipo | Nulo? | Padrão | Restrições | Descrição |
|---|---|---|---|---|---|
| `id` | `uuid` | não | `uuidv7()` | PK | |
| `usuario_id` | `uuid` | não | | FK `usuarios(id)`, `uq_idempotency_usuario_chave` | Dono da chave, tirado do JWT. |
| `chave` | `uuid` | não | | `uq_idempotency_usuario_chave`, `ck_idempotency_v4` | Valor do cabeçalho `Idempotency-Key`, um UUID v4 gerado pelo BFF (ADR-0007, D-16). |
| `operacao` | `text` | não | | `CHECK (operacao IN ('CRIAR_PEDIDO', 'CRIAR_PAGAMENTO'))` | Os dois endpoints que exigem a chave (ADR-0007). |
| `corpo_hash` | `bytea` | não | | `CHECK (octet_length(corpo_hash) = 32)` | SHA-256 da operação, do recurso da rota e do corpo. Outro corpo com a mesma chave recebe `422` (ADR-0007). |
| `resposta_status` | `smallint` | não | | `CHECK (resposta_status BETWEEN 100 AND 599)` | Status HTTP gravado na mesma transação do negócio (ADR-0007, D-44). |
| `resposta_corpo` | `jsonb` | não | | | Corpo gravado, devolvido igual na repetição (ADR-0007). |
| `recurso_id` | `uuid` | sim | | | `id` do Pedido ou Pagamento criado. |
| `expira_em` | `timestamptz` | não | | `CHECK (expira_em > criado_em)` | 24 horas depois da criação (ADR-0007). |
| `criado_em` | `timestamptz` | não | `now()` | | |

| Restrição ou índice | Definição | Garante |
|---|---|---|
| `uq_idempotency_usuario_chave` | `UNIQUE (usuario_id, chave)` | ADR-0007, RN-PED-07, RN-CAN-03 |
| `ck_idempotency_v4` | `CHECK (substr(chave::text, 15, 1) = '4')` | ADR-0007 (UUID v4) |
| `ix_idempotency_expira` | `(expira_em)` | ADR-0007 (job que apaga as chaves com mais de 24 horas) |

A linha só é inserida na conclusão da transação de negócio, sem estado `EM_ANDAMENTO`, usando `pg_try_advisory_xact_lock` para requisições concorrentes (ADR-0007, D-44). O fluxo está na [seção 4.3](#43-idempotency-key).

### 3.9 Auditoria e configurações

#### `auditoria`

Trilha futura das alterações feitas no painel, com autor, data, valor anterior e valor novo (UC-ADM, introdução; pesquisa 04). No Marco 1, o consentimento atual fica em `usuarios.consentimento_marketing` e `usuarios.consentimento_marketing_em`; o histórico das mudanças será registrado em `auditoria` quando essa trilha for implementada. Não há tabela `consentimentos_marketing` neste recorte.

| Coluna | Tipo | Nulo? | Padrão | Restrições | Descrição |
|---|---|---|---|---|---|
| `id` | `uuid` | não | `uuidv7()` | PK | |
| `autor_id` | `uuid` | sim | | FK `usuarios(id)` | Quem fez. Nulo quando é o Sistema. |
| `entidade` | `varchar(60)` | não | | | Tabela afetada: `produtos`, `promocoes`, `cupons`, `usuarios`, `avaliacoes`, `configuracoes_loja`, `faixas_frete` etc. |
| `entidade_id` | `uuid` | não | | | `id` da linha afetada. |
| `acao` | `text` | não | | `ck_auditoria_acao` | `CRIACAO`, `ALTERACAO`, `ATIVACAO`, `DESATIVACAO` ou `EXCLUSAO`. |
| `antes` | `jsonb` | sim | | `ck_auditoria_acao` | Valores anteriores das colunas alteradas. |
| `depois` | `jsonb` | sim | | `ck_auditoria_acao` | Valores novos. |
| `correlation_id` | `varchar(64)` | sim | | | `correlationId` da requisição, o mesmo dos logs (D-39). |
| `criado_em` | `timestamptz` | não | `now()` | | |

| Restrição ou índice | Definição | Garante |
|---|---|---|
| `ck_auditoria_acao` | `CHECK (acao IN ('CRIACAO', 'ALTERACAO', 'ATIVACAO', 'DESATIVACAO', 'EXCLUSAO') AND (acao <> 'CRIACAO' OR antes IS NULL) AND (acao <> 'EXCLUSAO' OR depois IS NULL))` | UC-ADM (trilha com valor anterior e novo) |
| `ix_auditoria_entidade` | `(entidade, entidade_id, criado_em DESC)` | Histórico de uma linha |
| `ix_auditoria_autor` | `(autor_id, criado_em DESC)` | Ações de um Administrador |
| `tg_auditoria_imutavel` | gatilho `impedir_alteracao()` | A trilha não pode ser apagada nem reescrita |

`antes` e `depois` nunca levam `senha_hash`, tokens nem dados de cartão (RNF-SEG-22). A API remove essas colunas antes de gravar.

#### `configuracoes_loja`

Os valores marcados como **(configurável)** nas regras. Uma linha só.

| Coluna | Tipo | Nulo? | Padrão | Restrições | Descrição |
|---|---|---|---|---|---|
| `id` | `uuid` | não | `uuidv7()` | PK | |
| `frete_gratis_acima_de_centavos` | `bigint` | não | `29900` | `CHECK (frete_gratis_acima_de_centavos > 0)` | O Frete é grátis quando o subtotal com desconto passa deste valor (RN-FRT-04). |
| `max_unidades_por_produto` | `smallint` | não | `5` | `CHECK (max_unidades_por_produto > 0)` | Unidades de um mesmo Produto por Pedido (RN-PED-03). |
| `max_pedidos_aguardando` | `smallint` | não | `3` | `CHECK (max_pedidos_aguardando > 0)` | Pedidos em Aguardando Pagamento por Cliente (RN-PED-04). |
| `parcela_minima_centavos` | `bigint` | não | `5000` | `CHECK (parcela_minima_centavos > 0)` | Parcela mínima do cartão (RN-PAG-02). |
| `atualizado_por_id` | `uuid` | sim | | FK `usuarios(id)` | Último Administrador que alterou. O histórico fica na `auditoria`. |
| `criado_em` | `timestamptz` | não | `now()` | | |
| `atualizado_em` | `timestamptz` | não | `now()` | | |

| Restrição ou índice | Definição | Garante |
|---|---|---|
| `uq_configuracoes_loja_unica` | `UNIQUE INDEX ((true))`. Toda linha indexa o mesmo valor, então só cabe uma. | Uma configuração por loja, sem abrir exceção à chave `uuid` |
| `CHECK (... > 0)` | um por coluna | UC-ADM-06 6a (valores positivos) |

A migração manual `1764374401000-CatalogoEFrete.ts` insere a linha com os valores padrão das regras. Como o Pedido guarda Frete, parcelas e itens copiados, mudar a configuração não afeta Pedidos já feitos (UC-ADM-06, garantia mínima). O seed ainda pendente preenche e mantém as faixas de Frete.

#### `exportacoes_dados`

| Coluna | Tipo | Nulo? | Padrão | Restrições | Descrição |
|---|---|---|---|---|---|
| `id` | `uuid` | não | `uuidv7()` | PK | |
| `cliente_id` | `uuid` | não | | FK `usuarios(id)`, `uq_exportacoes_cliente` | Titular dos dados (RN-LEG-04, RN-LEG-07, D-66). |
| `conteudo` | `jsonb` | não | | | Dados da conta, Endereços, Pedidos, Avaliações, Lista de Desejos e consentimento (UC-CON-08, passo 3). Nunca senha nem tokens. |
| `tamanho_bytes` | `integer` | não | | `CHECK (tamanho_bytes > 0)` | Tamanho do arquivo para download. |
| `criado_em` | `timestamptz` | não | `now()` | | |

| Restrição ou índice | Definição | Garante |
|---|---|---|
| `uq_exportacoes_cliente` | `UNIQUE (cliente_id)` | RN-LEG-07, D-66 (guarda apenas a exportação mais recente de cada Cliente, apagando a anterior ao gerar uma nova; base da regra de 24 horas e do download anterior em UC-CON-08 3a) |

A API guarda só a exportação mais recente de cada Cliente, apagando a anterior ao gerar uma nova; a exclusão da conta apaga essa exportação (RN-LEG-07, D-66).

---

## 4. Operações que dependem do esquema

### 4.1 Reserva de Estoque na criação do Pedido

Numa única transação (RN-EST-03, ADR-0005):

```sql
-- Para cada item, em ordem crescente de produto_id, para evitar deadlock (ADR-0005):
UPDATE produtos
   SET estoque = estoque - $quantidade
 WHERE id = $produto_id AND ativo AND estoque >= $quantidade
RETURNING estoque;
-- Nenhuma linha: Estoque insuficiente. ROLLBACK de tudo, nada é reservado (RN-EST-03).

INSERT INTO movimentacoes_estoque
  (produto_id, tipo, quantidade, estoque_resultante, motivo, pedido_id, autor_id)
VALUES ($produto_id, 'RESERVA', -$quantidade, $estoque_retornado, $motivo, $pedido_id, $cliente_id);
```

Na mesma transação entram o `UPDATE` do Cupom ([`cupons`](#cupons)), o `INSERT` em `usos_cupom`, o Pedido, os itens, a primeira linha do Histórico, o evento do outbox e a conclusão da `Idempotency-Key`. Se qualquer passo falhar, nada fica gravado (UC-COM-01, garantia mínima).

O cancelamento e a expiração fazem o caminho inverso, com `tipo = 'DEVOLUCAO'` e a mesma quantidade reservada (RN-EST-04). O índice `uq_movimentacoes_devolucao` impede a segunda devolução. O job de expiração (ADR-0009) usa o índice `ix_pedidos_expiracao`:

```sql
SELECT id FROM pedidos
 WHERE status = 'AGUARDANDO_PAGAMENTO' AND prazo_pagamento_em < now()
 ORDER BY prazo_pagamento_em
 LIMIT 50
 FOR UPDATE SKIP LOCKED;
```

### 4.2 Conferência do Estoque

RN-EST-01 é garantida pela API, que sempre escreve o Estoque e a Movimentação juntos (ADR-0005). A consulta abaixo, rodada nos testes de ponta a ponta (D-38), lista os Produtos em que as duas coisas divergem e deve voltar vazia:

```sql
SELECT p.id, p.estoque, COALESCE(SUM(m.quantidade), 0) AS soma
  FROM produtos p
  LEFT JOIN movimentacoes_estoque m ON m.produto_id = p.id
 GROUP BY p.id
HAVING p.estoque <> COALESCE(SUM(m.quantidade), 0);
```

### 4.3 Idempotency-Key

A requisição com a chave roda numa única transação, usando `pg_try_advisory_xact_lock` sobre `(usuario_id, chave)` (ADR-0007, D-44), sem estado `EM_ANDAMENTO`:

1. **Trava imediata.** No início da transação (`BEGIN`), a API tenta adquirir `pg_try_advisory_xact_lock(hashtextextended(usuario_id::text || ':' || chave::text, 0))`. Se retornar `false`, outra requisição com a mesma chave está em andamento; a API desfaz a transação e responde `409` na hora. Se a conexão da primeira requisição cair, o PostgreSQL libera o lock automaticamente junto com o rollback (D-61).
2. **Consulta.** Com o lock adquirido, a API busca `(usuario_id, chave)` em `idempotency_keys`: se existir com outro `corpo_hash`, responde `422`; se existir com o mesmo `corpo_hash`, devolve `resposta_status` e `resposta_corpo` gravados.
3. **Execução e gravação.** Se a chave não existir, a API executa a operação de negócio (criação do Pedido ou Pagamento), insere a linha concluída em `idempotency_keys` com `resposta_status` e `resposta_corpo`, e executa `COMMIT` na mesma transação (ADR-0007). Se a transação falhar, nada fica gravado e o lock é liberado para uma nova tentativa.

### 4.4 Anonimização da conta (LGPD)

A exclusão da conta (RN-LEG-05, UC-CON-09) roda numa transação, depois de a API conferir que todos os Pedidos estão Entregues ou Cancelados (RN-LEG-08):

```sql
DELETE FROM tentativas_login WHERE email = (SELECT email FROM usuarios WHERE id = $1);
DELETE FROM enderecos_entrega   WHERE cliente_id = $1;
DELETE FROM carrinhos           WHERE cliente_id = $1;  -- itens saem em cascata
DELETE FROM itens_lista_desejos WHERE cliente_id = $1;
DELETE FROM notificacoes        WHERE usuario_id = $1;
DELETE FROM exportacoes_dados   WHERE cliente_id = $1;
DELETE FROM idempotency_keys    WHERE usuario_id = $1;
DELETE FROM tokens_verificacao_email WHERE usuario_id = $1;
DELETE FROM tokens_recuperacao_senha WHERE usuario_id = $1;
UPDATE tokens_renovacao SET revogado_em = now(), motivo_revogacao = 'EXCLUSAO_CONTA'
 WHERE usuario_id = $1 AND revogado_em IS NULL;

UPDATE usuarios
   SET nome = 'Cliente', email = NULL, cpf = NULL, telefone = NULL, senha_hash = NULL,
       consentimento_marketing = false, consentimento_marketing_em = now(),
       ativo = false, desativado_em = now(), anonimizado_em = now()
 WHERE id = $1 AND papel = 'CLIENTE';
```

Nenhuma chave estrangeira quebra, porque a linha de `usuarios` continua existindo com o mesmo `id`. Ficam ligados a ela, sem dados pessoais da conta:

| Fica guardado | Por quê |
|---|---|
| `pedidos`, `itens_pedido`, `historico_pedido`, `pagamentos`, `estornos`, `usos_cupom` | Guarda de 5 anos, com o Endereço de Entrega copiado em cada Pedido (RN-LEG-05). |
| `avaliacoes` | Continuam publicadas, com o autor mostrado como "Cliente" (RN-LEG-08). |
| `movimentacoes_estoque` | O Estoque precisa continuar sendo a soma das Movimentações (RN-EST-01). |
| `auditoria` | Trilha das ações do painel. |

O e-mail e o CPF ficam nulos, o que os libera para um novo cadastro (UC-CON-09, garantia de sucesso), já que os índices únicos não comparam nulos. O `CHECK` `ck_usuarios_anonimizado` impede que uma linha marcada como anonimizada guarde algum desses dados. O expurgo automático dos Pedidos após os 5 anos de guarda fiscal (RN-LEG-05) fica fora do MVP (D-67).

### 4.5 Bloqueio de login (RN-CON-10)

Antes de conferir a senha, a API lê a linha do e-mail em `tentativas_login`. Se `bloqueado_ate > now()`, responde com a mesma mensagem de senha errada, sem conferir a senha (UC-CON-03 2b, RN-CON-13). A cada falha:

```sql
INSERT INTO tentativas_login (email, falhas, janela_inicio_em)
VALUES ($email, 1, now())
ON CONFLICT (email) DO UPDATE SET
  falhas = CASE WHEN tentativas_login.janela_inicio_em < now() - interval '15 minutes'
                THEN 1 ELSE tentativas_login.falhas + 1 END,
  janela_inicio_em = CASE WHEN tentativas_login.janela_inicio_em < now() - interval '15 minutes'
                THEN now() ELSE tentativas_login.janela_inicio_em END
RETURNING falhas;
-- Se falhas chegou a 5: UPDATE ... SET bloqueado_ate = now() + interval '15 minutes', falhas = 0.
```

---

## 5. Regras garantidas pelo banco × regras garantidas pela aplicação

- **Banco:** uma restrição, um índice único, um `EXCLUDE` ou um gatilho recusa a escrita que violaria a regra, venha ela da API, de um script ou de um SQL manual.
- **Aplicação:** a regra depende de outra tabela, de um valor configurável, de um cálculo ou de uma consulta externa. A API a confere dentro da transação, travando as linhas necessárias.
- **Banco e aplicação:** a API confere antes, para dar uma mensagem clara, e o banco segura qualquer caminho que escape.

| Regra | Onde | Como |
|---|---|---|
| RN-CAT-01 | Banco | `ck_categorias_hierarquia` e `fk_categorias_pai` composta. |
| RN-CAT-02 | Banco | `fk_produtos_subcategoria` composta com `categoria_nivel = 2`. |
| RN-CAT-03 | Banco | Chaves estrangeiras `RESTRICT` de `categorias` e `produtos`, e índice único `uq_categorias_nome` entre Categorias irmãs (D-65). |
| RN-CAT-04 | Banco e aplicação | `CHECK` de preço, peso, Estoque Mínimo e textos não vazios. A API valida antes, campo a campo. |
| RN-CAT-05 | Banco e aplicação | Máximo de 8 imagens pelo banco (`ck_imagens_ordem` e `uq_imagens_ordem`). Pelo menos 1 imagem para ativar, pela API. |
| RN-CAT-06 | Aplicação | Tipo, tamanho e *magic bytes* conferidos antes da conversão (RNF-SEG-20). |
| RN-CAT-07 | Banco | O papel da API não tem `DELETE` em `produtos`, e as chaves estrangeiras de `itens_pedido` são `RESTRICT`. |
| RN-CAT-08 | Aplicação | Filtro `WHERE ativo` nas consultas e na inclusão no Carrinho. |
| RN-CAT-10 | Banco e aplicação | Índices `ix_produtos_busca`, `ix_produtos_nome_trgm` e os parciais de listagem. A montagem da consulta é da API. |
| RN-CAT-11 | Aplicação | A seleção fica no navegador (D-21). |
| RN-PRC-01 | Banco e aplicação | Preço maior que zero e fim depois do início pelo banco. Preço promocional menor que o do Produto pela API. |
| RN-PRC-02 | Banco | `ex_promocoes_sem_sobreposicao`. |
| RN-PRC-03 | Aplicação | Consulta da Promoção vigente pelo índice GiST. |
| RN-PRC-04 | Banco | `uq_cupons_codigo` em `citext` e `ck_cupons_valor`. |
| RN-PRC-05 | Banco | `ck_cupons_valor`. |
| RN-PRC-06 | Banco | `uq_usos_cupom_pedido`. |
| RN-PRC-07 | Banco e aplicação | Limite total por `ck_cupons_limite` e pelo `UPDATE` atômico. Um uso por Cliente por `uq_usos_cupom_um_por_cliente`. Validade conferida no `UPDATE`. |
| RN-PRC-08 | Aplicação | Cálculo dos itens elegíveis. |
| RN-PRC-09 | Banco e aplicação | Desconto nunca maior que o subtotal ou que o item (`ck_pedidos_desconto`, `ck_itens_pedido_total`). Regra do Frete no cálculo da API. |
| RN-PRC-10 | Banco e aplicação | `ck_pedidos_total` confere a fórmula. A ordem do cálculo é da API. |
| RN-PRC-11, RN-PRC-12 | Aplicação | Cálculo em centavos inteiros. |
| RN-PRC-13 | Banco e aplicação | Cálculo pela API. `fk_pagamentos_pedido_valor` impede cobrar valor diferente do total gravado. |
| RN-PRC-14 | Banco e aplicação | `devolvido_em` libera o índice parcial. A API decrementa `cupons.usos` na mesma transação. |
| RN-PRC-15 | Aplicação | A API confere se há linha em `usos_cupom` antes de alterar tipo ou valor. |
| RN-FRT-01 | Banco | `uq_regioes_digito` e `CHECK` do dígito. |
| RN-FRT-02 | Banco e aplicação | Sem sobreposição por `ex_faixas_sem_sobreposicao`. Sem buracos, pela API. |
| RN-FRT-03, RN-FRT-04 | Aplicação | Cálculo do Frete. `ck_pedidos_frete_gratis` confere a coerência do resultado. |
| RN-FRT-05 | Banco e aplicação | Cálculo pela API. `ck_pedidos_regiao` confere a Região gravada. |
| RN-FRT-06 | Banco e aplicação | Um padrão por `uq_enderecos_padrao`. Máximo de 5 pela API. O Pedido não depende do Endereço (cópia sem chave estrangeira). |
| RN-FRT-07 | Banco e aplicação | Uma faixa sem limite por `uq_faixas_ultima`. Começo em 0 g, pela API. |
| RN-CAR-01, RN-CAR-02 | Aplicação | O cálculo usa o preço vigente. `preco_referencia_centavos` serve só ao aviso. |
| RN-CAR-03 | Banco e aplicação | `ck_carrinhos_dono`. Expiração por job com `ix_carrinhos_visitante_expiracao`. |
| RN-CAR-04, RN-CAR-05 | Aplicação | União na transação do login. `uq_carrinhos_cliente` garante um Carrinho por Cliente. |
| RN-CAR-06 | Banco e aplicação | Sem repetição por `uq_itens_lista_desejos`. Máximo de 100 pela API. |
| RN-CAR-07 | Aplicação | Exibição e bloqueio do "mover para o Carrinho". |
| RN-EST-01 | Banco e aplicação | Nunca negativo por `ck_produtos_estoque_nao_negativo`. Igual à soma das Movimentações pela escrita conjunta da API, conferida pela consulta da [seção 4.2](#42-conferência-do-estoque). |
| RN-EST-02 | Banco | `ck_movimentacoes_tipo`, `ck_movimentacoes_sinal`, `motivo NOT NULL` e o gatilho `impedir_alteracao()`. |
| RN-EST-03 | Banco e aplicação | `UPDATE ... WHERE estoque >= qtd` na transação única. `uq_movimentacoes_reserva`. |
| RN-EST-04 | Banco e aplicação | `uq_movimentacoes_devolucao` impede a devolução dupla. A quantidade igual à reservada é da API. |
| RN-EST-05 | Banco e aplicação | `ck_movimentacoes_autor` exige autor. O papel Administrador é conferido pela API. |
| RN-EST-06 | Aplicação | A API compara o Estoque antes e depois e grava o evento no outbox. |
| RN-PED-01 | Aplicação | Confere `usuarios.email_verificado_em`. |
| RN-PED-02 | Banco | Colunas de cópia em `pedidos` e `itens_pedido`, e gatilho de imutabilidade em `itens_pedido`. |
| RN-PED-03, RN-PED-04 | Aplicação | Valores de `configuracoes_loja`, com a linha do Cliente travada. |
| RN-PED-05, RN-PED-06 | Aplicação | Comparação dos valores da revisão com os atuais na transação. |
| RN-PED-07 | Banco e aplicação | `uq_idempotency_usuario_chave` e o fluxo da [seção 4.3](#43-idempotency-key). |
| RN-PED-08 | Banco e aplicação | `UPDATE` condicional pela API. `ck_historico_transicao` e os `CHECK` de coerência em `pedidos` (`ck_pedidos_pago`, `ck_pedidos_envio`, `ck_pedidos_cancelado_antes_envio`). |
| RN-PED-09 | Banco e aplicação | A API grava o Histórico na mesma transação. `ck_historico_autor` e o gatilho de imutabilidade. |
| RN-PED-10 | Banco | `uq_pedidos_numero` e os dados copiados. |
| RN-PAG-01 | Banco | Domínio `forma_pagamento`. |
| RN-PAG-02 | Banco e aplicação | Até 12x e à vista no PIX e no boleto por `ck_pedidos_parcelas` e `ck_pagamentos_parcelas`. Parcela mínima pela API. |
| RN-PAG-03 | Banco e aplicação | `ck_pedidos_prazo`. Cancelamento pelo job com `ix_pedidos_expiracao` (ADR-0009). |
| RN-PAG-04 | Aplicação | Nova tentativa e proibição de trocar para boleto. |
| RN-PAG-05 | Banco | `uq_pagamentos_aprovado` e `uq_pagamentos_pendente`. |
| RN-PAG-06 | Banco | `uq_webhook_evento`. |
| RN-PAG-07 | Banco | Gatilho `tg_pagamentos_transicao`. |
| RN-PAG-08 | Banco e aplicação | Transições `EXPIRADO` e `CANCELADO` para `APROVADO` no gatilho. O Estorno é pedido pela API. |
| RN-PAG-09 | Banco | Não existe coluna para número completo nem CVV. `ck_pagamentos_cartao` limita a 4 dígitos. |
| RN-PAG-10 | Aplicação | Exibição. |
| RN-CAN-01 | Aplicação | Papel e Status conferidos pela API. |
| RN-CAN-02 | Banco | `ck_historico_motivo_admin`. |
| RN-CAN-03 | Banco | `fk_estornos_pagamento_valor` e `uq_estornos_um_por_pagamento`. |
| RN-CAN-04 | Aplicação | Autorização por papel. `ck_historico_transicao` também não tem cancelamento pelo Operador Logístico. |
| RN-CAN-05 | Banco e aplicação | `ck_pedidos_cancelado_antes_envio` e `ck_historico_transicao`. |
| RN-CAN-06 | Banco e aplicação | Devoluções por `uq_movimentacoes_devolucao` e `usos_cupom.devolvido_em`, na transação do cancelamento. |
| RN-LOG-01 | Banco | `ck_pedidos_transportadora` e `ck_pedidos_envio`. |
| RN-LOG-02 | Banco e aplicação | Tipo por `CHECK`. Status do Pedido conferido pela API. |
| RN-LOG-03 | Aplicação | A API consulta `ix_ocorrencias_abertas` antes de avançar o Status. |
| RN-LOG-04 | Banco e aplicação | `ck_ocorrencias_resolucao`. Resolver uma vez só pelo `UPDATE ... WHERE status = 'ABERTA'`. |
| RN-LOG-05 | Banco | `ck_historico_transicao` só aceita Entregue pelo Operador Logístico. |
| RN-LOG-06 | Aplicação | Cálculo de dias úteis sobre `ix_pedidos_pago_em`. |
| RN-AVA-01 | Aplicação | Consulta de Pedido Entregue com o Produto. |
| RN-AVA-02 | Banco | `uq_avaliacoes_cliente_produto`. |
| RN-AVA-03 | Banco | `CHECK` de nota e de tamanho do comentário. |
| RN-AVA-04 | Banco e aplicação | `ck_avaliacoes_ocultacao`. Nota média recalculada pela API. |
| RN-AVA-05 | Aplicação | A consulta do autor não filtra `oculta`. |
| RN-CON-01 | Banco | Domínio `papel_usuario`, coluna `NOT NULL`. |
| RN-CON-02 | Banco e aplicação | Unicidade, formato e obrigatoriedade pelo banco. Dígitos verificadores do CPF pela API. |
| RN-CON-03 | Aplicação | Tamanho da senha e lista de vazadas. |
| RN-CON-04 | Aplicação | Ver RN-PED-01. |
| RN-CON-05 | Banco e aplicação | `ck_usuarios_troca_senha_interna` e `criado_por_id`. Exigir a troca no primeiro acesso é da API. |
| RN-CON-06 | Banco e aplicação | Sem `DELETE` em `usuarios`. `ck_usuarios_desativacao`. Revogação dos tokens pela API. |
| RN-CON-07 | Aplicação | Contagem com as linhas dos Administradores travadas. |
| RN-CON-08 | Aplicação | Toda consulta do Cliente filtra pelo `cliente_id` do JWT. |
| RN-CON-09 | Aplicação | Revogação por `ix_tokens_renovacao_ativos`. |
| RN-CON-10 | Banco e aplicação | Um contador por e-mail (`uq_tentativas_login_email`), atualizado pela API. |
| RN-CON-11 | Banco e aplicação | Um token aberto por `uq_tokens_verificacao_aberto`. Validade e intervalo de 60 segundos pela API. |
| RN-CON-12 | Aplicação | Validade, uso único, limite de 3 envios e invalidação dos outros links abertos ao concluir (D-47). |
| RN-CON-13 | Aplicação | Resposta uniforme. `tentativas_login` não depende de a conta existir. |
| RN-NOT-01 a RN-NOT-03 | Banco e aplicação | Destinatários escolhidos pela API. `ck_notificacoes_tipo` e `uq_notificacoes_evento` contra duplicação. |
| RN-NOT-04 | Banco | `lida_em`. |
| RN-LEG-04, RN-LEG-07 | Aplicação | Geração da exportação, intervalo de 24 horas e guarda apenas da mais recente, apagada na exclusão da conta (D-66). |
| RN-LEG-05 | Banco e aplicação | `ck_usuarios_anonimizado` e chaves estrangeiras preservadas. A sequência da [seção 4.4](#44-anonimização-da-conta-lgpd) é da API. |
| RN-LEG-06 | Banco | `consentimento_marketing` com padrão `false`. |
| RN-LEG-08 | Aplicação | Conferência dos Status antes da exclusão. A Avaliação continua ligada ao Usuário anonimizado. |
| ADR-0007 | Banco e aplicação | `uq_idempotency_usuario_chave`, `ck_idempotency_v4` e `pg_try_advisory_xact_lock` numa única transação (D-44). |
| ADR-0008 | Banco e aplicação | `uq_webhook_evento`, outbox com `ix_outbox_pendentes` e `uq_notificacoes_evento`. Assinatura e prazo de 5 minutos pela API. |
| ADR-0009 | Banco e aplicação | `ix_pedidos_expiracao` com `FOR UPDATE SKIP LOCKED`. |
