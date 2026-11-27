# Fluxos: sequências do sistema

Os processos automáticos da API (job de expiração e relay do outbox), a sessão, a conta, a união de Carrinhos, o upload de imagens, a Ocorrência e a exclusão pela LGPD. As sequências da compra estão em [03-sequencias-compra.md](03-sequencias-compra.md). Os caminhos de endpoint são ilustrativos (ADR-0001).

---

## Job de expiração com duas instâncias da API

O job roda a cada minuto dentro de cada instância da API (`@nestjs/schedule`). Cada rodada cancela até 50 Pedidos em Aguardando Pagamento com o Prazo de Pagamento vencido, um por transação. A busca usa `FOR UPDATE SKIP LOCKED`, e por isso uma instância pula o Pedido que a outra já travou e nenhum Pedido é cancelado duas vezes (ADR-0009). A transação muda o Status, grava o Histórico, devolve o Estoque e o uso do Cupom, e grava o evento no outbox (RN-CAN-06, ADR-0008). Se um webhook de aprovação disputar o mesmo Pedido, quem travar a linha primeiro decide: ou o Pedido fica Pago e sai da busca, ou fica Cancelado e o Pagamento tardio vira Estorno (RN-PAG-08).

```mermaid
sequenceDiagram
    autonumber
    participant J1 as Job (instância 1)
    participant J2 as Job (instância 2)
    participant PG as PostgreSQL

    Note over J1,J2: A cada minuto, nas duas instâncias
    par Instância 1
        loop Até 50 Pedidos ou até a busca vir vazia
            J1->>PG: BEGIN
            J1->>PG: SELECT pedido WHERE status = Aguardando Pagamento AND prazo vencido LIMIT 1 FOR UPDATE SKIP LOCKED
            PG-->>J1: Pedido 10 (travado para J1)
            J1->>PG: UPDATE pedido Cancelado e INSERT Histórico, autor Sistema
            J1->>PG: Movimentação de devolução e estoque + qtd, por produto_id (RN-EST-04)
            J1->>PG: devolve o uso do Cupom e marca o Pagamento pendente como Expirado
            J1->>PG: INSERT outbox_eventos (Pedido Cancelado) e COMMIT
        end
    and Instância 2
        loop Até 50 Pedidos ou até a busca vir vazia
            J2->>PG: BEGIN
            J2->>PG: mesmo SELECT com FOR UPDATE SKIP LOCKED
            PG-->>J2: Pedido 11 (o 10 está travado e é pulado)
            J2->>PG: mesmos efeitos para o Pedido 11 e COMMIT
        end
    end
    opt Webhook de aprovação chega para o Pedido 10 durante a transação de J1
        Note over PG: O webhook espera a trava da linha. Depois do COMMIT de J1, vê o Pedido Cancelado e solicita o Estorno (RN-PAG-08).
    end
```

O índice parcial `(status, prazo_pagamento_em) WHERE status = 'AGUARDANDO_PAGAMENTO'` mantém a busca barata (pesquisa 02).

**Regras:** RN-PAG-03, RN-PAG-08, RN-CAN-06, RN-EST-04, RN-PRC-14, RN-PED-09, ADR-0008, ADR-0009, ADR-0011.

---

## Relay do outbox, Notificações e SSE

Toda mudança de Status grava uma linha em `outbox_eventos` na mesma transação (ADR-0008). O relay, um processo dentro da API, lê os eventos não publicados com `FOR UPDATE SKIP LOCKED`, cria as Notificações de cada destinatário (RN-NOT-01 a RN-NOT-03), publica o evento no fluxo SSE e o marca como publicado. O Next repassa o fluxo para o navegador (ADR-0006). A entrega é pelo menos uma vez. Quando a conexão cai, o `EventSource` do navegador reconecta sozinho com `Last-Event-ID`, a API reenvia o que veio depois desse id e o navegador ignora os ids que já viu (UC-COM-02, extensão 5a).

