import { randomUUID } from 'node:crypto';
import { expect, test, type APIRequestContext, type Page, type TestInfo } from '@playwright/test';
import { definirTema, executarAuditoriaA11y, verificarSemOverflowHorizontal } from './helpers/a11y';
import { adquirirTravaStub, liberarTravaStub } from './helpers/trava-stub';

const STUB_API_URL = process.env.STUB_API_URL ?? `http://127.0.0.1:${process.env.STUB_API_PORT ?? '4011'}`;
const SENHA_ADMIN_TEMP = process.env.SEED_ADMIN_TEMP_PASSWORD || 'AdminTempDev2026!';
const SENHA_ADMIN = 'AdminOperacao2026!';
const PRODUTO_HUB_ID = '40000000-0000-4000-8000-000000000008';
const ENDERECO_A_ID = '20000000-0000-4000-8000-000000000001';

interface PedidoCriado { id: string; numero: number; }
interface OcorrenciaCriada { id: string; pedidoId: string; numeroPedido: number; }

async function resetarStub(request: APIRequestContext): Promise<void> {
  const res = await request.post(`${STUB_API_URL}/__reset`);
  expect(res.ok(), `Stub indisponível em ${STUB_API_URL}.`).toBe(true);
}

async function postarStub(request: APIRequestContext, rota: '/__webhook' | '/__cenario', data: Record<string, unknown>): Promise<void> {
  const res = await request.post(`${STUB_API_URL}${rota}`, { data });
  expect(res.ok(), `POST ${rota} falhou (${res.status()}).`).toBe(true);
}

async function autenticarApi(request: APIRequestContext, email: string, senha: string): Promise<string> {
  const res = await request.post(`${STUB_API_URL}/auth/login`, { data: { email, senha } });
  expect(res.ok(), `Login API falhou para ${email} (${res.status()}).`).toBe(true);
  const { accessToken } = (await res.json()) as { accessToken?: string };
  expect(accessToken).toBeTruthy();
  return accessToken as string;
}

async function entrarComoAdmin(page: Page, request: APIRequestContext, destino: string): Promise<void> {
  const token = await autenticarApi(request, 'admin@loja-eletronicos.local', SENHA_ADMIN_TEMP);
  const troca = await request.put(`${STUB_API_URL}/conta/senha`, {
    headers: { Authorization: `Bearer ${token}` },
    data: { novaSenha: SENHA_ADMIN },
  });
  expect(troca.status(), 'Troca de senha inicial do Admin falhou.').toBe(204);
  await page.goto(destino);
  await expect(page).toHaveURL(new RegExp(`/login\\?retorno=${encodeURIComponent(destino)}$`));
  await page.getByLabel('E-mail').fill('admin@loja-eletronicos.local');
  await page.getByLabel('Senha').fill(SENHA_ADMIN);
  await page.getByRole('button', { name: 'Entrar' }).click();
  await expect(page).toHaveURL(new RegExp(`${destino.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`));
}

async function criarPedidoPagoApi(request: APIRequestContext, tokenCliente: string): Promise<PedidoCriado> {
  const auth = { Authorization: `Bearer ${tokenCliente}` };
  expect((await request.post(`${STUB_API_URL}/carrinho/itens`, { headers: auth, data: { produtoId: PRODUTO_HUB_ID, quantidade: 1 } })).ok()).toBe(true);
  const rRev = await request.post(`${STUB_API_URL}/pedidos/revisao`, { headers: auth, data: { enderecoEntregaId: ENDERECO_A_ID, formaPagamento: 'PIX', parcelas: 1 } });
  expect(rRev.ok()).toBe(true);
  const { revisaoHash } = (await rRev.json()) as { revisaoHash: string };
  const rPed = await request.post(`${STUB_API_URL}/pedidos`, { headers: { ...auth, 'Idempotency-Key': randomUUID() }, data: { enderecoEntregaId: ENDERECO_A_ID, formaPagamento: 'PIX', parcelas: 1, revisaoHash } });
  expect(rPed.status()).toBe(201);
  const pedido = (await rPed.json()) as PedidoCriado;
  const rPag = await request.post(`${STUB_API_URL}/pedidos/${pedido.id}/pagamentos`, { headers: { ...auth, 'Idempotency-Key': randomUUID() }, data: { forma: 'PIX', parcelas: 1 } });
  expect(rPag.status()).toBe(201);
  await postarStub(request, '/__webhook', { pedidoId: pedido.id, tipo: 'PAGAMENTO_APROVADO' });
  return pedido;
}

