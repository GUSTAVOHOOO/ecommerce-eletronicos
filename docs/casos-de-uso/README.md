# Casos de Uso

Os casos de uso descrevem o que cada ator faz no sistema, do início ao fim, e o que acontece quando algo dá errado. Seguem o modelo de Alistair Cockburn, citam as regras de [`regras-de-negocio.md`](../regras-de-negocio.md) pelo ID e usam os termos do [`GLOSSARY.md`](../../GLOSSARY.md). Cada caso de uso traz um fluxograma em Mermaid com o fluxo principal e as extensões. As máquinas de estado e os diagramas de sequência entre os componentes estão em [`../fluxos/`](../fluxos/README.md).

## Modelo de cada caso de uso

| Campo | Conteúdo |
|---|---|
| **Ator principal** | Quem inicia o caso de uso. |
| **Objetivo** | O que o ator quer conseguir. |
| **Pré-condições** | O que precisa ser verdade antes de começar. |
| **Garantia mínima** | O que o sistema garante mesmo quando o caso de uso falha. |
| **Garantia de sucesso** | Como o sistema fica quando o caso de uso termina bem. |
| **Fluxo principal** | Os passos do caminho feliz, numerados. |
| **Extensões** | Desvios do fluxo principal. `3a` é um desvio no passo 3. |
| **Regras** | As regras de negócio que o caso de uso aplica. |

## Índice

| Arquivo | Casos de uso |
|---|---|
| [01-catalogo-e-carrinho.md](01-catalogo-e-carrinho.md) | UC-CAT-01 Buscar Produtos · UC-CAT-02 Ver Produto · UC-CAT-03 Comparar Produtos · UC-CAR-01 Gerenciar Carrinho · UC-CAR-02 Gerenciar Lista de Desejos |
| [02-conta.md](02-conta.md) | UC-CON-01 Cadastrar-se · UC-CON-02 Verificar e-mail · UC-CON-03 Entrar · UC-CON-04 Recuperar senha · UC-CON-05 Sair · UC-CON-06 Gerenciar Endereços de Entrega · UC-CON-07 Alterar dados e senha · UC-CON-08 Exportar dados pessoais · UC-CON-09 Excluir conta |
| [03-compra-e-pos-venda.md](03-compra-e-pos-venda.md) | UC-COM-01 Finalizar compra · UC-COM-02 Pagar com PIX · UC-COM-03 Pagar com cartão · UC-COM-04 Pagar com boleto · UC-COM-05 Acompanhar Pedido · UC-COM-06 Cancelar Pedido · UC-COM-07 Avaliar Produto · UC-COM-08 Ver Notificações |
| [04-administracao.md](04-administracao.md) | UC-ADM-01 Gerenciar Categorias · UC-ADM-02 Gerenciar Produtos · UC-ADM-03 Movimentar Estoque · UC-ADM-04 Gerenciar Promoções · UC-ADM-05 Gerenciar Cupons · UC-ADM-06 Configurar Frete e limites · UC-ADM-07 Gerenciar contas internas · UC-ADM-08 Consultar e cancelar Pedidos · UC-ADM-09 Resolver Ocorrência · UC-ADM-10 Moderar Avaliações · UC-ADM-11 Ver painel |
| [05-logistica.md](05-logistica.md) | UC-LOG-01 Iniciar separação · UC-LOG-02 Registrar Ocorrência · UC-LOG-03 Expedir Pedido · UC-LOG-04 Confirmar entrega |
| [06-sistema.md](06-sistema.md) | UC-SIS-01 Confirmar Pagamento · UC-SIS-02 Expirar Prazo de Pagamento · UC-SIS-03 Estornar Pagamento · UC-SIS-04 Publicar eventos e Notificações |

## Atores

| Ator | Quem é |
|---|---|
| **Visitante** | Pessoa sem conta, ou que ainda não entrou nela. |
| **Cliente** | Usuário com papel Cliente. Faz tudo o que o Visitante faz e mais. |
| **Administrador** | Usuário interno que gerencia catálogo, estoque, preços, contas e exceções. |
| **Operador Logístico** | Usuário interno que leva o Pedido pago até a entrega. |
| **Gateway de pagamento** | O simulador da ADR-0003. Confirma pagamentos por webhook. |
| **Relógio** | O agendador da API, que dispara a expiração (ADR-0009) e a publicação de eventos (ADR-0008). |

## Diagrama geral