```mermaid
sequenceDiagram
    autonumber
    participant REL as Relay do outbox
    participant PG as PostgreSQL
    participant SSE as Fluxo SSE da API
    participant BFF as Next (BFF)
    participant NAV as Navegador

    NAV->>BFF: EventSource no Route Handler de eventos, com cookie
    BFF->>SSE: GET /v1/eventos, Bearer
    SSE-->>BFF: fluxo aberto para este Usuário
    loop Em ciclo, dentro da API
        REL->>PG: BEGIN
        REL->>PG: SELECT outbox_eventos não publicados ORDER BY id FOR UPDATE SKIP LOCKED
        PG-->>REL: evento 42, Pedido 123 Pago
        REL->>PG: INSERT Notificação do Cliente (RN-NOT-01)
        REL->>PG: INSERT Notificação de cada Operador Logístico (RN-NOT-02)
        REL->>SSE: publica o evento 42 para os destinatários
        REL->>PG: UPDATE evento publicado e COMMIT
    end
    SSE-->>BFF: id 42, Status do Pedido e Notificação
    BFF-->>NAV: repassa id 42
    NAV->>NAV: atualiza a tela e o contador do sino (UC-COM-08)
    Note over NAV,BFF: A conexão cai (rede, deploy ou troca de instância)
    NAV->>BFF: reconecta sozinho com Last-Event-ID 42
    opt Token de acesso vencido
        BFF->>BFF: renova o par antes de reabrir (UC-CON-03, extensão *a)
    end
    BFF->>SSE: GET /v1/eventos, Bearer, Last-Event-ID 42
    SSE->>PG: eventos do Usuário com id maior que 42
    PG-->>SSE: eventos 43 e 44
    SSE-->>BFF: id 43 e id 44
    BFF-->>NAV: repassa
    NAV->>NAV: ignora ids já vistos
```

> **Decisão pendente (P-05):** os documentos não dizem de onde vêm os eventos reenviados depois de uma reconexão, nem por quanto tempo eles ficam guardados (24 horas aqui e no UC-SIS-04 frente a 7 dias em `docs/modelo-de-dados.md`). A proposta aqui é ler os próprios `outbox_eventos` publicados, filtrados pelo Usuário, e apagá-los depois de 24 horas, o mesmo prazo das chaves de idempotência (ADR-0007).

> **Decisão pendente (P-20):** o intervalo do ciclo do relay não está definido. A proposta é 1 segundo, que basta para o requisito de tempo real (ADR-0006).

Todo evento que gera Notificação (mudanças de Status do Pedido, Pagamento recusado, Ocorrência aberta e Produto no Estoque Mínimo) passa pelo mesmo `outbox_eventos` (ADR-0008, D-27).

**Regras:** RN-NOT-01 a RN-NOT-04, ADR-0006, ADR-0008, UC-COM-02, UC-COM-08.

---

## Entrar, renovar o token e detectar reuso

O login confere o bloqueio por tentativas (RN-CON-10) e a senha contra o hash Argon2id, com a mesma mensagem e o mesmo tempo de resposta para e-mail inexistente e senha errada (UC-CON-03, RN-CON-13). A API emite um JWT de acesso de 15 minutos e um token de renovação opaco de 7 dias, guardado no banco só como hash SHA-256. O Next guarda os dois no cookie (ADR-0010). Quando o token de acesso vence, o Next troca o token de renovação por um par novo, e o antigo deixa de valer. Se um token de renovação já trocado for apresentado de novo, por exemplo por quem o roubou, a API revoga a sessão inteira, e o dono legítimo também precisa entrar de novo (ADR-0010, UC-CON-03, extensão \*b).

