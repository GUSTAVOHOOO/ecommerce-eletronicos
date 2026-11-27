# Casos de uso: conta

Cadastro, acesso e dados pessoais. Valem para o Cliente. O UC-CON-03, o UC-CON-04, o UC-CON-05 e o UC-CON-07 valem também para Administrador e Operador Logístico, com as diferenças indicadas. O modelo está no [índice](README.md).

---

## UC-CON-01 Cadastrar-se

- **Ator principal:** Visitante.
- **Objetivo:** criar uma conta de Cliente.
- **Pré-condições:** o Visitante não está logado.
- **Garantia mínima:** nenhuma conta é criada pela metade. A mensagem de erro não revela se um e-mail ou CPF já existe na loja.
- **Garantia de sucesso:** existe um Usuário com papel Cliente, ainda sem e-mail verificado, o Visitante está logado e o Carrinho dele foi preservado.

**Fluxo principal**

1. O Visitante abre o cadastro.
2. O sistema pede nome, CPF, e-mail, telefone e senha, e oferece uma caixa, desmarcada por padrão, para aceitar comunicações de marketing.
3. O Visitante preenche e envia.
4. O sistema valida os campos, os dígitos do CPF e a senha (RN-CON-03).
5. O sistema cria o Usuário com papel Cliente, guarda a senha com hash Argon2id e registra o consentimento de marketing, se houver.
6. O sistema envia o e-mail de verificação (UC-CON-02) e abre a sessão do Cliente.
7. O sistema associa ao Cliente o Carrinho que ele montou como Visitante e mostra um aviso pedindo que confirme o e-mail.

**Extensões**

- **4a.** Um campo é inválido: o sistema marca cada campo com erro e explica como corrigir, sem apagar o que foi digitado, exceto a senha.
- **4b.** A senha está na lista de senhas vazadas: o sistema pede outra senha e explica o motivo.
- **5a.** O e-mail ou o CPF já pertence a outra conta: o sistema mostra a mesma mensagem genérica de "não foi possível concluir o cadastro" e oferece a recuperação de senha. Ele não diz qual dos dois já existe.
- **6a.** O envio do e-mail falha: a conta é criada mesmo assim, e o Cliente pode pedir um novo envio (UC-CON-02, extensão 1a).

**Regras:** RN-CON-01, RN-CON-02, RN-CON-03, RN-CON-04, RN-CON-13, RN-LEG-06, RN-CAR-04.

```mermaid
flowchart TD
    A(["Início"]) --> B["Visitante abre o cadastro"]
    B --> C["Preenche nome, CPF, e-mail, telefone, senha e marketing opcional"]
    C --> D{"Campos e CPF válidos?"}
    D -- "Não" --> E["Marca os erros, mantém o que foi digitado"]
    E --> C
    D -- "Sim" --> F{"Senha com 8 a 64 caracteres e fora da lista de vazadas?"}
    F -- "Não" --> G["Pede outra senha e explica"]
    G --> C
    F -- "Sim" --> H{"E-mail ou CPF já cadastrado?"}
    H -- "Sim" --> I["Mensagem genérica e oferece recuperar senha"]
    I --> Z(["Fim"])
    H -- "Não" --> J["Cria Usuário Cliente com hash Argon2id"]
    J --> K["Registra consentimento de marketing, se marcado"]
    K --> L["Envia e-mail de verificação"]
    L --> M["Abre a sessão e associa o Carrinho do Visitante"]
    M --> N["Aviso: confirme seu e-mail"]
    N --> Z
```

---

## UC-CON-02 Verificar e-mail

- **Ator principal:** Cliente.
- **Objetivo:** confirmar que o e-mail é dele, o que libera a criação de Pedidos.
- **Pré-condições:** o Cliente tem conta e o e-mail ainda não foi verificado.
- **Garantia mínima:** um link de verificação vale uma vez só.
- **Garantia de sucesso:** o e-mail do Cliente está marcado como verificado.

**Fluxo principal**

1. O Cliente abre o link recebido por e-mail.
2. O sistema confere que o token existe, não foi usado e não venceu (validade de 24 horas).
3. O sistema marca o e-mail como verificado e invalida o token.
4. O sistema mostra a confirmação e leva o Cliente de volta ao Carrinho, se houver itens nele.

**Extensões**

- **1a.** O Cliente não recebeu o e-mail: na área da conta, ele pede um novo envio. O sistema invalida o link anterior e envia outro, no máximo uma vez a cada 60 segundos.
- **2a.** O token venceu ou já foi usado: o sistema explica e oferece um novo envio.
- **2b.** O e-mail já estava verificado: o sistema só mostra a confirmação.

