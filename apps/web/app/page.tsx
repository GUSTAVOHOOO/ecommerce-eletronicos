import Link from 'next/link';
import { ArrowRight, CheckCircle2, Layers, ShieldCheck, Truck } from 'lucide-react';
import { CabecalhoVitrine } from '@/components/CabecalhoVitrine';
import { Badge } from '@/components/ui/badge';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';

const CONDICOES_LOJA = [
  {
    titulo: 'Frete grátis acima de R$ 299,00',
    descricao:
      'Simulação de Frete e prazo por CEP diretamente na página do Produto e no Carrinho antes do acesso.',
    Icone: Truck,
  },
  {
    titulo: 'Até 12x sem juros no cartão',
    descricao:
      'Parcela mínima de R$ 50,00 com preço à vista em BRL sempre em destaque e sem padrões enganosos.',
    Icone: CheckCircle2,
  },
  {
    titulo: 'Arquitetura BFF segura',
    descricao:
      'Comunicação exclusiva pelo servidor Next.js 16 sobre o contrato @loja/contrato, sem tokens no navegador.',
    Icone: ShieldCheck,
  },
  {
    titulo: 'Design System Hardware Lab',
    descricao:
      'Tokens OKLCH com contraste WCAG 2.2 AA nos temas Claro e Escuro e primitivos Base UI acessíveis.',
    Icone: Layers,
  },
] as const;

export default function PaginaInicial() {
  return (
    <>
      <CabecalhoVitrine rotaAtiva="inicio" />

      <main id="conteudo" className="mx-auto max-w-7xl px-3 py-6 sm:px-4 sm:py-8">
        {/* Destaque principal (baseado em docs/prototipos/home.html) */}
        <section
          aria-labelledby="titulo-hero"
          className="rounded-xl bg-card p-5 shadow-hairline sm:p-8"
        >
          <div className="grid items-center gap-6 lg:grid-cols-12">
            <div className="lg:col-span-7">
              <div className="flex flex-wrap items-center gap-2">
                <Badge variant="default">Marco 0 — Fundação BFF</Badge>
                <Badge variant="success">WCAG 2.2 AA · Claro e Escuro</Badge>
              </div>

              <h1
                id="titulo-hero"
                className="mt-3 text-2xl font-semibold tracking-tight text-foreground sm:text-4xl"
              >
                Notebook ProBook X16 Intel Core Ultra 7 16GB 512GB SSD
              </h1>
              <p className="mt-2 max-w-2xl text-sm text-muted-foreground sm:text-base">
                Vitrine base da Loja de Eletrônicos construída com Next.js 16 App Router,
                Tailwind CSS v4 e primitivos shadcn/ui sobre Base UI. No Marco 1, este espaço
                exibirá Categorias, Produtos e Promoções reais consumidos da API NestJS via{' '}
                <span className="code text-foreground">@loja/contrato</span>.
              </p>

              <div className="mt-5 flex flex-wrap items-baseline gap-x-4 gap-y-1">
                <span className="num text-sm text-muted-foreground line-through">
                  <span className="sr-only">De </span>R$ 5.499,00
                </span>
                <span className="num text-3xl font-bold tracking-tight text-foreground sm:text-4xl">
                  R$ 4.699,00
                </span>
                <span className="text-sm font-medium text-muted-foreground">
                  à vista no PIX ou boleto
                </span>
              </div>
              <p className="num mt-1 text-sm text-muted-foreground">
                ou até 12x de R$ 391,58 sem juros no cartão (total R$ 4.699,00)
              </p>

              <div className="mt-6 flex flex-wrap gap-3">
                <Link
                  href="/design-system"
                  className="tap inline-flex items-center justify-center gap-2 rounded-lg bg-primary px-5 text-sm font-semibold text-primary-foreground transition-[background-color,transform] duration-[120ms] ease-snappy hover:bg-primary-hover active:scale-[0.98]"
                >
                  <span>Explorar Design System</span>
                  <ArrowRight aria-hidden="true" className="size-4" strokeWidth={1.75} />
                </Link>
              </div>
            </div>

            <div className="lg:col-span-5">
              <div className="relative aspect-[4/3] w-full overflow-hidden rounded-xl border border-border bg-muted p-6">
                <svg
                  role="img"
                  aria-label="Ilustração técnica do Notebook ProBook X16"
                  viewBox="0 0 400 300"
                  className="h-full w-full text-foreground"
                  fill="none"
                >
                  <rect
                    x="44"
                    y="34"
                    width="312"
                    height="196"
                    rx="12"
                    fill="var(--card)"
                    stroke="currentColor"
                    strokeWidth="2.5"
                  />
                  <rect
                    x="60"
                    y="50"
                    width="280"
                    height="164"
                    rx="4"
                    fill="var(--background)"
                    stroke="currentColor"
                    strokeWidth="1.2"
                    opacity="0.9"
                  />
                  <circle cx="200" cy="42" r="2.5" fill="currentColor" />
                  <path
                    d="M84 186 L142 128 L186 156 L248 92 L316 144"
                    stroke="var(--primary)"
                    strokeWidth="3"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                  <rect
                    x="84"
                    y="72"
                    width="84"
                    height="10"
                    rx="3"
                    fill="currentColor"
                    opacity="0.25"
                  />
                  <rect
                    x="84"
                    y="90"
                    width="52"
                    height="8"
                    rx="3"
                    fill="var(--primary)"
                    opacity="0.8"
                  />
                  <path
                    d="M22 234 H378 L364 256 H36 Z"
                    fill="var(--card)"
                    stroke="currentColor"
                    strokeWidth="2.5"
                    strokeLinejoin="round"
                  />
                  <rect
                    x="166"
                    y="240"
                    width="68"
                    height="6"
                    rx="3"
                    fill="currentColor"
                    opacity="0.35"
                  />
                </svg>
                <span className="code absolute right-3 bottom-3 rounded-md bg-card px-2 py-1 text-xs font-medium text-muted-foreground shadow-hairline">
                  VLT-NB-X16-512
                </span>
              </div>
            </div>
          </div>
        </section>

        {/* Faixa de condições transparentes da loja */}
        <section aria-labelledby="titulo-condicoes" className="mt-8">
          <h2 id="titulo-condicoes" className="text-xl font-semibold tracking-tight">
            Fundação técnica e transparência comercial
          </h2>
          <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {CONDICOES_LOJA.map(({ titulo, descricao, Icone }) => (
              <Card key={titulo}>
                <CardHeader>
                  <div className="flex items-center gap-2 text-primary-text">
                    <Icone aria-hidden="true" className="size-5 shrink-0" strokeWidth={1.75} />
                    <CardTitle>{titulo}</CardTitle>
                  </div>
                </CardHeader>
                <CardContent>
                  <CardDescription>{descricao}</CardDescription>
                </CardContent>
              </Card>
            ))}
          </div>
        </section>
      </main>

      <footer className="mt-12 border-t border-border bg-card">
        <div className="mx-auto flex max-w-7xl flex-col gap-2 px-4 py-6 text-xs text-muted-foreground sm:flex-row sm:items-center sm:justify-between">
          <p>Volt Eletrônicos — Loja virtual própria (Marco 0 · Next.js 16 App Router BFF).</p>
          <p className="code">pt-BR · BRL · America/Sao_Paulo</p>
        </div>
      </footer>
    </>
  );
}