```mermaid
sequenceDiagram
    autonumber
    participant NAV as Navegador
    participant BFF as Next (BFF)
    participant API as API (Auth)
    participant PG as PostgreSQL
    participant ATK as Quem roubou o token R1

    NAV->>BFF: e-mail e senha (Server Action)
    BFF->>BFF: confere Origin
    BFF->>API: POST /v1/auth/login
    API->>PG: conta tentativas erradas do e-mail em 15 min (RN-CON-10)
    alt 5 ou mais tentativas erradas
        API-->>BFF: 429 Problem Details genérico
    else Abaixo do limite
        API->>PG: busca o Usuário ativo pelo e-mail
        API->>API: verifica Argon2id (com hash fictício se o e-mail não existir)
        alt Senha errada, conta inexistente ou desativada
            API->>PG: registra a tentativa errada
            API-->>BFF: 401 'e-mail ou senha incorretos'
        else Senha confere
            API->>PG: INSERT sessão com hash SHA-256 de R1, validade 7 dias
            API-->>BFF: JWT de acesso (15 min) e token de renovação R1
            BFF-->>NAV: Set-Cookie __Host- HttpOnly Secure SameSite=Lax
            opt Senha temporária (conta interna)
                BFF-->>NAV: exige a troca de senha (UC-CON-03, 3a)
            end
            opt Papel Cliente
                BFF->>API: une os Carrinhos (seção 'União de Carrinhos no login')
            end
        end
    end

    Note over NAV,API: 15 minutos depois, o token de acesso venceu
    NAV->>BFF: nova requisição com cookie
    BFF->>API: POST /v1/auth/renovacao com R1
    API->>PG: busca a sessão pelo hash de R1
    API->>PG: marca R1 como trocado e grava o hash de R2
    API-->>BFF: novo JWT de acesso e R2
    BFF-->>NAV: resposta e cookie atualizado com R2

    Note over ATK,API: Mais tarde, alguém apresenta R1, que já foi trocado
    ATK->>API: POST /v1/auth/renovacao com R1
    API->>PG: R1 já foi trocado, reuso detectado
    API->>PG: revoga a sessão inteira, incluindo R2
    API-->>ATK: 401 Problem Details
    NAV->>BFF: próxima requisição do dono legítimo
    BFF->>API: POST /v1/auth/renovacao com R2
    API-->>BFF: 401, sessão revogada
    BFF-->>NAV: apaga o cookie e pede login
```

> **Decisão pendente (P-08):** duas requisições do mesmo navegador, como duas abas abertas, podem tentar renovar o mesmo token ao mesmo tempo, e a segunda pareceria reuso. A proposta é uma janela de tolerância de poucos segundos em que o token recém-trocado devolve o mesmo par novo, em vez de revogar a sessão.

> **Decisão pendente (P-09):** o JWT de acesso já emitido continua válido até vencer, no máximo 15 minutos depois de a sessão ser revogada. A proposta é colocar o id da sessão no JWT e conferir se ela foi revogada a cada requisição, para cumprir "perde as sessões abertas" (RN-CON-06) na hora.

O status HTTP `429` (`LOGIN_BLOQUEADO`) para o bloqueio por tentativas está fixado em `openapi.yaml` (`POST /v1/auth/login`) e RNF-SEG-14.

**Regras:** RN-CON-03, RN-CON-05, RN-CON-06, RN-CON-09, RN-CON-10, RN-CON-13, ADR-0010, RNF-SEG-14, UC-CON-03, `openapi.yaml`.

---

## Sair, trocar a senha e revogar sessões

No logout, o Next pede à API a revogação do token de renovação e apaga o cookie mesmo que a API não responda (UC-CON-05). Na troca de senha, a API confere a senha atual, valida a nova (RN-CON-03), troca o hash e encerra as outras sessões, mantendo a atual (UC-CON-07). Quando um Administrador muda o papel de uma conta interna ou a desativa, todas as sessões dela são encerradas (RN-CON-09, UC-ADM-07). A próxima renovação dessa conta falha e o Next pede login.

```mermaid
sequenceDiagram
    autonumber
    participant NAV as Navegador
    participant BFF as Next (BFF)
    participant API as API (Auth)
    participant PG as PostgreSQL

    Note over NAV,PG: Sair (UC-CON-05)
    NAV->>BFF: Sair
    BFF->>API: POST /v1/auth/logout, Bearer e token de renovação
    alt API responde
        API->>PG: UPDATE sessão revogada
        API-->>BFF: 204
    else API não responde
        BFF->>BFF: segue, o token de renovação vence sozinho
    end
    BFF-->>NAV: apaga o cookie e leva à página inicial

    Note over NAV,PG: Trocar a senha (UC-CON-07)
    NAV->>BFF: senha atual e nova senha duas vezes
    BFF->>API: PUT /v1/conta/senha, Bearer
    API->>API: verifica a senha atual com Argon2id (limites do UC-CON-03)
    alt Senha atual errada
        API-->>BFF: 401 Problem Details, conta a tentativa
    else Nova senha curta, longa ou na lista de vazadas
        API-->>BFF: 422 Problem Details com o motivo (RN-CON-03)
    else Tudo certo
        API->>PG: UPDATE hash Argon2id da senha
        API->>PG: revoga as outras sessões do Usuário, mantém a atual
        API-->>BFF: 204
        BFF-->>NAV: 'senha alterada'
    end

    Note over NAV,PG: Administrador muda o papel ou desativa uma conta interna (UC-ADM-07)
    BFF->>API: PATCH /v1/contas-internas/7, Bearer do Administrador
    API->>PG: confere a própria conta e o último Administrador ativo (RN-CON-07)
    alt Recusado por RN-CON-07
        API-->>BFF: 409 Problem Details com a explicação
    else Permitido
        API->>PG: UPDATE papel ou situação e revoga todas as sessões da conta 7
        API-->>BFF: 200
        Note over API,PG: Na próxima renovação, a conta 7 recebe 401 e precisa entrar de novo
    end
```