**Regras:** RN-CON-04, RN-CON-11, RN-PED-01.

```mermaid
flowchart TD
    A(["Início"]) --> B{"Cliente recebeu o e-mail?"}
    B -- "Não" --> C["Pede novo envio na área da conta"]
    C --> D{"Último envio há menos de 60 s?"}
    D -- "Sim" --> E["Pede para aguardar"]
    D -- "Não" --> F["Invalida link anterior e envia novo"]
    F --> B
    B -- "Sim" --> G["Cliente abre o link"]
    G --> H{"E-mail já verificado?"}
    H -- "Sim" --> L
    H -- "Não" --> I{"Token existe, não usado e dentro de 24 h?"}
    I -- "Não" --> J["Explica e oferece novo envio"]
    J --> C
    I -- "Sim" --> K["Marca e-mail como verificado e invalida o token"]
    K --> L["Mostra confirmação e volta ao Carrinho"]
    L --> Z(["Fim"])
```

---

## UC-CON-03 Entrar

- **Ator principal:** Visitante que tem conta (Cliente, Administrador ou Operador Logístico).
- **Objetivo:** abrir uma sessão.
- **Pré-condições:** o ator tem uma conta.
- **Garantia mínima:** a mensagem de erro é a mesma para e-mail inexistente e para senha errada, e é dada no mesmo tempo nos dois casos.
- **Garantia de sucesso:** o ator tem uma sessão aberta (RN-CON-09, ADR-0010) e está na área do seu papel.

**Fluxo principal**

1. O ator informa e-mail e senha.
2. O sistema confere a senha contra o hash guardado.
3. O sistema emite o token de acesso (15 min) e o token de renovação (7 dias), e o BFF os guarda no cookie.
4. Se o ator for Cliente, o sistema une o Carrinho do Visitante ao do Cliente (RN-CAR-04) e mostra o que mudou (RN-CAR-05).
5. O sistema leva o ator à página de onde ele veio ou à área do seu papel: a loja para o Cliente, o painel para o Administrador e a fila de Pedidos para o Operador Logístico.

**Extensões**

- **2a.** E-mail ou senha errados: o sistema mostra "e-mail ou senha incorretos".
- **2b.** 5 tentativas erradas para o mesmo e-mail em 15 minutos: o sistema bloqueia novas tentativas para esse e-mail por 15 minutos e avisa sem confirmar que a conta existe.
- **2c.** A conta está desativada: o sistema mostra a mesma mensagem de 2a.
- **3a.** É o primeiro acesso de uma conta interna com senha temporária: o sistema exige a troca de senha antes de liberar qualquer outra tela.
- **\*a.** Durante a sessão, o token de acesso vence: o BFF usa o token de renovação para obter um novo par, sem o ator perceber.
- **\*b.** Um token de renovação já usado é apresentado de novo: dentro da janela de tolerância de 10 s para renovação concorrente, o sistema devolve o mesmo par novo sem revogar a sessão (D-48); fora dessa janela, revoga a sessão inteira e pede login.

**Regras:** RN-CON-03, RN-CON-05, RN-CON-06, RN-CON-09, RN-CON-10, RN-CON-13, RN-CAR-04, RN-CAR-05.

```mermaid
flowchart TD
    A(["Início"]) --> B["Ator informa e-mail e senha"]
    B --> C{"5 erros para este e-mail nos últimos 15 min?"}
    C -- "Sim" --> D["Bloqueia por 15 min sem confirmar se a conta existe"]
    D --> Z(["Fim"])
    C -- "Não" --> E{"Conta existe, está ativa e a senha confere?"}
    E -- "Não" --> F["'E-mail ou senha incorretos', mesmo tempo de resposta"]
    F --> B
    E -- "Sim" --> G["Emite token de acesso de 15 min e de renovação de 7 dias"]
    G --> H["BFF grava cookie __Host- HttpOnly Secure SameSite=Lax"]
    H --> I{"Senha temporária?"}
    I -- "Sim" --> J["Exige troca de senha: UC-CON-07"]
    J --> K
    I -- "Não" --> K{"Papel"}
    K -- "Cliente" --> L["Une Carrinho do Visitante e mostra mudanças"]
    L --> M["Volta à página de origem ou à loja"]
    K -- "Administrador" --> N["Abre o painel"]
    K -- "Operador Logístico" --> O["Abre a fila de Pedidos"]
    M & N & O --> Z
```

---

## UC-CON-04 Recuperar senha