async function registrarOcorrenciaApi(request: APIRequestContext, tokenOp: string, pedidoId: string, tipo: 'ESTOQUE_DIVERGENTE' | 'AVARIA', descricao: string): Promise<OcorrenciaCriada> {
  const res = await request.post(`${STUB_API_URL}/operacao/pedidos/${pedidoId}/ocorrencias`, { headers: { Authorization: `Bearer ${tokenOp}` }, data: { tipo, descricao } });
  expect(res.status()).toBe(201);
  return (await res.json()) as OcorrenciaCriada;
}

async function verificarLabelInName(page: Page): Promise<void> {
  const falhas = await page.evaluate(() => {
    const norm = (t: string) => t.replace(/\s+/g, ' ').trim().toLowerCase();
    return Array.from(document.querySelectorAll<HTMLElement>('a[aria-label], button[aria-label]'))
      .filter((el) => {
        const st = window.getComputedStyle(el);
        return st.display !== 'none' && st.visibility !== 'hidden' && el.getClientRects().length > 0;
      })
      .map((el) => ({ tag: el.tagName.toLowerCase(), texto: norm(el.innerText || ''), ariaLabel: norm(el.getAttribute('aria-label') || '') }))
      .filter((i) => i.texto && i.ariaLabel && !i.ariaLabel.includes(i.texto));
  });
  expect(falhas, `WCAG 2.5.3 violado (aria-label sem texto visível): ${JSON.stringify(falhas)}`).toEqual([]);
}

async function auditarTemas(page: Page, testInfo: TestInfo, prefixo: string): Promise<void> {
  await verificarSemOverflowHorizontal(page);
  await verificarLabelInName(page);
  await executarAuditoriaA11y(page, testInfo, `${prefixo}-claro`);
  await definirTema(page, 'dark');
  await verificarSemOverflowHorizontal(page);
  await executarAuditoriaA11y(page, testInfo, `${prefixo}-escuro`);
  await definirTema(page, 'light');
}

