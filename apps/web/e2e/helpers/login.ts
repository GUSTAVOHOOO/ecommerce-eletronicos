import { expect, type Page } from '@playwright/test';

export const TIMEOUT_NAVEGACAO_LOGIN_MS = 15_000;

export const CREDENCIAIS_CLIENTE_A = {
  email: 'cliente.a@loja-eletronicos.local',
  senha: 'ClienteADev2026!',
  nome: 'Ana Oliveira',
} as const;

export interface OpcoesLogin {
  urlEsperada?: RegExp | string;
  timeoutMs?: number;
}

/**
 * Submete o formulário de /login aguardando a resposta da Server Action (POST /login)
 * e a conclusão da navegação para o destino esperado com timeout explícito.
 */
export async function submeterLoginEAguardarUrl(
  page: Page,
  urlEsperada: RegExp | string = /\/conta$/,
  timeoutMs = TIMEOUT_NAVEGACAO_LOGIN_MS,
): Promise<void> {
  const respostaAcao = page.waitForResponse(
    (resposta) => {
      if (resposta.request().method() !== 'POST') return false;
      try {
        return new URL(resposta.url()).pathname === '/login';
      } catch {
        return false;
      }
    },
    { timeout: timeoutMs },
  );

  await page.getByRole('button', { name: 'Entrar' }).click();
  const resposta = await respostaAcao;
  expect(resposta.status(), 'Server Action de /login deve responder sem erro 5xx').toBeLessThan(500);

  await expect(page).toHaveURL(urlEsperada, { timeout: timeoutMs });
}

/**
 * Preenche e-mail e senha na tela /login, envia o formulário e aguarda a navegação.
 */
export async function entrarComCredenciais(
  page: Page,
  email: string,
  senha: string,
  opcoes: OpcoesLogin = {},
): Promise<void> {
  const { urlEsperada = /\/conta$/, timeoutMs = TIMEOUT_NAVEGACAO_LOGIN_MS } = opcoes;
  await page.getByLabel('E-mail').fill(email);
  await page.getByLabel('Senha').fill(senha);
  await submeterLoginEAguardarUrl(page, urlEsperada, timeoutMs);
}

/**
 * Acessa /login, autentica o Cliente A padrão do stub e confirma a renderização de /conta.
 */
export async function autenticarClienteA(
  page: Page,
  opcoes: { confirmarPainelConta?: boolean; timeoutMs?: number } = {},
): Promise<void> {
  const { confirmarPainelConta = true, timeoutMs = TIMEOUT_NAVEGACAO_LOGIN_MS } = opcoes;
  await page.goto('/login', { timeout: timeoutMs });
  await entrarComCredenciais(page, CREDENCIAIS_CLIENTE_A.email, CREDENCIAIS_CLIENTE_A.senha, {
    urlEsperada: /\/conta$/,
    timeoutMs,
  });

  if (confirmarPainelConta) {
    await expect(
      page.getByRole('heading', { level: 1, name: `Olá, ${CREDENCIAIS_CLIENTE_A.nome}` }),
    ).toBeVisible({ timeout: timeoutMs });
    await expect(
      page.getByRole('main').getByText(CREDENCIAIS_CLIENTE_A.nome, { exact: true }),
    ).toBeVisible({ timeout: timeoutMs });
  }
}
