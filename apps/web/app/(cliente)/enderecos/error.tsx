'use client';
import { Button } from '@/components/ui/button';
export default function ErroEnderecos({
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <main id="conteudo" className="mx-auto max-w-3xl space-y-4 px-4 py-8">
      <h1 className="text-2xl font-semibold">Endereços de Entrega</h1>
      <p role="alert">Não foi possível carregar seus endereços.</p>
      <Button type="button" onClick={reset}>
        Tentar de novo
      </Button>
    </main>
  );
}