test.describe('M4-24: Admin Operação — Contas Internas, Cancelamento com Motivo e Ocorrência 409', () => {
  test.describe.configure({ mode: 'serial' });

  test.beforeEach(async ({ request }) => {
    await adquirirTravaStub();
    try { await resetarStub(request); } catch (erro) { await liberarTravaStub(); throw erro; }
  });

  test.afterEach(async () => { await liberarTravaStub(); });

  test('cria conta interna com senhaTemporaria única e bloqueia auto-desativação e último Administrador (UC-ADM-07)', async ({ page, request }, testInfo) => {
    await entrarComoAdmin(page, request, '/admin/contas-internas');
    await expect(page.getByRole('heading', { level: 1, name: 'Contas internas' })).toBeVisible();

    await page.getByLabel('Nome completo').fill('Marina Operadora');
    await page.getByLabel('E-mail corporativo').fill('marina.operadora@loja-eletronicos.local');
    await page.locator('#conta-papel').selectOption('OPERADOR_LOGISTICO');
    await page.getByRole('button', { name: 'Criar conta' }).click();

    const dialogo = page.getByRole('dialog');
    await expect(dialogo).toBeVisible();
    await expect(dialogo.getByRole('heading', { level: 2, name: /Senha temporária/i })).toBeVisible();
    const senhaTemp = (await dialogo.getByTestId('senha-temporaria-valor').textContent())?.trim() ?? '';
    expect(senhaTemp).toMatch(/^Tmp#\d+!Loja26$/);
    await verificarLabelInName(page);

    await dialogo.getByRole('button', { name: 'Fechar e ocultar senha' }).click();
    await expect(dialogo).toBeHidden();
    await expect(page.getByTestId('senha-temporaria-valor')).toHaveCount(0);
    await expect(page.locator('body')).not.toContainText(senhaTemp);

    await page.reload();
    await expect(page.getByRole('cell', { name: 'Marina Operadora', exact: true })).toBeVisible();
    await expect(page.locator('body')).not.toContainText(senhaTemp);

    const main = page.locator('main');
    await page.getByRole('button', { name: 'Desativar Administrador Inicial' }).click();
    await expect(main.getByRole('alert')).toContainText('Você não pode desativar a própria conta.');

    const selectPapelAdmin = page.getByLabel('Papel de Administrador Inicial');
    await selectPapelAdmin.selectOption('OPERADOR_LOGISTICO');
    await expect(main.getByRole('alert')).toContainText('Não é possível desativar ou alterar o papel do último administrador ativo.');
    await expect(selectPapelAdmin).toHaveValue('ADMINISTRADOR');

    await auditarTemas(page, testInfo, 'admin-contas-internas');
  });

  test('filtra Estornos com falha (D-57) em /admin/pedidos e exige motivo obrigatório no cancelamento (UC-ADM-08)', async ({ page, request }, testInfo) => {
    const tokenCliente = await autenticarApi(request, 'cliente.a@loja-eletronicos.local', 'ClienteADev2026!');
    const pedidoFalha = await criarPedidoPagoApi(request, tokenCliente);
    const pedidoCancelavel = await criarPedidoPagoApi(request, tokenCliente);
    await postarStub(request, '/__cenario', { tipo: 'ESTORNO_FALHA', pedidoId: pedidoFalha.id, motivo: 'Falha temporária no gateway de pagamento' });

    await entrarComoAdmin(page, request, '/admin/pedidos');
    await expect(page.getByRole('heading', { level: 1, name: 'Pedidos e Estornos' })).toBeVisible();
    await expect(page.getByText('Mostrando 2 de 2 pedidos')).toBeVisible();

    const hojeSp = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(new Date());
    const campoDe = page.getByLabel('De', { exact: true });
    const campoAte = page.getByLabel('Até', { exact: true });
    await campoDe.fill('2026-12-20');
    await campoAte.fill('2026-12-10');
    await page.getByRole('button', { name: 'Filtrar' }).click();
    await expect(page.locator('#erro-periodo-pedidos')).toContainText(/menor ou igual/i);

    await campoDe.fill('2020-01-01');
    await campoAte.fill('2020-01-02');
    await page.getByRole('button', { name: 'Filtrar' }).click();
    await expect(page.getByText('Mostrando 0 de 0 pedidos')).toBeVisible();

    await campoDe.fill(hojeSp);
    await campoAte.fill(hojeSp);
    await page.getByRole('button', { name: 'Filtrar' }).click();
    await expect(page.getByText('Mostrando 2 de 2 pedidos')).toBeVisible();

    await page.getByRole('link', { name: 'Limpar' }).click();
    await expect(page).toHaveURL(/\/admin\/pedidos$/);
    await expect(campoDe).toHaveValue('');
    await expect(campoAte).toHaveValue('');

    await page.getByRole('link', { name: 'Filtrar Estornos com falha' }).click();
    await expect(page).toHaveURL(/\/admin\/pedidos\?estornoComFalha=true$/);
    await expect(page.getByText('Mostrando 1 de 1 pedido')).toBeVisible();
    const tabela = page.getByRole('region', { name: 'Tabela de pedidos administrativos' });
    await expect(tabela).toContainText(`#${pedidoFalha.numero}`);
    await expect(tabela).toContainText('Estorno com falha');
    await expect(tabela).not.toContainText(`#${pedidoCancelavel.numero}`);
    await auditarTemas(page, testInfo, 'admin-pedidos-estornos-falha');

    await tabela.getByRole('link', { name: 'Ver detalhe' }).click();
    await expect(page).toHaveURL(new RegExp(`/admin/pedidos/${pedidoFalha.id}$`));
    await expect(page.locator('main').getByRole('alert')).toContainText('Há estorno com falha neste pedido.');

    await page.goto(`/admin/pedidos/${pedidoCancelavel.id}`);
    await expect(page.getByRole('heading', { level: 1, name: `Pedido #${pedidoCancelavel.numero}` })).toBeVisible();
    await auditarTemas(page, testInfo, 'admin-pedido-detalhe');

    await page.getByRole('button', { name: 'Confirmar cancelamento' }).click();
    await expect(page.locator('#motivo-cancelamento-erro')).toContainText('Informe o motivo obrigatório do cancelamento');

    const motivo = 'Cancelamento administrativo por divergência cadastral confirmada.';
    await page.getByLabel('Motivo obrigatório do cancelamento').fill(motivo);
    await page.getByRole('button', { name: 'Confirmar cancelamento' }).click();
    await expect(page.getByText(`Motivo do cancelamento: ${motivo}`)).toBeVisible();
    await expect(page.getByRole('button', { name: 'Confirmar cancelamento' })).toHaveCount(0);
  });

  test('resolve ocorrência e trata 409 OCORRENCIA_JA_RESOLVIDA concorrente via Prism/P-43 (UC-ADM-09)', async ({ page, request }, testInfo) => {
    const tokenCliente = await autenticarApi(request, 'cliente.a@loja-eletronicos.local', 'ClienteADev2026!');
    const tokenOp = await autenticarApi(request, 'operador@loja-eletronicos.local', 'OperadorDev2026!');
    const ped1 = await criarPedidoPagoApi(request, tokenCliente);
    const ped2 = await criarPedidoPagoApi(request, tokenCliente);
    const oc1 = await registrarOcorrenciaApi(request, tokenOp, ped1.id, 'ESTOQUE_DIVERGENTE', 'Falta 1 unidade na prateleira B-04.');
    const oc2 = await registrarOcorrenciaApi(request, tokenOp, ped2.id, 'AVARIA', 'Embalagem externa amassada na conferência.');

    await entrarComoAdmin(page, request, `/admin/ocorrencias/${oc1.id}`);
    await expect(page.getByRole('heading', { level: 1, name: new RegExp(`#${ped1.numero}`) })).toBeVisible();
    await auditarTemas(page, testInfo, 'admin-ocorrencia-aberta');

    await page.getByRole('radio', { name: /Liberar separação/i }).check();
    await page.getByLabel('Observação obrigatória da liberação').fill('Estoque conferido fisicamente, seguir separação.');
    await page.getByRole('button', { name: 'Confirmar liberação da separação' }).click();
    await expect(page.getByRole('heading', { level: 2, name: /Ocorrência resolvida: Separação liberada/i })).toBeVisible();
    await expect(page.getByText('Estoque conferido fisicamente, seguir separação.')).toBeVisible();

    await page.goto(`/admin/ocorrencias/${oc2.id}`);
    await expect(page.getByRole('heading', { level: 2, name: 'Resolver ocorrência' })).toBeVisible();
    await postarStub(request, '/__cenario', {
      tipo: 'OCORRENCIA_JA_RESOLVIDA',
      ocorrenciaId: oc2.id,
      resolucao: 'SEPARACAO_LIBERADA',
      observacao: 'Resolvida antes por outro administrador.',
      resolvidaPorNome: 'Admin Concorrente',
    });

    await page.getByRole('radio', { name: /Cancelar pedido/i }).check();
    await page.getByLabel('Motivo obrigatório do cancelamento').fill('Tentativa concorrente de cancelamento.');
    await page.getByRole('button', { name: 'Confirmar cancelamento do pedido' }).click();
    await expect(page).toHaveURL(new RegExp(`/admin/ocorrencias/${oc2.id}\\?conflito=ja-resolvida$`));
    await expect(page.getByRole('heading', { level: 2, name: /Ocorrência resolvida: Separação liberada/i })).toBeVisible();
    await expect(page.getByRole('heading', { level: 2, name: 'Resolver ocorrência' })).toHaveCount(0);
    await expect(page.locator('main').getByRole('alert')).toContainText(/já foi resolvida/i);
    await expect(page.locator('main').getByRole('alert')).toContainText(/Separação liberada/i);
    await expect(page.getByText('Resolvida antes por outro administrador.')).toBeVisible();
    await expect(page.getByText('Admin Concorrente')).toBeVisible();
    await auditarTemas(page, testInfo, 'admin-ocorrencia-resolvida');
  });

  test('filtra avaliações por Produto em /admin/avaliacoes e exibe sino de notificações no cabeçalho admin (DEF-02, DEF-03, DEF-05)', async ({ page, request }, testInfo) => {
    await entrarComoAdmin(page, request, '/admin/avaliacoes');
    await expect(page.getByRole('heading', { level: 1, name: 'Moderação de Avaliações' })).toBeVisible();
    await expect(page.getByText('Mostrando 5 de 5 avaliações')).toBeVisible();

    const selectProduto = page.getByLabel('Produto');
    await expect(selectProduto).toBeVisible();
    await selectProduto.selectOption('40000000-0000-4000-8000-000000000001');
    await page.getByRole('button', { name: 'Filtrar' }).click();
    await expect(page).toHaveURL(/\/admin\/avaliacoes\?.*produtoId=40000000-0000-4000-8000-000000000001/);
    await expect(page.getByLabel('Produto')).toHaveValue('40000000-0000-4000-8000-000000000001');
    await expect(page.getByText('Mostrando 2 de 2 avaliações')).toBeVisible();

    await page.getByRole('link', { name: 'Limpar' }).click();
    await expect(page).toHaveURL(/\/admin\/avaliacoes$/);
    await expect(page.getByLabel('Produto')).toHaveValue('');
    await expect(page.getByText('Mostrando 5 de 5 avaliações')).toBeVisible();

    const sino = page.locator('header').getByRole('button', { name: /Notificações/i });
    await expect(sino).toHaveAttribute('aria-haspopup', 'dialog');
    await sino.click();
    const popover = page.getByRole('dialog', { name: 'Notificações recentes' });
    await expect(popover).toBeVisible();
    await popover.getByRole('link', { name: 'Ver todas' }).click();
    await expect(page).toHaveURL(/\/admin\/notificacoes$/);
    await auditarTemas(page, testInfo, 'admin-notificacoes-via-sino');
  });
});
