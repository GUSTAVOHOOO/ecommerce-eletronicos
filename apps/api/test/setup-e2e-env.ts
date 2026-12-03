/**
 * Define variáveis de ambiente padrão para execução dos testes e2e locais sem `.env`.
 * Respeita qualquer valor já injetado pelo ambiente (ex.: CI do GitHub Actions).
 */
process.env.NODE_ENV ??= 'test';
process.env.LOG_LEVEL ??= 'fatal';
// Jobs periódicos desligados: os e2e chamam o processamento de um lote diretamente.
process.env.JOBS_HABILITADOS ??= 'false';
// Simulador aceita Estornos sem emitir webhook: os e2e enviam o webhook que quiserem testar.
process.env.GATEWAY_SIMULADO_EMITIR_WEBHOOKS ??= 'false';
process.env.DATABASE_URL_MIGRATIONS ??=
  'postgresql://ecommerce_owner:ecommerce_owner_dev@localhost:5432/ecommerce';
process.env.DATABASE_URL_API ??=
  'postgresql://ecommerce_app:ecommerce_app_dev@localhost:5432/ecommerce';
process.env.JWT_SECRET ??= 'segredo_jwt_e2e_com_mais_de_32_caracteres_0123456789abcdef';
process.env.WEBHOOK_HMAC_SECRET ??=
  'segredo_webhook_e2e_com_mais_de_32_caracteres_0123456789';
process.env.BFF_PROXY_SHARED_SECRET ??=
  'segredo_bff_e2e_com_mais_de_32_caracteres_0123456789abcd';
process.env.APP_BASE_URL ??= 'http://localhost:3000';
process.env.SMTP_HOST ??= 'localhost';
process.env.SMTP_PORT ??= '1025';
process.env.SMTP_FROM ??= 'Loja de Eletrônicos <nao-responda@loja-eletronicos.local>';
process.env.STORAGE_DIR ??= './var/storage/imagens';
process.env.VIACEP_BASE_URL ??= 'https://viacep.com.br/ws';
