import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { SenhaAviso } from '@/components/auth/SenhaAviso';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardDescription, CardHeader } from '@/components/ui/card';
import { verificarSessao } from '@/lib/dal';
import { FormularioTroca } from './formulario';

export const metadata: Metadata = { title: 'Troque sua senha' };
export default async function TrocarSenhaObrigatoria({ searchParams }: { searchParams: Promise<{ retorno?: string }> }) {
  const usuario = await verificarSessao({ permitirTrocaSenhaObrigatoria: true, retorno: '/trocar-senha-obrigatoria' });
  if (!usuario.trocaSenhaObrigatoria) redirect('/conta');
  if (!['ADMINISTRADOR', 'OPERADOR_LOGISTICO'].includes(usuario.papel)) redirect('/acesso-negado');
  const { retorno } = await searchParams;
  return (
    <Card className="[--card-spacing:--spacing(5)] sm:[--card-spacing:--spacing(8)]">
      <CardHeader className="gap-1.5">
        <Badge variant="warning">Conta interna</Badge>
        <h1 className="text-2xl font-semibold tracking-tight text-foreground sm:text-3xl">Troque sua senha</h1>
        <CardDescription>Para continuar, crie uma nova senha para sua conta interna.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-5">
        <SenhaAviso tipo="aviso">
          <p className="font-semibold">Primeiro acesso com senha temporária</p>
          <p className="mt-0.5 text-xs">O acesso ao painel e às rotas restritas permanece bloqueado até você salvar uma senha definitiva de 12 a 64 caracteres.</p>
        </SenhaAviso>
        <FormularioTroca retorno={retorno} />
      </CardContent>
    </Card>
  );
}