```mermaid
flowchart LR
    V(["Visitante"])
    C(["Cliente"])
    A(["Administrador"])
    O(["Operador Logístico"])
    G(["Gateway de pagamento"])
    R(["Relógio"])

    subgraph Loja["Loja"]
        CAT01["UC-CAT-01 Buscar Produtos"]
        CAT02["UC-CAT-02 Ver Produto"]
        CAT03["UC-CAT-03 Comparar Produtos"]
        CAR01["UC-CAR-01 Gerenciar Carrinho"]
        CON01["UC-CON-01 Cadastrar-se"]
        CON03["UC-CON-03 Entrar"]
        CON04["UC-CON-04 Recuperar senha"]
        CON05["UC-CON-05 Sair"]
    end

    subgraph AreaCliente["Área do Cliente"]
        CAR02["UC-CAR-02 Lista de Desejos"]
        CON02["UC-CON-02 Verificar e-mail"]
        CON06["UC-CON-06 Endereços de Entrega"]
        CON07["UC-CON-07 Dados e senha"]
        CON08["UC-CON-08 Exportar dados"]
        CON09["UC-CON-09 Excluir conta"]
        COM01["UC-COM-01 Finalizar compra"]
        COM02["UC-COM-02 Pagar com PIX"]
        COM03["UC-COM-03 Pagar com cartão"]
        COM04["UC-COM-04 Pagar com boleto"]
        COM05["UC-COM-05 Acompanhar Pedido"]
        COM06["UC-COM-06 Cancelar Pedido"]
        COM07["UC-COM-07 Avaliar Produto"]
        COM08["UC-COM-08 Ver Notificações"]
    end

    subgraph Admin["Painel do Administrador"]
        ADM01["UC-ADM-01 Categorias"]
        ADM02["UC-ADM-02 Produtos"]
        ADM03["UC-ADM-03 Estoque"]
        ADM04["UC-ADM-04 Promoções"]
        ADM05["UC-ADM-05 Cupons"]
        ADM06["UC-ADM-06 Frete e limites"]
        ADM07["UC-ADM-07 Contas internas"]
        ADM08["UC-ADM-08 Pedidos"]
        ADM09["UC-ADM-09 Resolver Ocorrência"]
        ADM10["UC-ADM-10 Moderar Avaliações"]
        ADM11["UC-ADM-11 Painel"]
    end

    subgraph Logistica["Área logística"]
        LOG01["UC-LOG-01 Iniciar separação"]
        LOG02["UC-LOG-02 Registrar Ocorrência"]
        LOG03["UC-LOG-03 Expedir Pedido"]
        LOG04["UC-LOG-04 Confirmar entrega"]
    end

    subgraph Sistema["Processos automáticos"]
        SIS01["UC-SIS-01 Confirmar Pagamento"]
        SIS02["UC-SIS-02 Expirar Prazo"]
        SIS03["UC-SIS-03 Estornar Pagamento"]
        SIS04["UC-SIS-04 Publicar eventos"]
    end

    V --- CAT01 & CAT02 & CAT03 & CAR01 & CON01 & CON03 & CON04
    C --- CAR02 & CON02 & CON06 & CON07 & CON08 & CON09 & CON03
    C --- COM01 & COM02 & COM03 & COM04 & COM05 & COM06 & COM07 & COM08
    A --- ADM01 & ADM02 & ADM03 & ADM04 & ADM05 & ADM06
    A --- ADM07 & ADM08 & ADM09 & ADM10 & ADM11 & COM08
    O --- LOG01 & LOG02 & LOG03 & LOG04 & COM08
    C & A & O --- CON03 & CON04 & CON05 & CON07
    G --- SIS01
    R --- SIS02 & SIS04

    COM01 -. inclui .-> COM02 & COM03 & COM04
    COM06 -. inclui .-> SIS03
    ADM08 -. inclui .-> SIS03
    SIS01 -. inclui .-> SIS03
```

O Cliente também faz tudo o que o Visitante faz. As setas "inclui" indicam que um caso de uso sempre usa o outro como parte do seu fluxo.

## Jornada completa de uma compra

O diagrama abaixo liga os casos de uso na ordem em que acontecem numa compra comum, do catálogo até a Avaliação.

```mermaid
flowchart TD
    A["UC-CAT-01 Buscar Produtos"] --> B["UC-CAT-02 Ver Produto"]
    B --> C["UC-CAR-01 Adicionar ao Carrinho"]
    C --> D{"Está logado?"}
    D -- "Não" --> E["UC-CON-03 Entrar ou UC-CON-01 Cadastrar-se"]
    E --> F["Carrinho do Visitante unido ao do Cliente"]
    F --> G{"E-mail verificado?"}
    D -- "Sim" --> G
    G -- "Não" --> H["UC-CON-02 Verificar e-mail"]
    H --> I
    G -- "Sim" --> I["UC-COM-01 Finalizar compra"]
    I --> J{"Forma de pagamento"}
    J -- "PIX" --> K["UC-COM-02 Pagar com PIX"]
    J -- "Cartão" --> L["UC-COM-03 Pagar com cartão"]
    J -- "Boleto" --> M["UC-COM-04 Pagar com boleto"]
    K & L & M --> N["UC-SIS-01 Confirmar Pagamento"]
    N --> O["Pedido Pago"]
    K & L & M -. "prazo vence" .-> P["UC-SIS-02 Expirar Prazo"]
    P --> Q["Pedido Cancelado"]
    O --> R["UC-LOG-01 Iniciar separação"]
    R --> S["UC-LOG-03 Expedir Pedido"]
    S --> T["UC-LOG-04 Confirmar entrega"]
    T --> U["UC-COM-07 Avaliar Produto"]
    O -. "Cliente desiste" .-> V["UC-COM-06 Cancelar Pedido"]
    R -. "problema" .-> W["UC-LOG-02 Registrar Ocorrência"]
    W --> X["UC-ADM-09 Resolver Ocorrência"]
    X -- "libera" --> S
    X -- "cancela" --> X2["UC-ADM-08 Cancelar Pedido"]
    X2 --> Y
    V --> Y["UC-SIS-03 Estornar Pagamento"]
```