- **Ator principal:** Visitante que esqueceu a senha.
- **Objetivo:** definir uma nova senha.
- **Pré-condições:** nenhuma.
- **Garantia mínima:** a resposta ao pedido é sempre a mesma, exista ou não a conta. Um link de recuperação vale uma vez só.
- **Garantia de sucesso:** a senha foi trocada e todas as sessões anteriores foram encerradas.

**Fluxo principal**

1. O ator informa o e-mail na página de recuperação.
2. O sistema responde "se houver uma conta com esse e-mail, enviamos um link".
3. Se a conta existir e estiver ativa, o sistema envia um link com token de uso único, válido por 30 minutos.
4. O ator abre o link e informa a nova senha duas vezes.
5. O sistema valida a senha (RN-CON-03), troca o hash, invalida o token usado e todos os outros links de recuperação abertos do Usuário (RN-CON-12, D-47) e encerra todas as sessões do Usuário (RN-CON-09, D-41).
6. O sistema pede que o ator entre com a nova senha (UC-CON-03).

**Extensões**

- **1a.** Mais de 3 pedidos para o mesmo e-mail em 15 minutos: o sistema dá a mesma resposta do passo 2 e não envia mais e-mails.
- **4a.** O token venceu ou já foi usado: o sistema explica e oferece um novo pedido.
- **5a.** A senha é inválida ou está na lista de vazadas: o sistema explica e pede outra.

**Regras:** RN-CON-03, RN-CON-09, RN-CON-12, RN-CON-13, D-41, D-47, RNF-SEG-13.

```mermaid
flowchart TD
    A(["Início"]) --> B["Ator informa o e-mail"]
    B --> C["Resposta única: 'se houver conta, enviamos um link'"]
    C --> D{"Conta existe, ativa e menos de 3 pedidos em 15 min?"}
    D -- "Não" --> Z(["Fim, nenhum e-mail enviado"])
    D -- "Sim" --> E["Envia link de uso único válido por 30 min"]
    E --> F["Ator abre o link"]
    F --> G{"Token válido e não usado?"}
    G -- "Não" --> H["Explica e oferece novo pedido"]
    H --> B
    G -- "Sim" --> I["Ator informa a nova senha duas vezes"]
    I --> J{"Senha válida e fora da lista de vazadas?"}
    J -- "Não" --> K["Explica e pede outra"]
    K --> I
    J -- "Sim" --> L["Troca o hash e invalida o token e outros links abertos"]
    L --> M["Encerra todas as sessões do Usuário"]
    M --> N(["Pede login: UC-CON-03"])
```

---

## UC-CON-05 Sair

- **Ator principal:** qualquer Usuário logado.
- **Objetivo:** encerrar a sessão neste navegador.
- **Pré-condições:** o ator está logado.
- **Garantia mínima:** mesmo que a API não responda, o BFF apaga o cookie.
- **Garantia de sucesso:** o token de renovação está revogado e o cookie foi apagado.

**Fluxo principal**

1. O ator escolhe "Sair".
2. O BFF pede à API a revogação do token de renovação.
3. O BFF apaga o cookie e leva o ator à página inicial da loja.

**Extensões**

- **2a.** A API não responde: o BFF apaga o cookie mesmo assim. O token de renovação deixa de valer quando vencer.

**Regras:** RN-CON-09.

```mermaid
flowchart TD
    A(["Início"]) --> B["Ator escolhe 'Sair'"]
    B --> C["BFF pede à API a revogação do token de renovação"]
    C --> D{"API respondeu?"}
    D -- "Sim" --> E["Sessão revogada no banco"]
    D -- "Não" --> F["Segue sem a revogação; o token vence sozinho"]
    E & F --> G["BFF apaga o cookie"]
    G --> Z(["Página inicial da loja"])
```

---

## UC-CON-06 Gerenciar Endereços de Entrega

- **Ator principal:** Cliente.
- **Objetivo:** manter os endereços para onde os Pedidos podem ser enviados.
- **Pré-condições:** o Cliente está logado.
- **Garantia mínima:** mudar ou excluir um Endereço nunca altera um Pedido existente.
- **Garantia de sucesso:** o Cliente tem de 0 a 5 Endereços, e um deles é o padrão quando houver pelo menos um.

**Fluxo principal**

1. O Cliente abre "Meus endereços" e escolhe adicionar.
2. O Cliente informa o CEP.
3. O sistema consulta o ViaCEP e preenche logradouro, bairro, cidade e UF.
4. O Cliente completa número, complemento, nome do destinatário e um apelido para o Endereço, e salva.
5. O sistema valida e guarda o Endereço. Se for o primeiro, ele vira o padrão.

