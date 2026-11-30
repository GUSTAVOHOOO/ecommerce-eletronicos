import type { Metadata } from 'next';
import { cookies } from 'next/headers';
import Link from 'next/link';
import { CLS_BTN_OUTLINE, CLS_BTN_PRIMARIO } from '@/components/estados/erro-util';
import { Badge } from '@/components/ui/badge';
import { Card } from '@/components/ui/card';
import { lerCookie } from '@/lib/cookie';

export const metadata: Metadata = { title: 'Acesso negado', robots: { index: false } };

type PapelSessao = 'CLIENTE' | 'OPERADOR_LOGISTICO' | 'ADMINISTRADOR';

const CONFIG_PAPEL: Record<PapelSessao, { rotulo: string; explicacao: string; href: string; acao: string }> = {
  CLIENTE: { rotulo: 'Cliente', explicacao: 'Áreas de gestão e logística são exclusivas da equipe interna autorizada.', href: '/conta', acao: 'Acessar Minha conta' },
  OPERADOR_LOGISTICO: { rotulo: 'Operador Logístico', explicacao: 'Esta área não está disponível para o seu perfil operacional.', href: '/operacao/pedidos', acao: 'Ir para a fila de Pedidos' },
  ADMINISTRADOR: { rotulo: 'Administrador', explicacao: 'Esta ação exige outro contexto ou permissão específica.', href: '/admin', acao: 'Abrir Painel do Administrador' },
};
const DESTINOS_PAPEL = [
  ['Cliente', '/ (Vitrine da loja)'],
  ['Operador Logístico', '/operacao/pedidos'],
  ['Administrador', '/admin'],
] as const;

// Leitura local do payload JWT apenas para orientar a navegação na tela 403 (nunca para autorização).
async function obterPapelDoCookie(): Promise<PapelSessao | null> {
  try {
    const partePayload = lerCookie(await cookies(), 'acesso')?.split('.')[1];
    if (!partePayload) return null;
    const dados: unknown = JSON.parse(Buffer.from(partePayload, 'base64url').toString('utf8'));
    const papel = typeof dados === 'object' && dados !== null && 'papel' in dados ? (dados as { papel: unknown }).papel : null;
    return papel === 'CLIENTE' || papel === 'OPERADOR_LOGISTICO' || papel === 'ADMINISTRADOR' ? papel : null;
  } catch {
    return null;
  }
}

export default async function AcessoNegado() {
  const papel = await obterPapelDoCookie();
  const cfg = papel ? CONFIG_PAPEL[papel] : null;
  const inicioPrimario = !papel || papel === 'CLIENTE';

  return (
    <main id="conteudo" className="mx-auto flex min-h-[60dvh] max-w-4xl items-center px-4 py-12">
      <Card className="w-full gap-0 p-6">
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 lg:items-center">
          <div className="lg:col-span-7">
            <Badge variant="destructive" className="code">403 · Acesso negado</Badge>
            <h1 className="mt-3 text-2xl font-semibold tracking-tight text-foreground">Acesso negado</h1>
            <p className="mt-2 text-sm text-muted-foreground">Você não tem permissão para acessar esta página.</p>
            <p className="mt-2 text-sm text-foreground">
              {cfg ? <>Sua conta está conectada como <strong>{cfg.rotulo}</strong>. {cfg.explicacao}</> : 'Entre com uma conta autorizada ou retorne à vitrine da loja.'}
            </p>
            <div className="mt-6 flex flex-wrap gap-2">
              {cfg && !inicioPrimario ? <Link href={cfg.href} prefetch={false} className={CLS_BTN_PRIMARIO}>{cfg.acao}</Link> : null}
              <Link href="/" className={inicioPrimario ? CLS_BTN_PRIMARIO : CLS_BTN_OUTLINE}>Ir para a página inicial</Link>
              {cfg && inicioPrimario ? <Link href={cfg.href} prefetch={false} className={CLS_BTN_OUTLINE}>{cfg.acao}</Link> : null}
              <Link href="/login" prefetch={false} className="tap inline-flex items-center justify-center rounded-lg px-3 text-sm font-medium text-primary-text transition-colors duration-[120ms] ease-snappy hover:bg-primary-soft">Entrar com outra conta</Link>
            </div>
          </div>
          <aside aria-label="Resumo de destino padrão por papel" className="rounded-xl bg-background p-4 lg:col-span-5">
            <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Destino padrão por papel</p>
            <dl className="mt-3 space-y-2.5 text-sm">
              {DESTINOS_PAPEL.map(([rotulo, destino], idx) => (
                <div key={rotulo} className={idx < DESTINOS_PAPEL.length - 1 ? 'flex items-center justify-between gap-2 border-b border-border pb-2' : 'flex items-center justify-between gap-2'}>
                  <dt className="font-medium text-foreground">{rotulo}</dt>
                  <dd className="code text-xs text-muted-foreground">{destino}</dd>
                </div>
              ))}
            </dl>
          </aside>
        </div>
      </Card>
    </main>
  );
}