> **Decisão pendente (P-01):** a troca de senha encerra "todas as sessões" em RN-CON-09, na ADR-0010 e em RNF-SEG-10, mas o UC-CON-07 e o `openapi.yaml` (`PUT /v1/conta/senha`) mantêm a sessão atual. O diagrama segue o UC-CON-07, que é mais específico. A recuperação de senha encerra todas (UC-CON-04).

**Regras:** RN-CON-03, RN-CON-06, RN-CON-07, RN-CON-09, ADR-0010, UC-CON-05, UC-CON-07, UC-ADM-07.

---

## Cadastro com verificação de e-mail e recuperação de senha

No cadastro, a API valida os campos, os dígitos do CPF e a senha, cria o Cliente com hash Argon2id, envia o link de verificação pelo SMTP e abre a sessão (UC-CON-01). Se o e-mail ou o CPF já existirem, a resposta é genérica (RN-CON-13). O link vale 24 horas e uma vez só, e um novo envio invalida o anterior (RN-CON-11). Na recuperação de senha, a resposta é sempre a mesma, exista ou não a conta. O link vale 30 minutos e uma vez só, no máximo 3 por e-mail a cada 15 minutos, e a nova senha encerra todas as sessões (RN-CON-12, UC-CON-04). Os tokens dos links são guardados só como hash (RNF-SEG-13).

```mermaid
sequenceDiagram
    autonumber
    participant NAV as Navegador
    participant BFF as Next (BFF)
    participant API as API (Auth)
    participant PG as PostgreSQL
    participant MAIL as Mailpit / SMTP

    Note over NAV,MAIL: Cadastro (UC-CON-01)
    NAV->>BFF: nome, CPF, e-mail, telefone, senha e marketing opcional
    BFF->>API: POST /v1/clientes
    API->>API: valida campos, dígitos do CPF e senha (RN-CON-02, RN-CON-03)
    alt Campo inválido ou senha vazada
        API-->>BFF: 422 Problem Details com erros por campo
    else E-mail ou CPF já cadastrado
        API-->>BFF: erro genérico, sem dizer qual (RN-CON-13)
        BFF-->>NAV: 'não foi possível concluir o cadastro' e link de recuperação
    else Dados válidos e únicos
        API->>PG: INSERT Usuário Cliente com hash Argon2id e consentimento
        API->>PG: INSERT token de verificação (hash, validade 24 h)
        API->>MAIL: envia o link de verificação
        opt Envio falha
            API->>API: conta criada mesmo assim (UC-CON-01, 6a)
        end
        API->>PG: INSERT sessão
        API-->>BFF: 201 com os tokens
        BFF-->>NAV: cookie de sessão e aviso 'confirme seu e-mail'
        BFF->>API: associa o Carrinho do Visitante (UC-CON-01, passo 7)
    end

    Note over NAV,MAIL: Verificação (UC-CON-02)
    NAV->>BFF: abre o link do e-mail
    BFF->>API: POST /v1/auth/verificacao-email com o token
    API->>PG: busca pelo hash do token
    alt Token válido, não usado e dentro de 24 h
        API->>PG: marca o e-mail como verificado e invalida o token
        API-->>BFF: 200
        BFF-->>NAV: confirmação e volta ao Carrinho
    else Vencido ou já usado
        API-->>BFF: 410 Problem Details
        BFF-->>NAV: explica e oferece novo envio
    end
    opt Cliente pede novo envio
        BFF->>API: POST /v1/auth/verificacao-email/reenvio, Bearer
        API->>PG: confere 60 s desde o último envio (RN-CON-11)
        API->>PG: invalida o token anterior e grava outro
        API->>MAIL: envia o novo link
    end

    Note over NAV,MAIL: Recuperação de senha (UC-CON-04)
    NAV->>BFF: informa o e-mail
    BFF->>API: POST /v1/auth/recuperacao-senha
    opt Conta ativa e menos de 3 links em 15 min (RN-CON-12)
        API->>PG: INSERT token de recuperação (hash, validade 30 min)
        API->>MAIL: envia o link
    end
    API-->>BFF: 202, sempre a mesma resposta (RN-CON-13)
    BFF-->>NAV: 'se houver uma conta com esse e-mail, enviamos um link'
    NAV->>BFF: abre o link e informa a nova senha duas vezes
    BFF->>API: POST /v1/auth/nova-senha com o token
    alt Token vencido ou já usado
        API-->>BFF: 410 Problem Details
    else Nova senha inválida ou vazada
        API-->>BFF: 422 Problem Details
    else Tudo certo
        API->>PG: UPDATE hash da senha e invalida o token
        API->>PG: revoga todas as sessões do Usuário (RN-CON-09)
        API-->>BFF: 204
        BFF-->>NAV: pede login com a nova senha (UC-CON-03)
    end
```

