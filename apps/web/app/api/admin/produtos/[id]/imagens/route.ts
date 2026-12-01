// [UC-ADM-02] [RN-CAT-05] [RN-CAT-06] [D-22] [RNF-SEG-12] [RNF-SEG-20] [RNF-DES-07] Proxy multipart de imagens de Produto.
import { randomUUID } from 'node:crypto';
import { revalidatePath, revalidateTag } from 'next/cache';
import { NextResponse, type NextRequest } from 'next/server';
import { z } from 'zod';
import { imagemProdutoSaidaSchema } from '@/lib/admin-catalogo';
import { requisitarApi, requisitarMultipartApi } from '@/lib/api';
import { ehApiError } from '@/lib/api-error';
import { renovarSessao, usuarioContaSchema, type Sessao } from '@/lib/auth';
import { apagarSessao, gravarSessao, lerSessao } from '@/lib/cookie';
import { obterEnv } from '@/lib/env';
import { resultadoDeErro } from '@/lib/erros-api';
import { arquivoImagemProdutoSchema, MAX_BYTES_IMAGEM } from '@/lib/schemas/admin-catalogo';

export const runtime = 'nodejs', dynamic = 'force-dynamic';
const UUID = z.uuid(), FOLGA = 65_536;
const prob = (status: number, codigo: string, title: string, detail: string, correlationId: string, instance: string, extras?: Record<string, string>) =>
  new NextResponse(JSON.stringify({ type: 'about:blank', title, status, detail, instance, correlationId, codigo, erros: [] }), { status, headers: { 'Content-Type': 'application/problem+json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Correlation-Id': correlationId, ...extras } });
const origemOk = (req: NextRequest, base: string): boolean => {
  const esperada = new URL(base).origin, origin = req.headers.get('origin'), ref = req.headers.get('referer');
  if (origin !== null) return origin === esperada;
  try { return Boolean(ref && new URL(ref).origin === esperada); } catch { return false; }
};
const msgSegura = (e: unknown) => { const r = resultadoDeErro(e); return r.erro ?? Object.values(r.errors ?? {}).flat()[0] ?? 'Não foi possível enviar a imagem.'; };

export async function POST(request: NextRequest, context: { params: Promise<{ id: string }> }): Promise<NextResponse> {
  const hCid = request.headers.get('x-correlation-id')?.trim(), cid = hCid && /^[A-Za-z0-9._-]{1,128}$/.test(hCid) ? hCid : randomUUID();
  const { id } = await context.params, inst = `/api/admin/produtos/${id}/imagens`;
  if (!origemOk(request, obterEnv().APP_BASE_URL)) return prob(403, 'ACESSO_NEGADO', 'Acesso negado', 'Origem da requisição inválida.', cid, inst);
  const sessao = lerSessao(request.cookies);
  let token = sessao.accessToken, renovada: Sessao | undefined;
  const renovar = async () => { if (renovada || !sessao.refreshToken) return undefined; renovada = await renovarSessao(sessao.refreshToken, request.headers); return renovada.accessToken; };
  const falhar = (e: unknown) => {
    if (!ehApiError(e) || e.status < 400 || e.status >= 500) return prob(502, 'ERRO_INTERNO', 'Serviço indisponível', 'Não foi possível enviar a imagem.', cid, inst);
    const res = prob(e.status, e.codigo, e.title, msgSegura(e), e.correlationId, inst, e.status === 429 && e.retryAfterSegundos !== undefined ? { 'Retry-After': String(e.retryAfterSegundos) } : undefined);
    if (e.status === 401) apagarSessao(res.cookies); return res;
  };
  if (!token) { try { token = await renovar(); } catch (e) { return falhar(e); } }
  if (!token) return prob(401, 'NAO_AUTENTICADO', 'Não autenticado', 'Sessão ausente ou inválida.', cid, inst);
  try {
    const lerConta = (t: string) => requisitarApi({ metodo: 'get', caminho: '/conta', cache: 'no-store', tokenAcesso: t, correlationId: cid, cabecalhosEntrada: request.headers });
    let contaRes;
    try { contaRes = await lerConta(token); } catch (e) { const novo = ehApiError(e) && e.status === 401 ? await renovar() : undefined; if (!novo) throw e; token = novo; contaRes = await lerConta(token); }
    const u = usuarioContaSchema.parse(contaRes.dados);
    if (u.trocaSenhaObrigatoria) return prob(403, 'TROCA_SENHA_OBRIGATORIA', 'Acesso negado', 'Troque sua senha para continuar.', cid, inst);
    if (u.papel !== 'ADMINISTRADOR') return prob(403, 'ACESSO_NEGADO', 'Acesso negado', 'Apenas administradores podem enviar imagens.', cid, inst);
  } catch (e) { return falhar(e); }
  if (!UUID.safeParse(id).success) return prob(400, 'VALIDACAO_ENTRADA', 'Parâmetro inválido', 'Identificador de produto inválido.', cid, inst);
  if (!(request.headers.get('content-type') ?? '').toLowerCase().includes('multipart/form-data')) return prob(400, 'VALIDACAO_ENTRADA', 'Conteúdo inválido', 'Envie em multipart/form-data.', cid, inst);
  const cl = request.headers.get('content-length');
  if (cl && /^\d+$/.test(cl) && Number(cl) > MAX_BYTES_IMAGEM + FOLGA) return prob(413, 'ARQUIVO_MUITO_GRANDE', 'Arquivo muito grande', 'O arquivo excede o tamanho máximo de 5 MB.', cid, inst);
  let entrada: FormData;
  try { entrada = await request.formData(); } catch { return prob(400, 'VALIDACAO_ENTRADA', 'Corpo inválido', 'Não foi possível ler o arquivo enviado.', cid, inst); }
  const bruto = entrada.get('arquivo');
  if (!bruto || typeof bruto === 'string') return prob(400, 'VALIDACAO_ENTRADA', 'Arquivo ausente', 'Selecione um arquivo de imagem.', cid, inst);
  if (bruto.size > MAX_BYTES_IMAGEM) return prob(413, 'ARQUIVO_MUITO_GRANDE', 'Arquivo muito grande', 'O arquivo excede o tamanho máximo de 5 MB.', cid, inst);
  const ok = arquivoImagemProdutoSchema.safeParse(bruto);
  if (!ok.success) return prob(400, 'ARQUIVO_IMAGEM_INVALIDO', 'Imagem inválida', ok.error.issues[0]?.message ?? 'Envie uma imagem JPEG, PNG ou WebP.', cid, inst);
  const envio = new FormData(), principal = entrada.get('principal');
  envio.append('arquivo', ok.data, ok.data.name || 'imagem'); if (principal === 'true' || principal === 'false') envio.append('principal', principal);
  try {
    const res = await requisitarMultipartApi({ metodo: 'post', caminho: '/admin/produtos/{produtoId}/imagens', parametrosCaminho: { produtoId: id }, corpoFormData: envio, cache: 'no-store', tokenAcesso: token, correlationId: cid, signal: request.signal, cabecalhosEntrada: request.headers });
    const imagem = imagemProdutoSaidaSchema.parse(res.dados); revalidateTag('catalogo', 'max'); revalidatePath(`/admin/produtos/${id}`);
    const resposta = NextResponse.json(imagem, { status: 201, headers: { 'Cache-Control': 'no-store', 'X-Correlation-Id': res.correlationId } });
    if (renovada) gravarSessao(resposta.cookies, renovada); return resposta;
  } catch (e) { return falhar(e); }
}