**Extensões**

- **1a.** O Cliente já tem 5 Endereços: o sistema não deixa adicionar outro e pede que algum seja excluído.
- **1b.** O Cliente edita um Endereço existente: o fluxo segue do passo 2 com os dados atuais preenchidos.
- **1c.** O Cliente exclui um Endereço: o sistema pede confirmação e o exclui. Se ele era o padrão, o mais recente passa a ser.
- **1d.** O Cliente marca outro Endereço como padrão: o sistema troca o padrão.
- **3a.** O ViaCEP não responde ou não conhece o CEP: o sistema deixa o Cliente preencher tudo à mão.
- **5a.** Algum campo obrigatório está vazio ou a UF é inválida: o sistema marca o erro.

**Regras:** RN-FRT-05, RN-FRT-06, RN-PED-02, RN-CON-08.

```mermaid
flowchart TD
    A(["Início"]) --> B{"Ação"}
    B -- "Adicionar" --> C{"Já tem 5 Endereços?"}
    C -- "Sim" --> D["Pede para excluir algum"]
    D --> Z(["Fim"])
    C -- "Não" --> E["Cliente informa o CEP"]
    B -- "Editar" --> E
    E --> F{"ViaCEP respondeu com o endereço?"}
    F -- "Sim" --> G["Preenche logradouro, bairro, cidade e UF"]
    F -- "Não" --> H["Libera preenchimento manual"]
    G & H --> I["Cliente completa número, complemento, destinatário e apelido"]
    I --> J{"Campos válidos?"}
    J -- "Não" --> K["Marca os erros"]
    K --> I
    J -- "Sim" --> L["Guarda o Endereço"]
    L --> M{"É o primeiro?"}
    M -- "Sim" --> N["Vira o padrão"]
    M -- "Não" --> Z
    N --> Z
    B -- "Excluir" --> O["Confirma e exclui"]
    O --> P{"Era o padrão?"}
    P -- "Sim" --> Q["O mais recente vira padrão"]
    P -- "Não" --> Z
    Q --> Z
    B -- "Tornar padrão" --> R["Troca o padrão"]
    R --> Z
```

---

## UC-CON-07 Alterar dados e senha

- **Ator principal:** qualquer Usuário logado.
- **Objetivo:** atualizar nome, telefone, senha ou o consentimento de marketing.
- **Pré-condições:** o ator está logado.
- **Garantia mínima:** a senha só muda se a senha atual estiver certa, exceto no primeiro acesso com senha temporária.
- **Garantia de sucesso:** os dados foram atualizados. Se a senha mudou, as outras sessões foram encerradas.

**Fluxo principal**

1. O ator abre "Minha conta".
2. O ator altera nome ou telefone e salva.
3. O sistema valida e guarda.
4. Para trocar a senha, o ator informa a senha atual e a nova duas vezes.
5. O sistema confere a senha atual, valida a nova (RN-CON-03), troca o hash e encerra as outras sessões, mantendo a atual (RN-CON-09, D-41).

**Extensões**

- **2a.** E-mail e CPF não podem ser alterados por esta tela.
- **2b.** O Cliente marca ou desmarca o consentimento de marketing: o sistema grava a mudança com a data e, se ele foi retirado, para de usar o contato para marketing a partir desse momento.
- **4a.** É o primeiro acesso de uma conta interna: o sistema não pede a senha atual e não libera outras telas até a troca.
- **5a.** A senha atual está errada: o sistema recusa. Valem os mesmos limites de tentativa do UC-CON-03.
- **5b.** A nova senha é inválida ou está na lista de vazadas: o sistema explica e pede outra.

**Regras:** RN-CON-03, RN-CON-05, RN-CON-09, RN-LEG-06.

```mermaid
flowchart TD
    A(["Início"]) --> B{"O que alterar?"}
    B -- "Consentimento de marketing" --> CM["Cliente marca ou desmarca"]
    CM --> CM2["Grava a mudança com a data"]
    CM2 --> Z
    B -- "Nome ou telefone" --> C["Ator altera e salva"]
    C --> D{"Válido?"}
    D -- "Não" --> E["Marca os erros"]
    E --> C
    D -- "Sim" --> F["Guarda os dados"]
    F --> Z(["Fim"])
    B -- "Senha" --> G{"Primeiro acesso com senha temporária?"}
    G -- "Sim" --> I
    G -- "Não" --> H{"Senha atual confere?"}
    H -- "Não" --> H2["Recusa, conta tentativa"]
    H2 --> B
    H -- "Sim" --> I["Ator informa a nova senha duas vezes"]
    I --> J{"Nova senha válida e fora da lista de vazadas?"}
    J -- "Não" --> K["Explica e pede outra"]
    K --> I
    J -- "Sim" --> L["Troca o hash"]
    L --> M["Encerra as outras sessões, mantém a atual"]
    M --> Z
```

