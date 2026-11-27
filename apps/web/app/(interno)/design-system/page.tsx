import type { Metadata } from 'next';
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  Package,
  Search,
  Truck,
  XCircle,
} from 'lucide-react';
import { CabecalhoVitrine } from '@/components/CabecalhoVitrine';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { Input } from '@/components/ui/input';

// [DEC-12] [PROD-04] Rota interna de vitrine do Design System com dados estáticos e noindex.
export const metadata: Metadata = {
  title: 'Vitrine do Design System',
  description:
    'Catálogo interno de tokens OKLCH, escala tipográfica e primitivos shadcn/ui sobre Base UI nos temas Claro e Escuro.',
  robots: {
    index: false,
    follow: false,
  },
};

const TOKENS_SUPERFICIE = [
  {
    nome: '--background',
    classe: 'bg-background text-foreground border border-border-strong',
    uso: 'Canvas principal (Cinza Técnico / Grafite)',
  },
  {
    nome: '--card',
    classe: 'bg-card text-card-foreground shadow-hairline',
    uso: 'Cards de Produto, painéis e formulários',
  },
  {
    nome: '--muted',
    classe: 'bg-muted text-foreground border border-border',
    uso: 'Superfície sutil, cabeçalhos de tabela e skeletons',
  },
  {
    nome: '--primary',
    classe: 'bg-primary text-primary-foreground',
    uso: 'CTA primário (Laranja Engenharia AA)',
  },
  {
    nome: '--primary-soft / --primary-text',
    classe: 'bg-primary-soft text-primary-text',
    uso: 'Texto laranja acessível e selo de Promoção',
  },
  {
    nome: '--success-soft / --success',
    classe: 'bg-success-soft text-success',
    uso: 'PIX aprovado, Em Estoque, Frete grátis, Entregue',
  },
  {
    nome: '--warning-soft / --warning',
    classe: 'bg-warning-soft text-warning',
    uso: 'Aguardando Pagamento, Estoque Mínimo e atraso > 2 dias úteis',
  },
  {
    nome: '--destructive-soft / --destructive',
    classe: 'bg-destructive-soft text-destructive',
    uso: 'Erro de validação, Cancelado, Ocorrência e Estorno com falha',
  },
] as const;

const STATUS_PEDIDO_EXEMPLOS = [
  {
    rotulo: 'Aguardando Pagamento',
    variante: 'warning' as const,
    Icone: Clock,
  },
  {
    rotulo: 'Pago',
    variante: 'success' as const,
    Icone: CheckCircle2,
  },
  {
    rotulo: 'Em Separação',
    variante: 'default' as const,
    Icone: Package,
  },
  {
    rotulo: 'Enviado',
    variante: 'secondary' as const,
    Icone: Truck,
  },
  {
    rotulo: 'Entregue',
    variante: 'success' as const,
    Icone: CheckCircle2,
  },
  {
    rotulo: 'Cancelado',
    variante: 'destructive' as const,
    Icone: XCircle,
  },
] as const;