Os status HTTP `422` (`CADASTRO_NAO_CONCLUIDO`, recusa genérica para e-mail ou CPF já cadastrado, RN-CON-13) e `410` (`TOKEN_EXPIRADO_OU_USADO`, link vencido ou já usado) estão fixados no `openapi.yaml`.

**Regras:** RN-CON-02, RN-CON-03, RN-CON-09, RN-CON-11 a RN-CON-13, RN-LEG-06, RN-NOT-04, UC-CON-01, UC-CON-02, UC-CON-04, `openapi.yaml`.

---

## União de Carrinhos no login

O Carrinho do Visitante fica no banco, identificado por um cookie httpOnly do Next (D-05). Quando o Visitante entra na conta, os dois Carrinhos se unem numa transação: o Produto que está só num deles é mantido, e as quantidades repetidas são somadas até o limite do Estoque e de RN-PED-03 (RN-CAR-04). Produto Desativado sai, e o Cliente vê um aviso com tudo o que mudou, incluindo preço diferente (RN-CAR-02, RN-CAR-05).

```mermaid
sequenceDiagram
    autonumber
    participant NAV as Navegador
    participant BFF as Next (BFF)
    participant API as API (Carrinho)
    participant PG as PostgreSQL

    Note over NAV,BFF: Login acabou de dar certo, cookie do Carrinho do Visitante presente
    BFF->>API: POST /v1/carrinho/uniao, Bearer e id do Carrinho do Visitante
    API->>PG: BEGIN e SELECT os dois Carrinhos FOR UPDATE
    loop Cada Produto do Carrinho do Visitante
        alt Produto Desativado
            API->>API: descarta e anota 'Produto Desativado retirado'
        else Produto já está no Carrinho do Cliente
            API->>API: soma as quantidades, limitada ao Estoque e a RN-PED-03
            opt Soma passou do limite
                API->>API: anota 'quantidade reduzida'
            end
        else Produto só no Carrinho do Visitante
            API->>API: mantém, limitado ao Estoque e a RN-PED-03
        end
        opt Preço vigente diferente do preço de quando foi adicionado
            API->>API: anota preço anterior e atual (RN-CAR-02)
        end
    end
    API->>PG: grava o Carrinho do Cliente e apaga o do Visitante
    API->>PG: COMMIT
    API-->>BFF: Carrinho unido e lista de avisos (RN-CAR-05)
    BFF-->>NAV: apaga o cookie do Carrinho do Visitante e mostra os avisos
```

**Regras:** RN-CAR-01 a RN-CAR-05, RN-PED-03, D-05, UC-CON-03, UC-CAR-01.

---

## Upload de imagem de Produto

Só o Administrador envia imagens. A API confere o tamanho, o limite de 8 imagens, o tipo pelo conteúdo real do arquivo (magic bytes) e aceita só JPEG, PNG e WebP (RN-CAT-05, RN-CAT-06). Depois, o `sharp` decodifica e recodifica a imagem em WebP, tirando os metadados EXIF, e o arquivo é salvo com nome UUID no disco, atrás de uma interface de armazenamento (D-22, RNF-SEG-20). Cada arquivo é tratado sozinho: um recusado não impede os outros (UC-ADM-02, extensão 5a). O navegador recebe as imagens pelo Next em `/imagens/...`.

