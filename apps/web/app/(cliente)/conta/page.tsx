import Link from 'next/link';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader } from '@/components/ui/card';
import { CabecalhoVitrine } from '@/components/CabecalhoVitrine';
import { verificarSessao } from '@/lib/dal';
import { sair } from '@/lib/sair';
import { PerfilForm } from './perfil-form';
import { PrivacidadeLgpd } from './privacidade-lgpd';
import { SenhaForm } from './senha-form';

export default async function Conta() {
  const usuario = await verificarSessao({ retorno: '/conta' });
  return (
    <>
      <CabecalhoVitrine rotaAtiva="conta" />
      <main id="conteudo" className="mx-auto max-w-3xl px-4 py-8">
        <Card>
          <CardHeader>
            <h1 className="text-2xl font-semibold">Minha conta</h1>
          </CardHeader>
          <CardContent className="space-y-6">
            {usuario.emailVerificado === false && (
              <p role="status" className="rounded-lg bg-warning-soft p-3 text-sm text-warning">
                Confirme seu e-mail para liberar a criação de pedidos.{' '}
                <Link href="/verificar-email" className="inline-flex min-h-7 items-center font-medium underline">
                  Verificar e-mail
                </Link>
              </p>
            )}
            <dl className="space-y-3">
              <div>
                <dt className="text-sm text-muted-foreground">Nome</dt>
                <dd className="[overflow-wrap:anywhere]">{usuario.nome}</dd>
              </div>
              <div>
                <dt className="text-sm text-muted-foreground">E-mail</dt>
                <dd className="[overflow-wrap:anywhere]">{usuario.email}</dd>
              </div>
            </dl>
            {usuario.papel === 'CLIENTE' && (
              <div className="border-t border-border pt-5">
                <Link href="/enderecos" className="inline-flex min-h-7 items-center text-sm font-medium text-primary-text underline">
                  Endereços de Entrega
                </Link>
              </div>
            )}
            <section aria-labelledby="titulo-perfil" className="border-t border-border pt-5">
              <h2 id="titulo-perfil" className="mb-4 text-lg font-semibold">
                Dados cadastrais
              </h2>
              <PerfilForm nomeInicial={usuario.nome} telefoneInicial={usuario.telefone} />
            </section>
            <section aria-labelledby="titulo-senha" className="border-t border-border pt-5">
              <h2 id="titulo-senha" className="mb-4 text-lg font-semibold">Alterar senha</h2>
              <SenhaForm papel={usuario.papel} />
            </section>
            {usuario.papel === 'CLIENTE' && (
              <section aria-labelledby="titulo-privacidade" className="border-t border-border pt-5">
                <h2 id="titulo-privacidade" className="mb-4 text-lg font-semibold">Privacidade e LGPD</h2>
                <PrivacidadeLgpd consentimentoMarketingInicial={Boolean(usuario.consentimentoMarketing)} />
              </section>
            )}
            <form action={sair} className="border-t border-border pt-5">
              <Button type="submit" variant="outline">
                Sair
              </Button>
            </form>
          </CardContent>
        </Card>
      </main>
    </>
  );
}
