// [PROD-01] Validação fail-fast das variáveis de ambiente na subida do servidor Next.js.
export async function register() {
  if (process.env.NEXT_RUNTIME === 'nodejs') {
    const { validarEnvWeb } = await import('@/lib/env');
    validarEnvWeb();
  }
}
