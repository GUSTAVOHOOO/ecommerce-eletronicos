import Link from 'next/link';
import { Clock, Lock, ShieldCheck, ShoppingCart } from 'lucide-react';
import { AlternadorTema } from '@/components/AlternadorTema';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent } from '@/components/ui/card';

const PADROES = [
  { Icone: ShieldCheck, cor: 'text-success', titulo: 'Respostas que protegem sua conta', texto: 'Mensagens de login, cadastro e recuperação não revelam se um e-mail ou CPF já está cadastrado.' },
  { Icone: Lock, cor: 'text-primary-text', titulo: 'Sessão protegida no servidor', texto: 'Cookies seguros com proteção HttpOnly e suporte completo a gerenciadores de senha.' },
  { Icone: Clock, cor: 'text-muted-foreground', titulo: 'Proteção contra força bruta', texto: 'Após 5 tentativas incorretas em 15 minutos, novas tentativas ficam bloqueadas por 15 minutos.' },
] as const;

export default function LayoutAuth({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <div className="flex min-h-dvh flex-col">
      <header className="sticky top-0 z-40 border-b border-border bg-card/95 backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center gap-2 px-3 py-2 sm:px-4">
          <Link href="/" className="tap inline-flex min-w-0 shrink-0 items-center gap-2 rounded-lg px-2 font-semibold tracking-tight text-foreground transition-colors duration-[120ms] ease-snappy hover:bg-muted">
            <span aria-hidden="true" className="grid size-7 shrink-0 place-items-center rounded-md bg-primary text-sm font-bold text-primary-foreground">V</span>
            <span className="truncate text-sm sm:text-base">Volt Eletrônicos</span>
          </Link>
          <Badge variant="success" className="hidden md:inline-flex">
            <Lock aria-hidden="true" strokeWidth={2} />Acesso seguro
          </Badge>
          <nav aria-label="Atalhos da loja" className="ml-auto flex items-center gap-2">
            <Link href="/" className="tap hidden items-center justify-center rounded-lg border border-border-strong bg-card px-3 text-xs font-medium text-foreground transition-colors duration-[120ms] ease-snappy hover:bg-muted sm:inline-flex sm:text-sm">
              Voltar à loja
            </Link>
            <AlternadorTema />
          </nav>
        </div>
      </header>
      <main id="conteudo" className="mx-auto w-full max-w-6xl flex-1 scroll-mt-20 px-3 py-5 sm:px-4 sm:py-8">
        <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-12">
          <div className="min-w-0 lg:col-span-7">{children}</div>
          <aside aria-label="Informações de segurança e garantias" className="min-w-0 space-y-4 lg:col-span-5">
            <Card className="[--card-spacing:--spacing(5)]">
              <CardContent className="space-y-3">
                <div className="flex items-center gap-2.5">
                  <span aria-hidden="true" className="grid size-8 shrink-0 place-items-center rounded-lg bg-primary-soft text-primary-text">
                    <ShoppingCart className="size-4" strokeWidth={2} />
                  </span>
                  <h2 className="text-base font-semibold text-foreground">Seu carrinho preservado</h2>
                </div>
                <p className="text-sm text-muted-foreground">Ao entrar ou criar conta, mantemos seus itens e o destino da sua navegação para você continuar de onde parou.</p>
                <ul className="space-y-1.5 rounded-lg border border-border bg-background p-3 text-xs text-muted-foreground">
                  <li>Garantia legal de 90 dias (CDC art. 26, II) e garantia contratual por produto.</li>
                  <li>Direito de arrependimento em até 7 dias corridos após o recebimento.</li>
                  <li>Cancelamento com estorno automático antes do envio do pedido.</li>
                </ul>
              </CardContent>
            </Card>
            <Card className="[--card-spacing:--spacing(5)]">
              <CardContent className="space-y-3">
                <h2 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Padrões de segurança e privacidade</h2>
                <ul className="space-y-3 text-sm">
                  {PADROES.map(({ Icone, cor, titulo, texto }) => (
                    <li key={titulo} className="flex items-start gap-2.5">
                      <Icone aria-hidden="true" className={`mt-0.5 size-4 shrink-0 ${cor}`} strokeWidth={2} />
                      <div>
                        <p className="font-medium text-foreground">{titulo}</p>
                        <p className="text-xs text-muted-foreground">{texto}</p>
                      </div>
                    </li>
                  ))}
                </ul>
              </CardContent>
            </Card>
          </aside>
        </div>
      </main>
      <footer className="mt-10 border-t border-border bg-card">
        <div className="mx-auto flex max-w-6xl flex-col gap-1 px-4 py-4 text-center text-xs text-muted-foreground sm:flex-row sm:items-center sm:justify-between sm:text-left">
          <p>Volt Eletrônicos Ltda. · CNPJ <span className="code">12.345.678/0001-99</span> · <span className="code">atendimento@volteletronicos.exemplo</span></p>
          <p>pt-BR · BRL · America/Sao_Paulo</p>
        </div>
      </footer>
    </div>
  );
}
