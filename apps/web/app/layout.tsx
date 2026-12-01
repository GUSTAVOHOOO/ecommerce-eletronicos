import type { Metadata } from 'next';
import { DM_Sans, JetBrains_Mono } from 'next/font/google';
import { headers } from 'next/headers';
import './globals.css';

// [CSS-13] Fontes carregadas localmente via next/font (DM Sans + JetBrains Mono).
const dmSans = DM_Sans({
  subsets: ['latin', 'latin-ext'],
  weight: ['400', '500', '600', '700'],
  variable: '--font-dm-sans',
  display: 'swap',
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700'],
  variable: '--font-jetbrains-mono',
  display: 'swap',
});

const NOME_LOJA = process.env.NEXT_PUBLIC_APP_NAME || 'Loja de Eletrônicos';

// [PROD-04] Metadados base em pt-BR com template de título.
export const metadata: Metadata = {
  title: {
    default: `${NOME_LOJA} — Hardware e Eletrônicos Direto ao Consumidor`,
    template: `%s | ${NOME_LOJA}`,
  },
  description:
    'Loja virtual própria de eletrônicos com Especificações claras, preço à vista em BRL e entrega transparente.',
};

// [DESIGN.md §3.3] [PROD-03] Única exceção de script inline: ativa jitless do Zod 4 (CSP sem unsafe-eval) e evita FOUC antes da 1ª pintura.
const SCRIPT_TEMA_ANTI_FOUC = `(function(){try{(globalThis.__zod_globalConfig??={}).jitless=true;var k="tema-loja";var m=localStorage.getItem(k)||"light";var e=m==="dark"||(m==="system"&&window.matchMedia("(prefers-color-scheme: dark)").matches);var r=document.documentElement;r.classList.toggle("dark",e);r.dataset.tema=m;}catch(_){}})();`;

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const nonce = (await headers()).get('x-nonce') ?? undefined;

  return (
    <html
      lang="pt-BR"
      suppressHydrationWarning
      className={`${dmSans.variable} ${jetbrainsMono.variable}`}
    >
      <head>
        <script nonce={nonce} dangerouslySetInnerHTML={{ __html: SCRIPT_TEMA_ANTI_FOUC }} />
      </head>
      <body className="min-h-dvh bg-background text-foreground antialiased">
        <a href="#conteudo" className="skip-link">
          Pular para o conteúdo
        </a>
        <div className="root">{children}</div>
      </body>
    </html>
  );
}
