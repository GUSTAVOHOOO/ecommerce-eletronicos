import { CabecalhoVitrine } from '@/components/CabecalhoVitrine';
export default function LayoutLoja({ children }: { children: React.ReactNode }) {
  return (
    <>
      <CabecalhoVitrine />
      {children}
      <footer className="mt-12 border-t border-border px-4 py-8 text-center text-sm text-muted-foreground">
        Volt Eletrônicos · Catálogo de Produtos
      </footer>
    </>
  );
}
