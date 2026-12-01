import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { NextRequest } from 'next/server';
import { MAX_BYTES_IMAGEM } from '@/lib/schemas/admin-catalogo';

const mocks = vi.hoisted(() => ({
  env: { NODE_ENV: 'test', API_BASE_URL: 'http://api.test/v1', APP_BASE_URL: 'http://localhost:3000', COOKIE_SECRET: 'segredo-cookie-super-confidencial-1234567890', BFF_PROXY_SHARED_SECRET: 'segredo-proxy-bff-super-confidencial-123456', BFF_TRUST_INGRESS_CLIENT_IP: false, SSE_MOCK_ENABLED: false, NEXT_PUBLIC_APP_NAME: 'Loja' },
  fetch: vi.fn(), revalidateTag: vi.fn(), revalidatePath: vi.fn(), refresh: vi.fn(),
}));
vi.mock('@/lib/env', () => ({ obterEnv: () => mocks.env }));
vi.mock('next/cache', () => ({ revalidateTag: mocks.revalidateTag, revalidatePath: mocks.revalidatePath }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: mocks.refresh }) }));
import { POST } from '@/app/api/admin/produtos/[id]/imagens/route';
import { GaleriaImagensAdmin } from '@/components/admin/GaleriaImagensAdmin';

const ID = '123e4567-e89b-42d3-a456-426614174000', IMG2 = '223e4567-e89b-42d3-a456-426614174000';
const conta = (papel: 'ADMINISTRADOR' | 'CLIENTE') => ({ id: ID, papel, nome: 'Admin', email: 'a@loja.test', cpf: null, telefone: null, emailVerificado: true, consentimentoMarketing: false, trocaSenhaObrigatoria: false, criadoEm: '2026-01-01T00:00:00Z' });
const imgSaida = { id: ID, url: `/imagens/${ID}.webp`, arquivo: `${ID}.webp`, ordem: 1, principal: true, larguraPx: 800, alturaPx: 800 };
const jsonRes = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { 'content-type': s >= 400 ? 'application/problem+json' : 'application/json' } });
const arq = (bytes: number, type: string, nome = 'foto.webp') => new File([new Uint8Array(bytes)], nome, { type });
const reqUp = (o: { origin?: string | null; referer?: string; cookie?: string; file?: File; id?: string } = {}) => {
  const headers: Record<string, string> = { 'content-type': 'multipart/form-data; boundary=----m4', ...(o.origin !== null ? { origin: o.origin ?? 'http://localhost:3000' } : {}), ...(o.referer ? { referer: o.referer } : {}), ...(o.cookie ? { cookie: o.cookie } : {}) };
  const req = new NextRequest(`http://localhost:3000/api/admin/produtos/${o.id ?? ID}/imagens`, { method: 'POST', headers }), form = new FormData();
  if (o.file) form.append('arquivo', o.file);
  return { req, ctx: { params: Promise.resolve({ id: o.id ?? ID }) }, spyForm: vi.spyOn(req, 'formData').mockResolvedValue(form) };
};
beforeEach(() => { vi.clearAllMocks(); vi.stubEnv('NODE_ENV', 'test'); vi.stubEnv('APP_BASE_URL', 'http://localhost:3000'); vi.stubGlobal('fetch', mocks.fetch); });
afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); });