```mermaid
sequenceDiagram
    autonumber
    participant NAV as Navegador (Administrador)
    participant BFF as Next (BFF)
    participant API as API (Catálogo)
    participant DISK as Disco de imagens
    participant PG as PostgreSQL

    NAV->>BFF: envia os arquivos (multipart)
    BFF->>BFF: confere Origin
    loop Cada arquivo
        BFF->>API: POST /v1/produtos/55/imagens, Bearer, multipart
        API->>API: confere papel Administrador
        alt Mais de 5 MB
            API-->>BFF: 413 Problem Details
        else Produto já tem 8 imagens
            API-->>BFF: 409 Problem Details (RN-CAT-05)
        else Magic bytes não são JPEG, PNG nem WebP
            API-->>BFF: 400 Problem Details (RN-CAT-06)
        else Arquivo aceito
            API->>API: sharp decodifica com teto de pixels, remove EXIF e converte para WebP
            API->>DISK: grava UUID.webp
            API->>PG: INSERT imagem com a ordem
            alt INSERT falhou
                API->>DISK: apaga UUID.webp
                API-->>BFF: 500 Problem Details
            else Gravada
                API-->>BFF: 201 com /imagens/UUID.webp
            end
        end
    end
    BFF-->>NAV: resultado de cada arquivo

    Note over NAV,PG: Leitura da imagem na loja
    NAV->>BFF: GET /imagens/UUID.webp
    BFF->>API: GET /v1/imagens/UUID.webp (público, sem Bearer)
    API->>DISK: lê o arquivo
    API-->>BFF: 200 image/webp, X-Content-Type-Options: nosniff
    BFF-->>NAV: repassa com cabeçalhos de cache
```

O repasse das imagens pelo Next (`/imagens/...`) para o endpoint `GET /v1/imagens/{arquivo}` da API está definido no `openapi.yaml` (`obterImagemProduto`, D-22), mantendo o acesso ao armazenamento apenas na API.

**Regras:** RN-CAT-05, RN-CAT-06, D-22, RNF-SEG-20, UC-ADM-02, `openapi.yaml`.

---

## Ocorrência: abertura e resolução

O Operador Logístico abre a Ocorrência num Pedido Pago ou Em Separação, com tipo e descrição (RN-LOG-02). O Status não muda, mas o Pedido não avança enquanto ela estiver aberta (RN-LOG-03), e os Administradores recebem uma Notificação (RN-NOT-03). Só o Administrador resolve, uma vez só: libera a separação com uma observação, que entra no Histórico do Pedido, ou cancela o Pedido com motivo (RN-LOG-04, UC-ADM-09).

```mermaid
sequenceDiagram
    autonumber
    participant OP as Operador Logístico (via Next)
    participant ADM as Administrador (via Next)
    participant API as API (Logística)
    participant PG as PostgreSQL
    participant REL as Relay do outbox

    OP->>API: POST /v1/pedidos/123/ocorrencias, tipo e descrição
    API->>PG: BEGIN e SELECT pedido FOR UPDATE
    alt Pedido não está Pago nem Em Separação
        API->>PG: ROLLBACK
        API-->>OP: 409 Problem Details (RN-LOG-02)
    else Pedido Pago ou Em Separação
        API->>PG: INSERT Ocorrência Aberta
        API->>PG: INSERT outbox_eventos (Ocorrência aberta) e COMMIT
        API-->>OP: 201 Ocorrência
    end
    REL->>PG: lê o evento e INSERT Notificação de cada Administrador (RN-NOT-03)
    REL-->>ADM: SSE com a Notificação

    OP->>API: tenta iniciar a separação ou expedir o Pedido 123
    API->>PG: há Ocorrência aberta no Pedido
    API-->>OP: 409 Problem Details, Pedido travado (RN-LOG-03)

    ADM->>API: POST /v1/ocorrencias/9/resolucao, decisão e texto
    API->>PG: BEGIN e SELECT Ocorrência FOR UPDATE
    alt Já resolvida por outro Administrador
        API->>PG: ROLLBACK
        API-->>ADM: 409 Problem Details com a decisão já tomada (UC-ADM-09, 4a)
    else Liberar a separação
        API->>PG: UPDATE Ocorrência Resolvida (liberada) e observação no Histórico
        API->>PG: COMMIT
        API-->>ADM: 200, Pedido pode avançar
    else Cancelar o Pedido
        API->>PG: UPDATE Ocorrência Resolvida (com cancelamento)
        API->>PG: cancelamento completo com motivo e Estorno (RN-CAN-02, RN-CAN-03)
        API->>PG: INSERT outbox_eventos (Pedido Cancelado) e COMMIT
        API-->>ADM: 200, Pedido Cancelado
    end
```