export default function PaginaDesignSystem() {
  return (
    <>
      <CabecalhoVitrine rotaAtiva="design-system" />

      <main id="conteudo" className="mx-auto max-w-7xl space-y-10 px-3 py-6 sm:px-4 sm:py-8">
        {/* Cabeçalho da vitrine */}
        <section aria-labelledby="titulo-ds" className="rounded-xl bg-card p-6 shadow-hairline">
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="default">DEC-12 · Uso interno</Badge>
            <Badge variant="secondary">Hardware Lab Industrial</Badge>
            <Badge variant="outline">Base UI + Tailwind CSS v4</Badge>
          </div>
          <h1 id="titulo-ds" className="mt-3 text-2xl font-semibold tracking-tight sm:text-3xl">
            Vitrine do Design System
          </h1>
          <p className="mt-2 max-w-3xl text-sm text-muted-foreground sm:text-base">
            Referência visual viva dos tokens semânticos OKLCH de{' '}
            <span className="code text-foreground">DESIGN.md</span>, escala tipográfica e
            primitivos <span className="code text-foreground">shadcn/ui</span> sobre{' '}
            <span className="code text-foreground">@base-ui/react</span>. Alterne entre os temas
            Claro, Escuro e Sistema no cabeçalho para validar o contraste WCAG 2.2 AA em tempo
            real.
          </p>
        </section>

        {/* 1. Tokens de cor */}
        <section aria-labelledby="titulo-tokens" className="space-y-4">
          <div>
            <h2 id="titulo-tokens" className="text-xl font-semibold tracking-tight">
              Tokens semânticos de cor (Claro e Escuro)
            </h2>
            <p className="text-sm text-muted-foreground">
              Laranja como texto utiliza sempre{' '}
              <span className="code text-primary-text">text-primary-text</span> e avisos utilizam{' '}
              <span className="code text-warning">text-warning</span> para garantir contraste ≥
              4,5:1.
            </p>
          </div>

          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {TOKENS_SUPERFICIE.map((token) => (
              <div
                key={token.nome}
                className="flex flex-col justify-between rounded-xl bg-card p-4 shadow-hairline"
              >
                <div
                  className={`flex min-h-20 items-end rounded-lg p-3 text-xs font-semibold ${token.classe}`}
                >
                  <span className="code">{token.nome}</span>
                </div>
                <p className="mt-3 text-xs text-muted-foreground">{token.uso}</p>
              </div>
            ))}
          </div>
        </section>

        {/* 2. Escala tipográfica */}
        <section aria-labelledby="titulo-tipografia" className="space-y-4">
          <div>
            <h2 id="titulo-tipografia" className="text-xl font-semibold tracking-tight">
              Tipografia: DM Sans, números tabulares e JetBrains Mono
            </h2>
            <p className="text-sm text-muted-foreground">
              Preços em BRL e parcelas usam <span className="code">.num</span> (tabular-nums);
              códigos técnicos usam <span className="code">.code</span> (JetBrains Mono).
            </p>
          </div>

          <Card>
            <CardContent className="space-y-5 pt-2">
              <div className="border-b border-border pb-4">
                <p className="text-xs font-medium text-muted-foreground">Display / Hero</p>
                <p className="mt-1 text-3xl font-semibold tracking-tight">
                  Hardware de precisão com entrega transparente
                </p>
              </div>
              <div className="border-b border-border pb-4">
                <p className="text-xs font-medium text-muted-foreground">
                  Preço à vista + Promoção + Parcelamento (.num)
                </p>
                <div className="mt-1 flex flex-wrap items-baseline gap-3">
                  <span className="num text-sm text-muted-foreground line-through">
                    <span className="sr-only">De </span>R$ 3.899,00
                  </span>
                  <span className="num text-3xl font-bold tracking-tight text-foreground">
                    R$ 3.499,00
                  </span>
                  <span className="num text-sm text-muted-foreground">
                    em até 12x de R$ 291,58 sem juros
                  </span>
                </div>
              </div>
              <div>
                <p className="text-xs font-medium text-muted-foreground">
                  Códigos técnicos (.code — Pedido, CEP, Código de Rastreio)
                </p>
                <div className="mt-2 flex flex-wrap gap-3">
                  <span className="code rounded-md bg-muted px-2.5 py-1 text-sm text-foreground">
                    PED-2026-00042
                  </span>
                  <span className="code rounded-md bg-muted px-2.5 py-1 text-sm text-foreground">
                    01310-100
                  </span>
                  <span className="code rounded-md bg-muted px-2.5 py-1 text-sm text-foreground">
                    BR123456789XX
                  </span>
                </div>
              </div>
            </CardContent>
          </Card>
        </section>

        {/* 3. Primitivos: Button */}
        <section aria-labelledby="titulo-botoes" className="space-y-4">
          <div>
            <h2 id="titulo-botoes" className="text-xl font-semibold tracking-tight">
              Button (<span className="code text-base">@base-ui/react/button</span>)
            </h2>
            <p className="text-sm text-muted-foreground">
              Todas as 6 variantes oficiais preservando API pública e alvo mínimo de toque de 48 ×
              48 px.
            </p>
          </div>

          <Card>
            <CardHeader>
              <CardTitle>Variantes e estados</CardTitle>
              <CardDescription>
                default, outline, secondary, ghost, destructive, link e estado desabilitado.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="flex flex-wrap items-center gap-2">
                <Button variant="default">Adicionar ao Carrinho</Button>
                <Button variant="outline">Calcular Frete</Button>
                <Button variant="secondary">Comparar Produto</Button>
                <Button variant="ghost">Ver Especificações</Button>
                <Button variant="destructive">Cancelar Pedido</Button>
                <Button variant="link">Consultar Prazo de Pagamento</Button>
              </div>
              <div className="flex flex-wrap items-center gap-2 border-t border-border pt-4">
                <Button size="sm" variant="outline">
                  Tamanho sm
                </Button>
                <Button size="default" variant="default">
                  Tamanho default
                </Button>
                <Button size="lg" variant="default">
                  Tamanho lg
                </Button>
                <Button size="icon" variant="outline" aria-label="Buscar no catálogo">
                  <Search aria-hidden="true" className="size-4" strokeWidth={1.75} />
                </Button>
                <Button variant="default" disabled>
                  Indisponível (desabilitado)
                </Button>
              </div>
            </CardContent>
          </Card>
        </section>

        {/* 4. Primitivos: Input */}
        <section aria-labelledby="titulo-inputs" className="space-y-4">
          <div>
            <h2 id="titulo-inputs" className="text-xl font-semibold tracking-tight">
              Input (<span className="code text-base">@base-ui/react/input</span>)
            </h2>
            <p className="text-sm text-muted-foreground">
              Campos com altura mínima de 48 px, fonte de 16 px (evita zoom no iOS) e contorno{' '}
              <span className="code">--input</span> sobre <span className="code">bg-card</span>.
            </p>
          </div>

          <Card>
            <CardContent className="grid gap-6 pt-2 md:grid-cols-3">
              <div className="space-y-2">
                <label htmlFor="ds-cep" className="block text-sm font-medium text-foreground">
                  CEP para cálculo de Frete
                </label>
                <Input
                  id="ds-cep"
                  name="cep"
                  inputMode="numeric"
                  placeholder="01310-100"
                  defaultValue="01310-100"
                />
                <p className="text-xs text-muted-foreground">
                  Informe 8 dígitos para consultar a Região de Frete.
                </p>
              </div>

              <div className="space-y-2">
                <label htmlFor="ds-cupom" className="block text-sm font-medium text-foreground">
                  Código do Cupom (estado inválido)
                </label>
                <Input
                  id="ds-cupom"
                  name="cupom"
                  aria-invalid="true"
                  aria-describedby="ds-cupom-erro"
                  defaultValue="CUPOM-EXPIRADO"
                />
                <p
                  id="ds-cupom-erro"
                  role="alert"
                  className="flex items-center gap-1.5 text-xs font-medium text-destructive"
                >
                  <AlertCircle aria-hidden="true" className="size-3.5 shrink-0" />
                  <span>Cupom vencido. Informe outro código válido.</span>
                </p>
              </div>

              <div className="space-y-2">
                <label
                  htmlFor="ds-desabilitado"
                  className="block text-sm font-medium text-foreground"
                >
                  Transportadora (somente leitura / desabilitado)
                </label>
                <Input
                  id="ds-desabilitado"
                  name="transportadora"
                  disabled
                  defaultValue="Correios — imutável após envio"
                />
                <p className="text-xs text-muted-foreground">
                  Após expedir o Pedido, a Transportadora não pode ser alterada.
                </p>
              </div>
            </CardContent>
          </Card>
        </section>

        {/* 5. Primitivos: Badge & Status do Pedido */}
        <section aria-labelledby="titulo-badges" className="space-y-4">
          <div>
            <h2 id="titulo-badges" className="text-xl font-semibold tracking-tight">
              Badge e mapa semântico de Status do Pedido
            </h2>
            <p className="text-sm text-muted-foreground">
              Regra CSS-12: cor nunca aparece isolada — todo selo combina fundo semântico, ícone e
              rótulo textual.
            </p>
          </div>

          <Card>
            <CardContent className="space-y-4 pt-2">
              <div className="flex flex-wrap items-center gap-2">
                <Badge variant="default">-15% Promoção</Badge>
                <Badge variant="secondary">Informática</Badge>
                <Badge variant="success">Em Estoque</Badge>
                <Badge variant="warning">Estoque Mínimo</Badge>
                <Badge variant="destructive">Indisponível</Badge>
                <Badge variant="outline">Garantia 12 meses</Badge>
              </div>

              <div className="border-t border-border pt-4">
                <p className="mb-2 text-xs font-medium text-muted-foreground">
                  6 Status do Pedido (RN-PED-08):
                </p>
                <div className="flex flex-wrap items-center gap-2">
                  {STATUS_PEDIDO_EXEMPLOS.map(({ rotulo, variante, Icone }) => (
                    <Badge key={rotulo} variant={variante}>
                      <Icone aria-hidden="true" className="size-3.5" strokeWidth={1.75} />
                      <span>{rotulo}</span>
                    </Badge>
                  ))}
                </div>
              </div>
            </CardContent>
          </Card>
        </section>

        {/* 6. Primitivo: Card */}
        <section aria-labelledby="titulo-cards" className="space-y-4">
          <div>
            <h2 id="titulo-cards" className="text-xl font-semibold tracking-tight">
              Card (Hairline Geist)
            </h2>
            <p className="text-sm text-muted-foreground">
              Superfície <span className="code">bg-card</span> separada do canvas por{' '}
              <span className="code">shadow-hairline</span> (borda 1 px no claro e inset hairline no
              escuro).
            </p>
          </div>

          <div className="grid gap-4 md:grid-cols-2">
            <Card>
              <CardHeader>
                <CardTitle>Notebook Ultra Slim 15&quot; 16GB</CardTitle>
                <CardDescription>VoltCore · Informática &gt; Notebooks</CardDescription>
                <CardAction>
                  <Badge variant="default">-10% Promoção</Badge>
                </CardAction>
              </CardHeader>
              <CardContent className="space-y-1">
                <p className="num text-xs text-muted-foreground line-through">
                  <span className="sr-only">De </span>R$ 3.899,00
                </p>
                <p className="num text-2xl font-bold tracking-tight text-foreground">R$ 3.499,00</p>
                <p className="num text-sm text-muted-foreground">
                  ou 12x de R$ 291,58 sem juros · Frete grátis
                </p>
              </CardContent>
              <CardFooter className="justify-between gap-2">
                <Badge variant="success">Em Estoque (8 un.)</Badge>
                <Button size="sm">Adicionar ao Carrinho</Button>
              </CardFooter>
            </Card>

            <Card size="sm">
              <CardHeader>
                <CardTitle>Resumo do Pedido #PED-2026-00042</CardTitle>
                <CardDescription>Exemplo de variante compacta (size=&quot;sm&quot;)</CardDescription>
                <CardAction>
                  <Badge variant="warning">
                    <Clock aria-hidden="true" className="size-3.5" />
                    <span>Aguardando Pagamento</span>
                  </Badge>
                </CardAction>
              </CardHeader>
              <CardContent className="space-y-2 text-sm">
                <div className="flex items-center justify-between">
                  <span className="text-muted-foreground">Prazo de Pagamento (PIX)</span>
                  <span className="num font-semibold text-foreground">29:45</span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-muted-foreground">Total do Pedido</span>
                  <span className="num font-semibold text-foreground">R$ 3.499,00</span>
                </div>
              </CardContent>
              <CardFooter className="justify-end gap-2">
                <Button size="sm" variant="outline">
                  Ver Histórico do Pedido
                </Button>
              </CardFooter>
            </Card>
          </div>
        </section>
      </main>
    </>
  );
}