describe('POST /api/admin/produtos/[id]/imagens', () => {
  it('bloqueia Origin ausente/divergente (403) e não admin/sem sessão/UUID inválido antes de ler corpo', async () => {
    for (const o of [{ origin: null }, { origin: 'https://evil.test' }, { origin: null, referer: 'https://evil.test/p' }]) {
      const { req, ctx, spyForm } = reqUp({ ...o, cookie: 'dev_acesso=jwt', file: arq(16, 'image/webp') }), res = await POST(req, ctx);
      expect([res.status, (await res.json()).codigo, spyForm.mock.calls.length]).toEqual([403, 'ACESSO_NEGADO', 0]);
    }
    const r401 = reqUp({ file: arq(16, 'image/webp') }); expect([(await POST(r401.req, r401.ctx)).status, r401.spyForm.mock.calls.length]).toEqual([401, 0]);
    mocks.fetch.mockResolvedValueOnce(jsonRes(conta('CLIENTE')));
    const r403 = reqUp({ cookie: 'dev_acesso=jwt-cli', file: arq(16, 'image/webp') }); expect([(await POST(r403.req, r403.ctx)).status, r403.spyForm.mock.calls.length]).toEqual([403, 0]);
    mocks.fetch.mockResolvedValueOnce(jsonRes(conta('ADMINISTRADOR')));
    const r400 = reqUp({ id: 'invalido', cookie: 'dev_acesso=jwt-adm', file: arq(16, 'image/webp') }); expect([(await POST(r400.req, r400.ctx)).status, r400.spyForm.mock.calls.length]).toEqual([400, 0]);
  });
  it('rejeita SVG (400) e > 5 MB (413) antes do upstream, encaminha 201 + revalidação e mascara stack trace', async () => {
    mocks.fetch.mockResolvedValueOnce(jsonRes(conta('ADMINISTRADOR')));
    const svg = reqUp({ cookie: 'dev_acesso=jwt', file: arq(32, 'image/svg+xml', 'x.svg') }), resSvg = await POST(svg.req, svg.ctx);
    expect([resSvg.status, (await resSvg.json()).codigo]).toEqual([400, 'ARQUIVO_IMAGEM_INVALIDO']);
    mocks.fetch.mockResolvedValueOnce(jsonRes(conta('ADMINISTRADOR')));
    const gr = reqUp({ cookie: 'dev_acesso=jwt', file: arq(MAX_BYTES_IMAGEM + 1, 'image/png', 'g.png') }), resGr = await POST(gr.req, gr.ctx);
    expect([resGr.status, (await resGr.json()).codigo, mocks.fetch.mock.calls.length]).toEqual([413, 'ARQUIVO_MUITO_GRANDE', 2]);
    mocks.fetch.mockResolvedValueOnce(jsonRes(conta('ADMINISTRADOR'))).mockResolvedValueOnce(jsonRes(imgSaida, 201));
    const ok = reqUp({ origin: null, referer: 'http://localhost:3000/admin/produtos', cookie: 'dev_acesso=jwt-adm', file: arq(64, 'image/webp') }), res = await POST(ok.req, ok.ctx);
    expect([res.status, await res.json()]).toEqual([201, imgSaida]);
    const [url, init] = mocks.fetch.mock.calls[3]!;
    expect([url, init.method, init.headers.get('authorization'), init.body instanceof FormData, mocks.revalidateTag.mock.calls[0], mocks.revalidatePath.mock.calls[0]]).toEqual([`http://api.test/v1/admin/produtos/${ID}/imagens`, 'POST', 'Bearer jwt-adm', true, ['catalogo', 'max'], [`/admin/produtos/${ID}`]]);
    mocks.fetch.mockResolvedValueOnce(jsonRes(conta('ADMINISTRADOR'))).mockResolvedValueOnce(jsonRes({ codigo: 'LIMITE_IMAGENS_ATINGIDO', title: 'Limite', detail: 'Error: stack at /app/x.ts:9' }, 409));
    const c409 = reqUp({ cookie: 'dev_acesso=jwt-adm', file: arq(64, 'image/webp') }), res409 = await POST(c409.req, c409.ctx);
    expect([res409.status, JSON.stringify(await res409.json()).includes('at /app/x.ts')]).toEqual([409, false]);
  });
});

describe('GaleriaImagensAdmin', () => {
  it('pré-valida SVG/>5 MB, envia via XHR ao BFF, reordena e protege última imagem ativa (RN-CAT-05)', async () => {
    const user = userEvent.setup({ applyAccept: false }), xhrCalls: Array<{ m: string; u: string; body: FormData }> = [];
    class FakeXhr { status = 201; responseText = JSON.stringify(imgSaida); upload = { addEventListener: vi.fn() }; onload: (() => void) | null = null; onerror: (() => void) | null = null; private m = ''; private u = ''; open(m: string, u: string) { this.m = m; this.u = u; } setRequestHeader() {} send(body: FormData) { xhrCalls.push({ m: this.m, u: this.u, body }); this.onload?.(); } }
    vi.stubGlobal('XMLHttpRequest', FakeXhr);
    const aoReordenar = vi.fn().mockResolvedValue({ ok: true }), aoRemover = vi.fn().mockResolvedValue({ ok: true });
    const { rerender } = render(React.createElement(GaleriaImagensAdmin, { produtoId: ID, produtoAtivo: true, imagens: [imgSaida], aoReordenar, aoRemover }));
    expect(screen.getByText(/Desative o produto antes de remover a última imagem/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Remover imagem 1' })).toBeDisabled();
    const input = screen.getByLabelText('Enviar nova imagem') as HTMLInputElement;
    await user.upload(input, arq(16, 'image/svg+xml', 'x.svg')); expect(await screen.findByRole('alert')).toHaveTextContent(/JPEG, PNG ou WebP/i);
    await user.upload(input, arq(MAX_BYTES_IMAGEM + 1, 'image/png', 'g.png')); expect(await screen.findByRole('alert')).toHaveTextContent(/5 MB/i); expect(xhrCalls).toHaveLength(0);
    await user.upload(input, arq(32, 'image/webp', 'ok.webp')); await waitFor(() => expect(xhrCalls).toHaveLength(1));
    expect([xhrCalls[0]!.m, xhrCalls[0]!.u, mocks.refresh.mock.calls.length]).toEqual(['POST', `/api/admin/produtos/${ID}/imagens`, 1]);
    rerender(React.createElement(GaleriaImagensAdmin, { produtoId: ID, produtoAtivo: true, imagens: [imgSaida, { ...imgSaida, id: IMG2, ordem: 2, principal: false }], aoReordenar, aoRemover }));
    await user.click(screen.getByRole('button', { name: 'Subir imagem 2' })); expect(aoReordenar).toHaveBeenCalledWith({ imagens: [{ imagemId: IMG2, ordem: 1, principal: false }, { imagemId: ID, ordem: 2, principal: true }] });
    await user.click(screen.getByRole('button', { name: 'Remover imagem 2' })); expect(aoRemover).toHaveBeenCalledWith(IMG2);
  });
});
