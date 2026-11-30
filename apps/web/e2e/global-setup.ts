import { chromium, expect, request, type FullConfig } from '@playwright/test';
import { autenticarClienteA, TIMEOUT_NAVEGACAO_LOGIN_MS } from './helpers/login';

function usaStubLocal(): boolean {
  if (!process.env.API_BASE_URL) {
    return true;
  }
  const prismPort = Number(process.env.PRISM_PORT ?? '4010');
  try {
    const parsed = new URL(process.env.API_BASE_URL);
    return (
      (parsed.hostname === '127.0.0.1' || parsed.hostname === 'localhost') &&
      Number(parsed.port || (parsed.protocol === 'https:' ? 443 : 80)) === prismPort
    );
  } catch {
    return false;
  }
}

/**
 * Aquece o stub, o Prism e as rotas críticas de autenticação do Next.js antes dos workers
 * paralelos iniciarem, evitando timeouts no primeiro login sob carga.
 */
export default async function globalSetup(config: FullConfig): Promise<void> {
  const porta = Number(process.env.PLAYWRIGHT_PORT ?? '3000');
  const baseURL = config.projects[0]?.use?.baseURL ?? process.env.PLAYWRIGHT_BASE_URL ?? `http://127.0.0.1:${porta}`;
  const stubHost = process.env.STUB_API_HOST ?? '127.0.0.1';
  const stubPort = Number(process.env.STUB_API_PORT ?? '4011');
  const stubControlUrl = process.env.STUB_API_URL ?? `http://${stubHost}:${stubPort}`;
  const executablePath = config.projects[0]?.use?.launchOptions?.executablePath;
  const comStub = usaStubLocal();

  const apiContext = await request.newContext({ baseURL });
  try {
    if (comStub) {
      const saudeStub = await apiContext.get(`${stubControlUrl}/__health`);
      expect(saudeStub.ok(), `Stub deve responder /__health em ${stubControlUrl}`).toBe(true);
      await apiContext.post(`${stubControlUrl}/__reset`);
    }

    // Pré-aquece rotas públicas e verificações de proxy antes do paralelismo.
    await Promise.all([
      apiContext.get('/login'),
      apiContext.get('/acesso-negado'),
      apiContext.get('/conta', { maxRedirects: 0 }),
      apiContext.get('/enderecos', { maxRedirects: 0 }),
      apiContext.get('/trocar-senha-obrigatoria', { maxRedirects: 0 }),
    ]);

    if (comStub) {
      // Executa um login real em browser antes dos workers para aquecer Server Action,
      // validação OpenAPI no Prism (POST /auth/login e GET /conta) e SSR de /conta.
      const browser = await chromium.launch(executablePath ? { executablePath } : undefined);
      try {
        const context = await browser.newContext({ baseURL });
        try {
          const page = await context.newPage();
          await autenticarClienteA(page, { timeoutMs: Math.max(TIMEOUT_NAVEGACAO_LOGIN_MS, 25_000) });
        } finally {
          await context.close();
        }
      } finally {
        await browser.close();
      }

      const reset = await apiContext.post(`${stubControlUrl}/__reset`);
      expect(reset.ok(), `Falha ao resetar stub após warm-up em ${stubControlUrl}/__reset`).toBe(true);
    }
  } finally {
    await apiContext.dispose();
  }
}
