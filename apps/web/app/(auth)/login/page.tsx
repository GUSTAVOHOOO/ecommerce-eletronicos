import type { Metadata } from 'next';
import Link from 'next/link';
import { AlertTriangle, CheckCircle2 } from 'lucide-react';
import { Card, CardContent, CardDescription, CardHeader } from '@/components/ui/card';
import { FormularioLogin } from './formulario';

export const metadata: Metadata = { title: 'Entrar' };

export default async function Login({
  searchParams,
}: {
  searchParams: Promise<{ retorno?: string; expirou?: string; redefinida?: string }>;
}) {
  const { retorno, expirou, redefinida } = await searchParams;
  return (
    <Card className="[--card-spacing:--spacing(5)] sm:[--card-spacing:--spacing(8)]">
      <CardHeader className="gap-1.5">
        <h1 className="text-2xl font-semibold tracking-tight text-foreground sm:text-3xl">Entrar</h1>
        <CardDescription>Acesse sua conta de cliente, operador logístico ou administrador para continuar.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-5">
        {redefinida === '1' && (
          <div role="status" className="flex items-start gap-2.5 rounded-lg border border-success bg-success-soft p-3 text-sm text-success">
            <CheckCircle2 aria-hidden="true" className="mt-0.5 size-4 shrink-0" strokeWidth={2} />
            <p className="font-medium">Senha redefinida com sucesso. Entre com sua nova senha.</p>
          </div>
        )}
        {expirou === '1' && (
          <div role="status" className="flex items-start gap-2.5 rounded-lg border border-warning-strong bg-warning-soft p-3 text-sm text-warning">
            <AlertTriangle aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-warning-strong" strokeWidth={2} />
            <p className="font-medium">Sua sessão expirou. Entre novamente para continuar.</p>
          </div>
        )}
        <FormularioLogin retorno={retorno} />
        <div className="flex flex-col items-center gap-2 border-t border-border pt-4 text-sm">
          <Link href="/recuperar-senha" className="tap inline-flex items-center justify-center rounded-lg px-3 font-medium text-primary-text underline underline-offset-4 transition-colors duration-[120ms] ease-snappy hover:bg-primary-soft">
            Esqueci minha senha
          </Link>
          <p className="flex flex-wrap items-center justify-center gap-1 text-muted-foreground">
            <span>Ainda não tem conta?</span>
            <Link href="/cadastro" className="tap inline-flex items-center justify-center rounded-lg px-2.5 font-semibold text-primary-text underline underline-offset-4 transition-colors duration-[120ms] ease-snappy hover:bg-primary-soft">
              Criar conta
            </Link>
          </p>
        </div>
      </CardContent>
    </Card>
  );
}
