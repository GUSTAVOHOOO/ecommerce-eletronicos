import type { Metadata } from 'next';
import Link from 'next/link';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardDescription, CardHeader } from '@/components/ui/card';
import { FormularioRedefinicao, FormularioSolicitacao } from './formulario';

export const metadata: Metadata = { title: 'Recuperar senha — Volt Eletrônicos', referrer: 'no-referrer' };
export default async function RecuperarSenha({ searchParams }: { searchParams: Promise<{ token?: string }> }) {
  const token = (await searchParams).token?.trim() || undefined;
  return (
    <Card className="[--card-spacing:--spacing(5)] sm:[--card-spacing:--spacing(8)]">
      <CardHeader className="gap-1.5">
        <Badge variant="default">{token ? 'Etapa 2 de 2' : 'Etapa 1 de 2'}</Badge>
        <h1 className="text-2xl font-semibold tracking-tight text-foreground sm:text-3xl">{token ? 'Redefinir senha' : 'Recuperar senha'}</h1>
        <CardDescription>{token ? 'Crie uma nova senha para voltar a acessar sua conta. Todas as sessões anteriores serão encerradas.' : 'Informe seu e-mail para receber o link temporário de redefinição de senha.'}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-5">
        {token && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-background px-3 py-2 text-xs text-muted-foreground">
            <span>Link de uso único recebido na URL.</span>
            <Badge variant="secondary">Validade: 30 min</Badge>
          </div>
        )}
        {token ? <FormularioRedefinicao token={token} /> : <FormularioSolicitacao />}
        <div className="flex flex-wrap items-center justify-center gap-1 border-t border-border pt-4 text-sm text-muted-foreground">
          <span>Lembrou sua senha?</span>
          <Link href="/login" className="tap inline-flex items-center justify-center rounded-lg px-2.5 font-semibold text-primary-text underline underline-offset-4 transition-colors duration-[120ms] ease-snappy hover:bg-primary-soft">Voltar para o login</Link>
        </div>
      </CardContent>
    </Card>
  );
}
