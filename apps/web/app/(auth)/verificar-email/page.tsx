import type { Metadata } from 'next';
import Link from 'next/link';
import { SenhaAviso } from '@/components/auth/SenhaAviso';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardDescription, CardHeader } from '@/components/ui/card';
import { FormularioVerificacao } from './formulario';

export const metadata: Metadata = { title: 'Verificar e-mail — Volt Eletrônicos', referrer: 'no-referrer' };
export default async function VerificarEmail({ searchParams }: { searchParams: Promise<{ token?: string; pendente?: string }> }) {
  const { token: bruto, pendente } = await searchParams;
  const token = bruto?.trim() || undefined;
  return (
    <Card className="[--card-spacing:--spacing(5)] sm:[--card-spacing:--spacing(8)]">
      <CardHeader className="gap-1.5">
        <Badge variant="warning">Verificação</Badge>
        <h1 className="text-2xl font-semibold tracking-tight text-foreground sm:text-3xl">Verificar e-mail</h1>
        <CardDescription>{token ? 'Confirme abaixo para validar seu endereço de e-mail.' : 'Informe o código recebido por e-mail ou solicite um novo envio.'}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-5">
        {pendente === '1' && (
          <SenhaAviso tipo="aviso">
            <p className="font-semibold">Confirme seu e-mail para liberar a criação de pedidos.</p>
            <p className="mt-0.5 text-xs">Verifique sua caixa de entrada e a pasta de spam.</p>
          </SenhaAviso>
        )}
        <FormularioVerificacao tokenInicial={token} />
        <div className="flex justify-center border-t border-border pt-4 text-sm">
          <Link href="/conta" className="tap inline-flex items-center justify-center rounded-lg px-3 font-medium text-primary-text underline underline-offset-4 transition-colors duration-[120ms] ease-snappy hover:bg-primary-soft">Voltar para minha conta</Link>
        </div>
      </CardContent>
    </Card>
  );
}
