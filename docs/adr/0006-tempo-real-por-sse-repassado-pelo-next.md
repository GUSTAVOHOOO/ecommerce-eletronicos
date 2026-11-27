# Status do Pedido em tempo real por SSE, repassado pelo Next

O Status do Pedido e as Notificações chegam ao navegador por Server-Sent Events. A API expõe o fluxo e um Route Handler do Next o repassa, mantendo a regra de que o navegador não fala direto com a API (ADR-0002). Escolhemos SSE em vez de WebSocket porque a comunicação só vai do servidor para o cliente. Escolhemos SSE em vez de polling porque o requisito pede tempo real. O Prism não simula SSE, então o front usa um emissor falso até o back ficar pronto.
