import Link from 'next/link';
import { AlertTriangle, Check, ClipboardList, LayoutDashboard, LogOut } from 'lucide-react';
import { CabecalhoVitrine } from '@/components/CabecalhoVitrine';
import { Badge } from '@/components/ui/badge';
import { Button, buttonVariants } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { sair } from '@/lib/sair';
import { destinoPadraoPorPapel } from '@/lib/schemas/auth';
import type { PapelConta } from '@/lib/schemas/conta';
import { MenuConta } from './MenuConta';

export interface UsuarioAreaConta {
  nome: string;
  email: string;
  papel: PapelConta;
  emailVerificado?: boolean;
  cpf?: string | null;
}

export interface AreaContaProps {
  usuario: UsuarioAreaConta;
  secaoAtiva: 'conta' | 'enderecos';
  totalEnderecos?: number;
  children: React.ReactNode;
}

const ROTULO_PAPEL = {
  CLIENTE: 'Conta Cliente',
  ADMINISTRADOR: 'Conta Administrador',
  OPERADOR_LOGISTICO: 'Conta Operador Logístico',
} as const satisfies Record<PapelConta, string>;

const CLASSE_TRILHA =
  'tap inline-flex items-center rounded-lg px-2 font-medium text-primary-text transition-colors duration-[120ms] ease-snappy hover:bg-primary-soft';

function iniciaisDoNome(nome: string): string {
  const partes = nome.trim().split(/\s+/).filter(Boolean);
  const primeira = partes.at(0);
  if (!primeira) return 'U';
  const ultima = partes.length > 1 ? partes.at(-1) : undefined;
  return (ultima ? `${primeira.charAt(0)}${ultima.charAt(0)}` : primeira.slice(0, 2)).toUpperCase();
}

export function mascararCpf(cpf?: string | null): string | null {
  const digitos = cpf?.replace(/\D/g, '') ?? '';
  return digitos.length === 11 ? `•••.${digitos.slice(3, 6)}.${digitos.slice(6, 9)}-••` : null;
}

export function AreaConta({ usuario, secaoAtiva, totalEnderecos, children }: AreaContaProps) {
  const cpfMascarado = mascararCpf(usuario.cpf);
  const ehEnderecos = secaoAtiva === 'enderecos';
  const Saudacao = ehEnderecos ? 'p' : 'h1';

  return (
    <>
      <CabecalhoVitrine rotaAtiva="conta" papel={usuario.papel} />
      <main id="conteudo" className="mx-auto max-w-7xl px-3 py-6 sm:px-4 lg:px-6">
        <div className="space-y-6">
          <nav aria-label="Trilha de navegação" className="flex flex-wrap items-center gap-1 text-sm text-muted-foreground">
            <Link href="/" className={CLASSE_TRILHA}>Início</Link>
            <span aria-hidden="true">/</span>
            {ehEnderecos ? (
              <>
                <Link href="/conta" className={CLASSE_TRILHA}>Minha conta</Link>
                <span aria-hidden="true">/</span>
                <span className="px-2 font-medium text-foreground" aria-current="page">Endereços de Entrega</span>
              </>
            ) : (
              <span className="px-2 font-medium text-foreground" aria-current="page">Minha conta</span>
            )}
          </nav>

          <Card className="[--card-spacing:--spacing(5)] sm:[--card-spacing:--spacing(6)]">
            <CardContent className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex min-w-0 items-start gap-3.5 sm:items-center">
                <span aria-hidden="true" className="grid size-12 shrink-0 place-items-center rounded-full bg-primary-soft text-base font-bold text-primary-text">
                  {iniciaisDoNome(usuario.nome)}
                </span>
                <div className="min-w-0">
                  <Saudacao className={ehEnderecos ? 'text-xl font-semibold tracking-tight text-foreground sm:text-2xl [overflow-wrap:anywhere]' : 'text-2xl font-semibold tracking-tight text-foreground sm:text-3xl [overflow-wrap:anywhere]'}>
                    Olá, <span>{usuario.nome}</span>
                  </Saudacao>
                  <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-sm">
                    <span className="text-muted-foreground [overflow-wrap:anywhere]">{usuario.email}</span>
                    {usuario.emailVerificado === true && <Badge variant="success"><Check aria-hidden="true" strokeWidth={2.25} />E-mail verificado</Badge>}
                    {usuario.emailVerificado === false && <Badge variant="warning"><AlertTriangle aria-hidden="true" strokeWidth={2} />E-mail não verificado</Badge>}
                  </div>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2 sm:justify-end">
                <Badge variant="secondary" className="px-3 py-1 font-medium">{ROTULO_PAPEL[usuario.papel]}</Badge>
                {cpfMascarado && <Badge variant="secondary" className="code px-3 py-1 font-medium text-muted-foreground">CPF {cpfMascarado}</Badge>}
                {usuario.papel === 'ADMINISTRADOR' && (
                  <Link href={destinoPadraoPorPapel('ADMINISTRADOR')} prefetch={false} className={buttonVariants({ variant: 'default', className: 'shrink-0' })}>
                    <LayoutDashboard aria-hidden="true" className="size-4" strokeWidth={1.75} />
                    <span>Ir para o Painel</span>
                  </Link>
                )}
                {usuario.papel === 'OPERADOR_LOGISTICO' && (
                  <Link href={destinoPadraoPorPapel('OPERADOR_LOGISTICO')} prefetch={false} className={buttonVariants({ variant: 'default', className: 'shrink-0' })}>
                    <ClipboardList aria-hidden="true" className="size-4" strokeWidth={1.75} />
                    <span>Ir para a Operação</span>
                  </Link>
                )}
              </div>
            </CardContent>
          </Card>

          {usuario.emailVerificado === false && (
            <section role="status" aria-labelledby="titulo-aviso-email" className="rounded-xl border-l-4 border-l-warning-strong bg-warning-soft p-4 shadow-hairline sm:p-5">
              <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
                <div className="min-w-0">
                  <h2 id="titulo-aviso-email" className="text-base font-semibold text-warning">Confirme seu e-mail para liberar a criação de pedidos</h2>
                  <p className="mt-1 text-sm text-foreground">
                    Enquanto o e-mail estiver pendente, você pode montar seu Carrinho normalmente, mas a finalização de compras fica bloqueada.
                  </p>
                </div>
                <Link href="/verificar-email" className={buttonVariants({ variant: 'default', className: 'shrink-0' })}>Verificar e-mail</Link>
              </div>
            </section>
          )}

          <div className="flex flex-col gap-6 lg:flex-row lg:items-start">
            <aside className="w-full shrink-0 lg:sticky lg:top-32 lg:w-64">
              <Card size="sm">
                <CardContent className="space-y-3">
                  <p className="px-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground lg:px-3">Minha conta</p>
                  <MenuConta papel={usuario.papel} rotaInicial={ehEnderecos ? '/enderecos' : '/conta'} totalEnderecos={totalEnderecos} />
                  <div className="border-t border-border pt-3">
                    <form action={sair}>
                      <Button type="submit" variant="ghost" className="w-full justify-start text-destructive hover:bg-destructive-soft hover:text-destructive">
                        <LogOut aria-hidden="true" strokeWidth={1.75} />
                        <span>Sair</span>
                      </Button>
                    </form>
                  </div>
                </CardContent>
              </Card>
            </aside>
            <div className="min-w-0 flex-1 space-y-6">{children}</div>
          </div>
        </div>
      </main>
    </>
  );
}
