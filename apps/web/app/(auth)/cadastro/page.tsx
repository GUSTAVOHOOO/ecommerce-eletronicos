import type { Metadata } from 'next';
import Link from 'next/link';
import { Card, CardContent, CardDescription, CardHeader } from '@/components/ui/card';
import { FormularioCadastro } from './formulario';

export const metadata: Metadata = { title: 'Criar conta' };

export default async function Cadastro({ searchParams }: { searchParams: Promise<{ retorno?: string }> }) {
  const { retorno } = await searchParams;
  return (
    <Card className="[--card-spacing:--spacing(5)] sm:[--card-spacing:--spacing(8)]">
      <CardHeader className="gap-1.5">
        <h1 className="text-2xl font-semibold tracking-tight text-foreground sm:text-3xl">Criar conta</h1>
        <CardDescription>Preencha seus dados para cadastrar sua conta de cliente. Seu carrinho será preservado.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-5">
        <FormularioCadastro retorno={retorno} />
        <div className="flex flex-wrap items-center justify-center gap-1 border-t border-border pt-4 text-sm text-muted-foreground">
          <span>Já tem conta?</span>
          <Link
            href="/login"
            className="tap inline-flex items-center justify-center rounded-lg px-2.5 font-semibold text-primary-text underline underline-offset-4 transition-colors duration-[120ms] ease-snappy hover:bg-primary-soft"
          >
            Entrar
          </Link>
        </div>
      </CardContent>
    </Card>
  );
}
