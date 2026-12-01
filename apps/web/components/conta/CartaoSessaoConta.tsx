import { LogOut } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { sair } from '@/lib/sair';
import { cn } from '@/lib/utils';

// [UC-CON-05] [RN-CON-09] [D-41] Cartão de sessão ativa e saída segura via Server Action.
export function CartaoSessaoConta({ className }: { className?: string }) {
  return (
    <Card className={cn('min-w-0 justify-between [--card-spacing:--spacing(5)] sm:[--card-spacing:--spacing(6)]', className)}>
      <CardContent className="flex h-full flex-col justify-between gap-6">
        <div className="space-y-4">
          <div>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-base font-semibold tracking-tight text-foreground">Sessão neste navegador</h3>
              <Badge variant="success">
                <span aria-hidden="true" className="size-2 rounded-full bg-success" />
                <span>Ativa</span>
              </Badge>
            </div>
            <p className="mt-1 text-sm text-muted-foreground">
              Sua autenticação usa cookies seguros gerenciados pelo servidor. Ao sair, o acesso neste navegador é revogado e você retorna à página inicial.
            </p>
          </div>
          <div className="space-y-2 rounded-lg border border-border bg-background p-4 text-xs text-muted-foreground">
            <p className="font-semibold text-foreground">Regras de proteção da conta</p>
            <ul className="list-disc space-y-1.5 pl-4">
              <li><strong className="text-foreground">Troca de senha:</strong> mantém esta sessão ativa e encerra sessões em outros dispositivos.</li>
              <li><strong className="text-foreground">Recuperação de senha:</strong> encerra todas as sessões ativas e exige novo acesso.</li>
              <li><strong className="text-foreground">Limite de tentativas:</strong> após 5 erros em 15 minutos, novas tentativas são bloqueadas temporariamente.</li>
            </ul>
          </div>
        </div>
        <div className="border-t border-border pt-4">
          <form action={sair}>
            <Button type="submit" variant="outline" className="w-full text-destructive hover:bg-destructive-soft hover:text-destructive">
              <LogOut aria-hidden="true" strokeWidth={1.75} />
              <span>Sair da conta</span>
            </Button>
          </form>
        </div>
      </CardContent>
    </Card>
  );
}
