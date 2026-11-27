import { config as carregarDotenv } from 'dotenv';
import { resolve } from 'node:path';
import { validarEnvSeed } from '../config/env.js';

/**
 * Stub do seed padrão idempotente (Marco 0 — D-19, D-51, RNF-FLX-01).
 *
 * Valida todas as variáveis obrigatórias do ambiente e das credenciais iniciais
 * do Administrador (`SEED_ADMIN_EMAIL`, `SEED_ADMIN_TEMP_PASSWORD`). A carga
 * efetiva das tabelas de domínio (Usuários, Configurações, 10 Regiões de Frete,
 * Categorias, Produtos, Promoções e Cupons) entra no Marco 1 junto às migrações
 * das tabelas.
 */
function executarSeed(): void {
  carregarDotenv({ path: resolve(process.cwd(), '.env') });
  const env = validarEnvSeed(process.env);

  console.log(
    JSON.stringify({
      nivel: 'info',
      evento: 'SEED_STUB_MARCO0',
      servico: 'api-seed',
      ambiente: env.NODE_ENV,
      adminEmail: env.SEED_ADMIN_EMAIL,
      mensagem:
        'Ambiente validado para seed com ecommerce_owner. A carga das tabelas de domínio será ativada no Marco 1.',
    }),
  );
}

executarSeed();
