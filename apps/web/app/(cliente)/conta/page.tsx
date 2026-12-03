import type { Metadata } from 'next';
import { AreaConta, mascararCpf } from '@/components/conta/AreaConta';
import { CartaoSessaoConta } from '@/components/conta/CartaoSessaoConta';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardDescription, CardHeader } from '@/components/ui/card';
import { verificarSessao } from '@/lib/dal';
import { PerfilForm } from './perfil-form';
import { PrivacidadeLgpd } from './privacidade-lgpd';
import { SenhaForm } from './senha-form';

export const metadata: Metadata = { title: 'Minha conta' };

// [UC-CON-07] [RN-CON-03] [D-41] Conteúdo de /conta com seções Meus dados e Segurança.
export default async function Conta() {
  const usuario = await verificarSessao({ retorno: '/conta' });
  const cpfMascarado = mascararCpf(usuario.cpf);

  return (
    <AreaConta usuario={usuario} secaoAtiva="conta">
      <div className="space-y-8">
        <section id="meus-dados" aria-labelledby="titulo-perfil" className="scroll-mt-28">
          <h2 id="titulo-perfil" className="text-xl font-semibold tracking-tight text-foreground">Meus dados</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Atualize seu nome e telefone de contato. E-mail e CPF são protegidos e não podem ser alterados por esta tela.
          </p>
          <Card className="mt-4 [--card-spacing:--spacing(5)] sm:[--card-spacing:--spacing(6)]">
            <CardContent>
              <PerfilForm nomeInicial={usuario.nome} telefoneInicial={usuario.telefone}>
                {(usuario.email || cpfMascarado) && (
                  <div className="rounded-lg border border-border bg-background p-4 text-sm">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h3 className="text-sm font-medium text-foreground">Identificação protegida</h3>
                      <Badge variant="secondary" className="font-medium text-muted-foreground">Somente leitura</Badge>
                    </div>
                    <dl className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
                      {usuario.email && (
                        <div className="min-w-0">
                          <dt className="text-xs font-medium text-muted-foreground">E-mail de acesso</dt>
                          <dd className="mt-0.5 font-medium text-foreground [overflow-wrap:anywhere]">{usuario.email}</dd>
                        </div>
                      )}
                      {cpfMascarado && (
                        <div className="min-w-0">
                          <dt className="text-xs font-medium text-muted-foreground">CPF cadastrado</dt>
                          <dd className="code mt-0.5 font-medium text-foreground">{cpfMascarado}</dd>
                        </div>
                      )}
                    </dl>
                    <p className="mt-2.5 text-xs text-muted-foreground">
                      Estes dados são vinculados às notas e aos seus pedidos e não podem ser alterados por esta tela.
                    </p>
                  </div>
                )}
              </PerfilForm>
            </CardContent>
          </Card>
        </section>

        <section id="seguranca" aria-labelledby="titulo-seguranca" className="scroll-mt-28">
          <h2 id="titulo-seguranca" className="text-xl font-semibold tracking-tight text-foreground">Segurança</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Altere sua senha regularmente e gerencie o encerramento da sessão neste navegador.
          </p>
          <div className="mt-4 grid grid-cols-1 gap-4 xl:grid-cols-12">
            <Card className="min-w-0 [--card-spacing:--spacing(5)] sm:[--card-spacing:--spacing(6)] xl:col-span-7">
              <CardHeader>
                <h3 className="text-base font-semibold tracking-tight text-foreground">Alterar senha</h3>
                <CardDescription className="text-xs">
                  Sua sessão atual continua ativa; outras sessões abertas são encerradas.
                </CardDescription>
              </CardHeader>
              <CardContent>
                <SenhaForm papel={usuario.papel} />
              </CardContent>
            </Card>
            <CartaoSessaoConta className="xl:col-span-5" />
          </div>
        </section>

        {usuario.papel === 'CLIENTE' && (
          <section id="privacidade" aria-labelledby="h-privacidade" className="scroll-mt-24">
            <h2 id="h-privacidade" className="text-xl font-semibold tracking-tight text-foreground">Privacidade e LGPD</h2>
            <p className="mt-1 text-sm text-muted-foreground">
              Controle seu consentimento de comunicações, exporte uma cópia dos seus dados pessoais ou solicite a exclusão da conta (LGPD art. 18).
            </p>
            <PrivacidadeLgpd consentimentoMarketingInicial={Boolean(usuario.consentimentoMarketing)} />
          </section>
        )}
      </div>
    </AreaConta>
  );
}