---

## UC-CON-08 Exportar dados pessoais

- **Ator principal:** Cliente.
- **Objetivo:** receber uma cópia dos seus dados pessoais (LGPD art. 18).
- **Pré-condições:** o Cliente está logado.
- **Garantia mínima:** o arquivo só tem dados do próprio Cliente, e nunca senha ou tokens.
- **Garantia de sucesso:** o Cliente baixa um arquivo JSON com seus dados.

**Fluxo principal**

1. O Cliente abre "Privacidade" e pede a exportação.
2. O sistema pede a senha de novo.
3. O sistema monta um arquivo JSON com dados da conta, Endereços, Pedidos, Avaliações, Lista de Desejos e consentimentos, guardando apenas a exportação mais recente do Cliente e apagando a anterior (RN-LEG-07, D-66).
4. O Cliente baixa o arquivo.

**Extensões**

- **2a.** A senha está errada: o sistema recusa.
- **3a.** Já houve uma exportação nas últimas 24 horas: o sistema avisa e oferece baixar a anterior.

**Regras:** RN-LEG-04, RN-LEG-07, RN-CON-08.

```mermaid
flowchart TD
    A(["Início"]) --> B["Cliente pede exportação em 'Privacidade'"]
    B --> C{"Senha confirmada?"}
    C -- "Não" --> D["Recusa"]
    D --> Z(["Fim"])
    C -- "Sim" --> E{"Exportou nas últimas 24 h?"}
    E -- "Sim" --> F["Oferece o arquivo anterior"]
    E -- "Não" --> G["Monta JSON com conta, Endereços, Pedidos, Avaliações, Lista de Desejos e consentimentos"]
    F & G --> H["Cliente baixa o arquivo"]
    H --> Z
```

---

## UC-CON-09 Excluir conta

- **Ator principal:** Cliente.
- **Objetivo:** pedir a exclusão dos seus dados (LGPD art. 18).
- **Pré-condições:** o Cliente está logado.
- **Garantia mínima:** os Pedidos e seus dados fiscais nunca são apagados antes de 5 anos.
- **Garantia de sucesso:** os dados pessoais da conta foram anonimizados, as sessões foram encerradas e o e-mail e o CPF ficaram livres para um novo cadastro.

**Fluxo principal**

1. O Cliente abre "Privacidade" e escolhe excluir a conta.
2. O sistema explica o que será apagado e o que fica guardado por obrigação fiscal, e pede a senha e a confirmação.
3. O sistema anonimiza nome, e-mail, CPF, telefone e Endereços salvos. Remove Carrinho, Lista de Desejos, Notificações, consentimentos e exportações de dados. As Avaliações passam a aparecer como "Cliente".
4. O sistema mantém os Pedidos, com o Endereço de Entrega gravado em cada um, pelo prazo de 5 anos.
5. O sistema encerra todas as sessões, desativa o Usuário e leva o ator à loja.

**Extensões**

- **2a.** O Cliente tem Pedido em Aguardando Pagamento, Pago, Em Separação ou Enviado: o sistema não permite a exclusão até que todos estejam Entregues ou Cancelados, e lista quais Pedidos estão pendentes.
- **2b.** A senha está errada: o sistema recusa.

**Regras:** RN-LEG-05, RN-LEG-08, RN-CON-06, RN-CON-09.

```mermaid
flowchart TD
    A(["Início"]) --> B["Cliente escolhe excluir a conta"]
    B --> C{"Há Pedido não finalizado?"}
    C -- "Sim" --> D["Lista os Pedidos pendentes e impede"]
    D --> Z(["Fim"])
    C -- "Não" --> E["Explica o que é apagado e o que fica por 5 anos"]
    E --> F{"Senha e confirmação corretas?"}
    F -- "Não" --> G["Recusa"]
    G --> Z
    F -- "Sim" --> H["Anonimiza nome, e-mail, CPF, telefone e Endereços"]
    H --> I["Remove Carrinho, Lista de Desejos, Notificações, consentimentos e exportações"]
    I --> J["Avaliações passam a 'Cliente'"]
    J --> K["Pedidos mantidos por 5 anos"]
    K --> L["Encerra sessões e desativa o Usuário"]
    L --> Z
```
