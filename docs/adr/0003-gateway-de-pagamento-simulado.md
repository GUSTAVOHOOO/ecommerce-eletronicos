# Gateway de pagamento simulado

Como é um trabalho acadêmico, o pagamento é feito por um gateway simulado dentro do back, sem integração real. Ele trata PIX, cartão de crédito (até 12x) e boleto. O gateway fica atrás de uma interface, para que um provedor real possa ser plugado depois sem mudar o domínio. Dados de cartão nunca são guardados: o simulador recebe apenas um número de cartão de teste, que define se o pagamento é aprovado ou recusado.