O cancelamento completo é o mesmo da seção "Cancelamento com Estorno" de [03-sequencias-compra.md](03-sequencias-compra.md#cancelamento-com-estorno-e-pagamento-depois-do-cancelamento), com o Administrador como autor.

**Regras:** RN-LOG-02 a RN-LOG-04, RN-CAN-02, RN-CAN-03, RN-NOT-03, RN-PED-09, UC-ADM-09.

---

## Exclusão de conta pela LGPD

A conta só pode ser excluída quando todos os Pedidos do Cliente estão Entregues ou Cancelados (RN-LEG-08). A API pede a senha de novo e, numa transação (alinhada a `docs/modelo-de-dados.md`, seção 4.4), remove tentativas de login, Endereços de Entrega salvos, Carrinho, Lista de Desejos, Notificações, exportações de dados, chaves de idempotência e tokens de verificação e recuperação, revoga todas as sessões e anonimiza o Usuário (`nome = 'Cliente'`, `email`, `cpf`, `telefone` e `senha_hash` passam a `NULL`, `consentimento_marketing = false`, `ativo = false` e `anonimizado_em = now()`). Como `usuarios.nome` vira `'Cliente'`, as Avaliações passam a aparecer como de "Cliente" sem quebrar chaves estrangeiras. Os Pedidos ficam guardados por 5 anos, com o Endereço de Entrega gravado em cada um (RN-LEG-05, RN-PED-02). Como `email` e `cpf` passam a `NULL`, ambos ficam livres para um novo cadastro sem violar os índices únicos do PostgreSQL (UC-CON-09).

```mermaid
sequenceDiagram
    autonumber
    participant NAV as Navegador
    participant BFF as Next (BFF)
    participant API as API (Auth)
    participant PG as PostgreSQL

    NAV->>BFF: confirma a exclusão e informa a senha
    BFF->>BFF: confere Origin
    BFF->>API: POST /v1/conta/exclusao, Bearer, senha
    API->>API: verifica a senha com Argon2id
    alt Senha errada
        API-->>BFF: 401 Problem Details
    else Senha certa
        API->>PG: BEGIN e SELECT Pedidos do Cliente FOR UPDATE
        alt Algum Pedido não está Entregue nem Cancelado
            API->>PG: ROLLBACK
            API-->>BFF: 409 Problem Details com os Pedidos pendentes (RN-LEG-08)
            BFF-->>NAV: lista os Pedidos que impedem a exclusão
        else Todos finalizados
            API->>PG: DELETE tentativas_login, enderecos_entrega, carrinhos e itens_lista_desejos
            API->>PG: DELETE notificacoes, exportacoes_dados, idempotency_keys e tokens
            API->>PG: UPDATE tokens_renovacao revogando todas as sessões (RN-CON-09)
            API->>PG: UPDATE usuarios: nome='Cliente', email/cpf/telefone/senha_hash=NULL, ativo=false, anonimizado_em=now()
            Note over API,PG: Avaliações seguem ligadas ao Usuário (autor 'Cliente'). Pedidos e Endereços copiados ficam por 5 anos (RN-LEG-05)
            API->>PG: COMMIT
            API-->>BFF: 204
            BFF-->>NAV: apaga o cookie e leva à loja
        end
    end
```

> **Decisão pendente (P-27):** os documentos não dizem quem apaga os Pedidos depois dos 5 anos de guarda (RN-LEG-05). A proposta é deixar esse expurgo fora do MVP, já que nenhum Pedido de demonstração chega a essa idade.

**Regras:** RN-LEG-05, RN-LEG-08, RN-CON-06, RN-CON-09, RN-PED-02, UC-CON-09, `docs/modelo-de-dados.md` (seção 4.4).
