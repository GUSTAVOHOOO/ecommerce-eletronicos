# Roteiro de Pagamento na Apresentação (Stub Local)

> **Atenção:** este fluxo vale **apenas para o stub local** (`pnpm --filter web run front:stub`). Com o back-end real no ar, use o script do Caio: `pnpm --filter api dev:simular-webhook`.

## 1. Subir o front com stub e fazer login

Rode `pnpm --filter web run front:stub` e entre com `cliente.a@loja-eletronicos.local` / `ClienteADev2026!`.

## 2. Cartão de crédito (aprovação e recusa instantâneas)

- **Aprova na hora:** `4242424242424242` (qualquer validade futura e CVV de 3 dígitos).
- **Recusa na hora:** `4000000000000002` (saldo insuficiente).

## 3. PIX ou Boleto (baixa por comando)

1. Finalize uma compra escolhendo **PIX** ou **Boleto**.
2. Copie da tela o **link do pedido** (`/pedidos/<uuid>`, `/admin/pedidos/<uuid>` ou `/operacao/pedidos/<uuid>`), o **PIX copia e cola** (`000201...`) ou o **número do pedido** (`#100001`).
3. Em outro terminal, dê baixa:
   - Aprovar: `pnpm --filter web run pagamento:baixa -- <entrada>` (ex.: `pnpm --filter web run pagamento:baixa -- #100001`)
   - Recusar / Expirar: adicione `--recusar "Motivo"` ou `--expirar`.
4. **Na tela (tempo real via SSE):** o pedido muda para **Pago**, o sino do cliente recebe a notificação e o sino/fila do operador (`operador@loja-eletronicos.local` / `OperadorDev2026!`) recebe o pedido pronto para separação.
