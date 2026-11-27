# DESIGN.md — Sistema de Design da Loja de Eletrônicos

Especificação normativa da identidade visual, dos tokens semânticos, dos primitivos `shadcn/ui` sobre `Base UI` e dos seis componentes de domínio para `apps/web` (Next.js 16 App Router + Tailwind CSS v4). Todo o vocabulário segue o [`GLOSSARY.md`](GLOSSARY.md).

- **Direção visual fechada:** **Hardware Lab Industrial + Laranja Engenharia AA**
- **Tema padrão:** Claro (`:root`), com alternância sem FOUC entre **Claro**, **Escuro** (`.dark`) e **Sistema** (`prefers-color-scheme`)
- **Fonte única de tokens nos protótipos:** [`docs/prototipos/assets/tokens.css`](docs/prototipos/assets/tokens.css) e [`docs/prototipos/assets/tema.js`](docs/prototipos/assets/tema.js)
- **Protótipos navegáveis:** [`docs/prototipos/index.html`](docs/prototipos/index.html) (validados em `360 px`, `375 px` e `1280 px` por [`docs/prototipos/validar_prototipos.py`](docs/prototipos/validar_prototipos.py))
- **Referências de arquitetura e pesquisa:** [`docs/pre-implementacao.md`](docs/pre-implementacao.md) (seção 2.1), [`docs/frontend.md`](docs/frontend.md), [`docs/decisoes.md`](docs/decisoes.md) (`D-01`–`D-71`), [`docs/regras-de-negocio.md`](docs/regras-de-negocio.md), [`docs/requisitos/nao-funcionais.md`](docs/requisitos/nao-funcionais.md) e [`research/notes/final_report_design-system-eletronicos-refs-004709.md`](research/notes/final_report_design-system-eletronicos-refs-004709.md).

---

## Sumário

1. [Princípios e Direção Visual](#1-princípios-e-direção-visual)
2. [Tokens de Cor Claro e Escuro (WCAG 2.2 AA)](#2-tokens-de-cor-claro-e-escuro-wcag-22-aa)
3. [Implementação Base: `apps/web/app/globals.css`, Fontes e Anti-FOUC](#3-implementação-base-appswebappglobalscss-fontes-e-anti-fouc)
4. [Tipografia, Espaçamento, Breakpoints, Raios, Elevação, Ícones e Movimento](#4-tipografia-espaçamento-breakpoints-raios-elevação-ícones-e-movimento)
5. [`shadcn/ui` sobre Base UI (`STACK-02`, `DEC-11`, `DEC-12`)](#5-shadcnui-sobre-base-ui-stack-02-dec-11-dec-12)
6. [Especificação dos 6 Componentes de Domínio](#6-especificação-dos-6-componentes-de-domínio)
7. [Padrões de Conteúdo, Formatação e Estados de Tela (`API-09`–`API-11`)](#7-padrões-de-conteúdo-formatação-e-estados-de-tela-api-09api-11)
8. [Checklist de Aceite do Design e Protótipos](#8-checklist-de-aceite-do-design-e-protótipos)

---

## 1. Princípios e Direção Visual

### 1.1 Conceito: Hardware Lab Industrial para eletrônicos no Brasil

A interface combina precisão técnica de laboratório de hardware com a transparência comercial exigida no varejo brasileiro de eletrônicos. Superfícies neutras em cinza técnico permitem que as fotografias de Produto, o preço à vista em BRL e as Especificações técnicas liderem a leitura, enquanto o **Laranja Engenharia AA** concentra atenção exclusivamente nas ações primárias e nos estados de foco.

A arquitetura visual organiza-se em três camadas acopladas ao Tailwind CSS v4:

```mermaid
flowchart LR
    T["Tokens OKLCH em :root e .dark"] --> M["Mapeamento @theme inline"]
    M --> UI["Primitivos shadcn/ui sobre Base UI"]
    UI --> DOM["6 Componentes de Dominio"]
    DOM --> TELAS["Vitrine, Checkout, Operacao e Painel"]
```

### 1.2 Inspirações de referência e limites de adoção

| Referência | O que adotamos | O que descartamos deliberadamente |
|---|---|---|
| **Vercel Geist** | Cinzas sólidos para superfícies, borda-sombra hairline de `1 px`, alternador nativo Claro/Escuro/Sistema e alturas consistentes de controles | Cinzas secundários abaixo de `4,5:1` (`#8f8f8f`) e estética excessivamente monocromática na vitrine |
| **IBM Carbon Gray 10** | Canvas `#f4f4f4` destacando cards `#ffffff`, disciplina matemática de contraste WCAG, foco obrigatório de `2 px` e ritmo produtivo de movimento | Aparência corporativa rígida na vitrine pública |
| **Keychron** | Tipografia **DM Sans** limpa, clareza de tokens semânticos para Estoque e leitura objetiva de catálogo de hardware | Texto branco sem proteção sobre foto clara |
| **Teenage Engineering** | Paleta industrial funcional (laranja, verde técnico `#006837`, vermelho erro `#b81d13`) e piso ergonômico de `48 px` em controles interativos | Pesos tipográficos ultrafinos (`100`) e ausência de preço/busca na vitrine |
| **Linear** (tema escuro e motion) | Camadas escuras progressivas (`#08090a` → `#121316` → `#181a1f`) com `inset hairline 1 px` sem drop-shadow pesado e curva snappy `cubic-bezier(0.25, 0.46, 0.45, 0.94)` | Cinza terciário de baixo contraste (`#62666d`) em texto corrido |

### 1.3 Regras inegociáveis do sistema

1. **Acessibilidade WCAG 2.2 nível AA (`D-35`, `RNF-INT-01`):** contraste mínimo `4,5:1` para texto normal, `3:1` para texto grande (`≥ 24 px` regular ou `≥ 18,66 px` negrito) e componentes não textuais/foco (`SC 1.4.3`, `SC 1.4.11`, `SC 2.4.13`), sem arredondamento permissivo.
2. **Alvos de toque generosos (`RNF-INT-03`):** todo botão, link de ação, controle de quantidade, checkbox, radio, estrela de Avaliação e trigger interativo mede no mínimo **`48 × 48 px`** com separação mínima de **`8 px`** entre alvos vizinhos (única exceção: links inline dentro de parágrafos, WCAG 2.5.8).
3. **Sem padrões enganosos e transparência comercial (`D-07`, `D-13`, `RN-LEG-02`, `RN-PAG-10`, `RNF-INT-15`):** preço à vista em BRL sempre em destaque; preço original riscado apenas quando há Promoção vigente; parcelamento até `12x` sem juros com parcela mínima de `R$ 50,00` (desconto no PIX está fora do MVP por `D-07`); cálculo de Frete por CEP visível na PDP e no Carrinho antes do login (`RNF-INT-09`); zero caixas pré-marcadas (inclusive marketing, `RN-LEG-06`); cancelamento permitido em no máximo 2 cliques (`RNF-INT-15`).
4. **PDP sem abas horizontais:** no desktop, Descrição, Especificações, Garantia e Avaliações ficam em seções expandidas verticalmente (com índice de âncoras opcional); no mobile, em acordeões verticais colapsáveis. Abas horizontais (`Tabs`) são proibidas na PDP e restritas a áreas de conta/gestão.
5. **Cor nunca isolada (`CSS-12`) e foco sempre visível (`CSS-14`):** todo Status do Pedido, Estoque, aviso ou erro combina cor semântica com rótulo textual (e ícone quando pertinente). O anel de foco bicolor de `2 px` nunca é removido sem substituto equivalente.
6. **Mesmo sistema na loja e na operação:** a vitrine (`(loja)`, `(cliente)`), a fila do Operador Logístico (`(logistica)`) e o Painel do Administrador (`(admin)`) compartilham 100% dos mesmos tokens semânticos; a diferença está na densidade informacional e na hierarquia de ações.

---

## 2. Tokens de Cor Claro e Escuro (WCAG 2.2 AA)

Todos os valores abaixo correspondem **1:1** a [`docs/prototipos/assets/tokens.css`](docs/prototipos/assets/tokens.css) e foram auditados pela fórmula oficial de luminância relativa da WCAG 2.2.

### 2.1 Tema Claro (`:root` — padrão)

| Token CSS | Classe Tailwind v4 | Hex | OKLCH (`tokens.css`) | Contraste medido (WCAG 2.2) | Uso normativo |
|---|---|---|---|---|---|
| `--background` | `bg-background` | `#f4f4f4` | `oklch(0.967 0 0)` | Base canvas | Fundo principal da aplicação (Cinza Técnico) |
| `--foreground` | `text-foreground` | `#171717` | `oklch(0.205 0 0)` | `17,93:1` card · `16,30:1` canvas · `15,04:1` sutil | Texto principal, títulos e preços à vista |
| `--card` | `bg-card` | `#ffffff` | `oklch(1 0 0)` | `1,10:1` vs canvas (separado por `shadow-hairline`) | Cards de Produto, painéis, formulários e tabelas |
| `--card-foreground` | `text-card-foreground` | `#171717` | `oklch(0.205 0 0)` | `17,93:1` sobre `--card` | Texto dentro de cards |
| `--popover` | `bg-popover` | `#ffffff` | `oklch(1 0 0)` | Superfície elevada (`shadow-popover`) | Menus, dropdowns, popovers, diálogos |
| `--popover-foreground` | `text-popover-foreground` | `#171717` | `oklch(0.205 0 0)` | `17,93:1` sobre `--popover` | Texto dentro de overlays |
| `--muted` | `bg-muted` | `#ebebeb` | `oklch(0.94 0 0)` | Superfície sutil | Faixas secundárias, cabeçalhos de tabela, skeletons, hover leve |
| `--muted-foreground` | `text-muted-foreground` | `#525252` | `oklch(0.439 0 0)` | `7,81:1` card · `7,10:1` canvas · `6,55:1` sutil | Metadados, marca, parcelamento, legendas e timestamps |
| `--secondary` | `bg-secondary` | `#ebebeb` | `oklch(0.94 0 0)` | Superfície de ação secundária | Botões `variant="secondary"` e chips neutros |
| `--secondary-foreground` | `text-secondary-foreground` | `#171717` | `oklch(0.205 0 0)` | `15,04:1` sobre `--secondary` | Texto em superfícies secundárias |
| `--accent` | `bg-accent` | `#ebebeb` | `oklch(0.94 0 0)` | Superfície de realce neutro | Item destacado em menus/listas (`data-highlighted`) |
| `--accent-foreground` | `text-accent-foreground` | `#171717` | `oklch(0.205 0 0)` | `15,04:1` sobre `--accent` | Texto sobre `--accent` |
| `--primary` | `bg-primary` | `#c2410c` | `oklch(0.553 0.174 38.4)` | `5,18:1` c/ `#ffffff` · `4,71:1` canvas · **`4,34:1` sutil** | Fundo de CTA primário (Laranja Engenharia AA), contador ativo |
| `--primary-hover` | `hover:bg-primary-hover` | `#9a3412` | `oklch(0.47 0.143 37.3)` | `7,31:1` c/ `#ffffff` | Estado hover/ativo de CTA primário |
| `--primary-foreground` | `text-primary-foreground` | `#ffffff` | `oklch(1 0 0)` | `5,18:1` sobre `--primary` · `7,31:1` no hover | Texto e ícone dentro de CTA primário |
| `--primary-text` | `text-primary-text` | `#9a3412` | `oklch(0.47 0.143 37.3)` | `7,31:1` card · `6,64:1` canvas · `6,61:1` soft · `6,13:1` sutil | **Obrigatório** para laranja como TEXTO em links e selos |
| `--primary-soft` | `bg-primary-soft` | `#fff1e8` | `oklch(0.967 0.019 55.2)` | `6,61:1` c/ `--primary-text` | Fundo de selo de Promoção e destaque de marca |
| `--success` | `text-success` | `#006837` | `oklch(0.454 0.115 153.9)` | `6,92:1` card · `6,29:1` canvas · `6,15:1` soft · `5,80:1` sutil | PIX aprovado, Em Estoque, Frete grátis, Entregue |
| `--success-soft` | `bg-success-soft` | `#e7f5ed` | `oklch(0.958 0.018 161.1)` | `6,15:1` c/ `--success` | Fundo de badges e banners de sucesso |
| `--warning` | `text-warning` | `#92400e` | `oklch(0.473 0.125 46.2)` | `7,09:1` card · `6,45:1` canvas/soft · `5,95:1` sutil | **Texto** de aviso: Estoque Mínimo, prazo curto, atraso `> 2 dias úteis` |
| `--warning-strong` | `border-warning-strong` | `#b45309` | `oklch(0.555 0.146 49)` | `5,02:1` card · `4,57:1` canvas/soft · `4,21:1` sutil | **Ícones e bordas** de aviso (`SC 1.4.11 ≥ 3:1`) |
| `--warning-soft` | `bg-warning-soft` | `#fdf3e3` | `oklch(0.968 0.024 79.7)` | `6,45:1` c/ `--warning` | Fundo de banners e selos de aviso |
| `--destructive` | `text-destructive` / `bg-destructive` | `#b81d13` | `oklch(0.503 0.19 29.4)` | `6,52:1` card e c/ `#ffffff` · `5,92:1` canvas · `5,70:1` soft · `5,47:1` sutil | Erro de validação, Indisponível, Cancelado, Ocorrência, Estorno com falha |
| `--destructive-foreground` | `text-destructive-foreground` | `#ffffff` | `oklch(1 0 0)` | `6,52:1` sobre `--destructive` | Texto em botões `variant="destructive"` |
| `--destructive-soft` | `bg-destructive-soft` | `#fdecea` | `oklch(0.956 0.019 25.6)` | `5,70:1` c/ `--destructive` | Fundo de alertas de erro e badges críticos |
| `--border` | `border-border` | `#00000014` | `oklch(0 0 0 / 0.08)` | Decorativa (hairline 1 px) | Divisórias internas, separadores de tabela e cards |
| `--border-strong` | `border-border-strong` | `#00000024` | `oklch(0 0 0 / 0.14)` | Separador reforçado | Botões `outline` e contornos secundários |
| `--input` | `border-input` | `#8a8a8a` | `oklch(0.633 0 0)` | `3,45:1` card · `3,14:1` canvas · **`2,90:1` sutil** | Contorno de inputs, selects e textareas (`SC 1.4.11`) |
| `--ring` | `ring-ring` | `#c2410c` | `oklch(0.553 0.174 38.4)` | `5,18:1` card · `4,71:1` canvas · `4,34:1` sutil | Anel externo de foco de teclado (`2 px`, `SC 2.4.13`) |
| `--ring-offset` | `var(--ring-offset)` | `#ffffff` | `oklch(1 0 0)` | Halo interno bicolor | Separação interna do anel bicolor em `:focus-visible` |

### 2.2 Tema Escuro (`.dark` — alternador)

| Token CSS | Classe Tailwind v4 | Hex | OKLCH (`tokens.css`) | Contraste medido (WCAG 2.2) | Uso normativo |
|---|---|---|---|---|---|
| `--background` | `bg-background` | `#08090a` | `oklch(0.139 0.003 246.3)` | Base canvas escuro | Fundo principal (grafite profundo, evita preto puro `#000`) |
| `--foreground` | `text-foreground` | `#f7f8f8` | `oklch(0.978 0.001 0)` | `18,73:1` canvas · `17,46:1` card · `16,36:1` elevada | Texto principal off-white (previne *halation*) |
| `--card` | `bg-card` | `#121316` | `oklch(0.187 0.006 271.1)` | Camada 1 + `inset hairline` | Cards, painéis e formulários |
| `--card-foreground` | `text-card-foreground` | `#f7f8f8` | `oklch(0.978 0.001 0)` | `17,46:1` sobre `--card` | Texto dentro de cards |
| `--popover` | `bg-popover` | `#181a1f` | `oklch(0.218 0.01 268.2)` | Camada 2 (elevada) + `inset hairline` | Popovers, menus, modais e drawers |
| `--popover-foreground` | `text-popover-foreground` | `#f7f8f8` | `oklch(0.978 0.001 0)` | `16,36:1` sobre `--popover` | Texto em overlays |
| `--muted` | `bg-muted` | `#181a1f` | `oklch(0.218 0.01 268.2)` | Superfície elevada/sutil | Cabeçalhos de tabela, skeletons, hover neutro |
| `--muted-foreground` | `text-muted-foreground` | `#a1a1aa` | `oklch(0.712 0.013 286.1)` | `7,78:1` canvas · `7,25:1` card · `6,79:1` elevada | Metadados, marca, parcelamento, timestamps |
| `--secondary` | `bg-secondary` | `#181a1f` | `oklch(0.218 0.01 268.2)` | Superfície secundária | Botões `variant="secondary"` |
| `--secondary-foreground` | `text-secondary-foreground` | `#f7f8f8` | `oklch(0.978 0.001 0)` | `16,36:1` sobre `--secondary` | Texto secundário em botões |
| `--accent` | `bg-accent` | `#181a1f` | `oklch(0.218 0.01 268.2)` | Superfície de realce neutro | Item destacado em menus/listas |
| `--accent-foreground` | `text-accent-foreground` | `#f7f8f8` | `oklch(0.978 0.001 0)` | `16,36:1` sobre `--accent` | Texto sobre `--accent` |
| `--primary` | `bg-primary` | `#fb923c` | `oklch(0.758 0.159 55.9)` | `8,79:1` c/ `#09090b` · `8,81:1` canvas · `8,21:1` card | Fundo de CTA primário no tema escuro |
| `--primary-hover` | `hover:bg-primary-hover` | `#fdba74` | `oklch(0.837 0.117 66.3)` | `11,80:1` c/ `#09090b` | Estado hover/ativo de CTA primário |
| `--primary-foreground` | `text-primary-foreground` | `#09090b` | `oklch(0.141 0.004 285.8)` | `8,79:1` sobre `--primary` · `11,80:1` no hover | **Obrigatório** sobre `--primary` no escuro (nunca branco) |
| `--primary-text` | `text-primary-text` | `#fb923c` | `oklch(0.758 0.159 55.9)` | `8,81:1` canvas · `8,21:1` card · `7,69:1` elevada · `7,57:1` soft | Laranja como TEXTO em links e selos no escuro |
| `--primary-soft` | `bg-primary-soft` | `#2a1709` | `oklch(0.227 0.039 55.7)` | `7,57:1` c/ `--primary-text` | Fundo de selo de Promoção |
| `--success` | `text-success` | `#34d399` | `oklch(0.773 0.153 163.2)` | `10,37:1` canvas · `9,66:1` card · `9,05:1` elevada · `8,69:1` soft | PIX aprovado, Em Estoque, Frete grátis, Entregue |
| `--success-soft` | `bg-success-soft` | `#0b2219` | `oklch(0.23 0.034 165.5)` | `8,69:1` c/ `--success` | Fundo de badges e banners de sucesso |
| `--warning` | `text-warning` | `#fbbf24` | `oklch(0.837 0.164 84.4)` | `11,94:1` canvas · `11,13:1` card · `10,43:1` elevada · `9,70:1` soft | Texto, ícones e bordas de aviso |
| `--warning-strong` | `border-warning-strong` | `#fbbf24` | `oklch(0.837 0.164 84.4)` | `11,13:1` card | Borda e ícone de aviso no escuro |
| `--warning-soft` | `bg-warning-soft` | `#2a1f06` | `oklch(0.247 0.042 85.1)` | `9,70:1` c/ `--warning` | Fundo de banners e selos de aviso |
| `--destructive` | `text-destructive` / `bg-destructive` | `#f87171` | `oklch(0.711 0.166 22.2)` | `7,19:1` c/ `#09090b` · `7,20:1` canvas · `6,72:1` card · `6,37:1` soft | Erro, Indisponível, Cancelado, Ocorrência, Estorno com falha |
| `--destructive-foreground` | `text-destructive-foreground` | `#09090b` | `oklch(0.141 0.004 285.8)` | `7,19:1` sobre `--destructive` | Texto em botões `variant="destructive"` no escuro |
| `--destructive-soft` | `bg-destructive-soft` | `#2b1111` | `oklch(0.217 0.043 21.3)` | `6,37:1` c/ `--destructive` | Fundo de alertas de erro e badges críticos |
| `--border` | `border-border` | `#ffffff14` | `oklch(1 0 0 / 0.08)` | Inset hairline 1 px | Divisórias internas e bordas de card |
| `--border-strong` | `border-border-strong` | `#ffffff24` | `oklch(1 0 0 / 0.14)` | Separador reforçado | Botões `outline` e contornos secundários |
| `--input` | `border-input` | `#71717a` | `oklch(0.552 0.014 285.9)` | `4,12:1` canvas · `3,84:1` card · `3,60:1` elevada | Contorno de campos de formulário (`SC 1.4.11`) |
| `--ring` | `ring-ring` | `#fb923c` | `oklch(0.758 0.159 55.9)` | `8,81:1` canvas · `8,21:1` card · `7,69:1` elevada | Anel externo de foco de teclado (`2 px`) |
| `--ring-offset` | `var(--ring-offset)` | `#08090a` | `oklch(0.139 0.003 246.3)` | Halo interno bicolor | Separação interna do anel bicolor em `:focus-visible` |

### 2.3 Tokens de Gráficos do Painel do Administrador (`--chart-1..5`)

| Token | Classe Tailwind v4 | Tema Claro | Tema Escuro | Série recomendada no Painel (`D-28`) |
|---|---|---|---|---|
| `--chart-1` | `bg-chart-1` / `text-chart-1` | `oklch(0.553 0.174 38.4)` (`#c2410c`) | `oklch(0.758 0.159 55.9)` (`#fb923c`) | Receita / série principal |
| `--chart-2` | `bg-chart-2` / `text-chart-2` | `oklch(0.205 0 0)` (`#171717`) | `oklch(0.978 0.001 0)` (`#f7f8f8`) | Volume total de Pedidos |
| `--chart-3` | `bg-chart-3` / `text-chart-3` | `oklch(0.454 0.115 153.9)` (`#006837`) | `oklch(0.773 0.153 163.2)` (`#34d399`) | Pedidos Pagos / Entregues |
| `--chart-4` | `bg-chart-4` / `text-chart-4` | `oklch(0.555 0.146 49)` (`#b45309`) | `oklch(0.837 0.164 84.4)` (`#fbbf24`) | Aguardando Pagamento / Em Separação |
| `--chart-5` | `bg-chart-5` / `text-chart-5` | `oklch(0.439 0 0)` (`#525252`) | `oklch(0.712 0.013 286.1)` (`#a1a1aa`) | Referência secundária / período anterior |

### 2.4 Regras obrigatórias de uso de cor

1. **Proibido `--primary` (`#c2410c`) como texto em superfície sutil ou de selo no tema claro:** sobre `--muted` (`#ebebeb`), `#c2410c` atinge apenas `4,34:1` (reprova SC 1.4.3). Sempre que laranja for **cor de texto** (links, breadcrumbs ativos, badge de Promoção, abas ativas), usar **`text-primary-text`** (`#9a3412` no claro → `≥ 6,13:1` em todas as superfícies; `#fb923c` no escuro → `≥ 7,57:1`).
2. **Separação `--warning` vs `--warning-strong` no tema claro:** usar `text-warning` (`#92400e`, `≥ 5,95:1`) para todo texto de aviso; reservar `border-warning-strong` / `text-warning-strong` (`#b45309`) exclusivamente para bordas e ícones não textuais (`SC 1.4.11 ≥ 3:1`), nunca como texto pequeno sobre `--muted` (`4,21:1`).
3. **Contorno `--input` (`#8a8a8a`) no tema claro:** atinge `3,45:1` sobre `--card` (`#ffffff`) e `3,14:1` sobre `--background` (`#f4f4f4`), mas `2,90:1` sobre `--muted` (`#ebebeb`). Todo campo de formulário no tema claro usa `bg-card` e fica inserido sobre `bg-card` ou `bg-background`.
4. **Botões coloridos no tema escuro:** `bg-primary` e `bg-destructive` usam sempre texto escuro (`text-primary-foreground` / `text-destructive-foreground`, `#09090b`), jamais branco puro.
5. **Fotografias de Produto no tema escuro:** nunca aplicar `filter: invert(...)`. Imagens de Produto renderizam dentro de contêiner de proporção fixa com fundo estável (`bg-card` ou moldura clara controlada quando a fotografia exigir recorte branco) preservando a fidelidade cromática do hardware.
6. **Mapa semântico dos 6 Status do Pedido (`RN-PED-08`, `CSS-12`):** cada Status do Pedido usa objeto `as const` com classes Tailwind completas (nunca interpoladas dinamicamente) e sempre exibe ícone + rótulo textual:

| Status do Pedido | Fundo + Texto (badge) | Borda / Indicador | Rótulo exibido |
|---|---|---|---|
| `AGUARDANDO_PAGAMENTO` | `bg-warning-soft text-warning` | `border-warning-strong` | Aguardando Pagamento |
| `PAGO` | `bg-success-soft text-success` | `border-success` | Pago |
| `EM_SEPARACAO` | `bg-primary-soft text-primary-text` | `border-primary` | Em Separação |
| `ENVIADO` | `bg-muted text-foreground` | `border-border-strong` | Enviado |
| `ENTREGUE` | `bg-success-soft text-success` | `border-success` | Entregue |
| `CANCELADO` | `bg-destructive-soft text-destructive` | `border-destructive` | Cancelado |

> **Notas de auditoria sobre `tokens.css` e `tema.js` (referência para o Marco 0):**
> - No tema escuro de `tokens.css`, `--foreground` (`#f7f8f8`) declara `oklch(0.978 0.001 0)`; a conversão matemática exata de `#f7f8f8` é `oklch(0.978 0.001 197.1)`, diferença imperceptível (`C = 0.001`, mesmo contraste `18,73:1`). Mantemos `oklch(0.978 0.001 0)` verbatim para paridade 1:1.
> - Em `tokens.css`, `--ring-offset`, `--duration-micro`, `--duration-fast` e `--duration-overlay` existem em `:root`/`.dark`, mas não estão expostos no `@theme inline` de `tema.js` (onde `tema.js` usa `duration-[120ms]` nos protótipos). O bloco `globals.css` abaixo preserva todos os valores de `tokens.css` e expõe `--color-ring-offset` no `@theme inline`.

---

## 3. Implementação Base: `apps/web/app/globals.css`, Fontes e Anti-FOUC

### 3.1 Bloco pronto de `apps/web/app/globals.css` (Tailwind CSS v4)

Este é o único arquivo `.css` da aplicação `apps/web` (`CSS-01`, `CSS-09`). O uso de `@theme inline` é obrigatório no Tailwind v4 para que os utilitários referenciem dinamicamente as variáveis de `:root` e `.dark` sem resolução prematura em tempo de compilação e sem criar ciclos de custom property em `--shadow-*` ou `--ease-snappy`.

```css
@import "tailwindcss";
@import "shadcn/tailwind.css";

@custom-variant dark (&:where(.dark, .dark *));

:root {
  color-scheme: light;

  /* Superfícies (claro padrão) */
  --background: oklch(0.967 0 0);          /* #f4f4f4 canvas Cinza Técnico */
  --foreground: oklch(0.205 0 0);          /* #171717 — 16,30:1 no canvas */
  --card: oklch(1 0 0);                    /* #ffffff */
  --card-foreground: oklch(0.205 0 0);
  --popover: oklch(1 0 0);
  --popover-foreground: oklch(0.205 0 0);
  --muted: oklch(0.94 0 0);                /* #ebebeb superfície sutil */
  --muted-foreground: oklch(0.439 0 0);    /* #525252 — 7,10:1 canvas / 6,55:1 sutil */
  --secondary: oklch(0.94 0 0);
  --secondary-foreground: oklch(0.205 0 0);
  --accent: oklch(0.94 0 0);
  --accent-foreground: oklch(0.205 0 0);

  /* Ação primária — Laranja Engenharia AA */
  --primary: oklch(0.553 0.174 38.4);      /* #c2410c — 5,18:1 com texto branco */
  --primary-hover: oklch(0.47 0.143 37.3); /* #9a3412 — 7,31:1 com texto branco */
  --primary-foreground: oklch(1 0 0);
  --primary-text: oklch(0.47 0.143 37.3);  /* laranja como TEXTO: #9a3412 (≥ 6,13:1) */
  --primary-soft: oklch(0.967 0.019 55.2); /* #fff1e8 fundo de selo/destaque */

  /* Semântica (sempre acompanhada de rótulo textual — CSS-12) */
  --success: oklch(0.454 0.115 153.9);     /* #006837 PIX / Sucesso — 6,92:1 */
  --success-soft: oklch(0.958 0.018 161.1);/* #e7f5ed */
  --warning: oklch(0.473 0.125 46.2);      /* #92400e texto de aviso — 6,45:1 no soft */
  --warning-strong: oklch(0.555 0.146 49); /* #b45309 ícones/bordas de aviso (≥ 3:1) */
  --warning-soft: oklch(0.968 0.024 79.7); /* #fdf3e3 */
  --destructive: oklch(0.503 0.19 29.4);   /* #b81d13 Erro / Indisponível — 6,52:1 */
  --destructive-foreground: oklch(1 0 0);
  --destructive-soft: oklch(0.956 0.019 25.6); /* #fdecea */

  /* Bordas e foco */
  --border: oklch(0 0 0 / 0.08);           /* hairline 1px #00000014 — decorativa */
  --border-strong: oklch(0 0 0 / 0.14);
  --input: oklch(0.633 0 0);               /* #8a8a8a — 3,45:1 no card (SC 1.4.11) */
  --ring: oklch(0.553 0.174 38.4);         /* anel de foco 2px — 4,71:1 no canvas */
  --ring-offset: oklch(1 0 0);

  /* Gráficos do Painel do Administrador */
  --chart-1: oklch(0.553 0.174 38.4);
  --chart-2: oklch(0.205 0 0);
  --chart-3: oklch(0.454 0.115 153.9);
  --chart-4: oklch(0.555 0.146 49);
  --chart-5: oklch(0.439 0 0);

  /* Geometria — Hairline Geist */
  --radius: 0.5rem;                        /* 8px controles/botões/inputs */
  --radius-card: 0.75rem;                  /* 12px cards */
  --shadow-hairline: 0 0 0 1px oklch(0 0 0 / 0.08), 0 1px 2px oklch(0 0 0 / 0.04);
  --shadow-popover: 0 0 0 1px oklch(0 0 0 / 0.08), 0 4px 12px oklch(0 0 0 / 0.08);

  /* Movimento — Snappy Linear */
  --ease-snappy: cubic-bezier(0.25, 0.46, 0.45, 0.94);
  --duration-micro: 120ms;                 /* faixa 110–160ms */
  --duration-fast: 160ms;
  --duration-overlay: 200ms;               /* faixa 180–220ms drawers/modais */
}

.dark {
  color-scheme: dark;

  --background: oklch(0.139 0.003 246.3);  /* #08090a */
  --foreground: oklch(0.978 0.001 0);      /* #f7f8f8 — 18,73:1 */
  --card: oklch(0.187 0.006 271.1);        /* #121316 */
  --card-foreground: oklch(0.978 0.001 0);
  --popover: oklch(0.218 0.01 268.2);      /* #181a1f elevada */
  --popover-foreground: oklch(0.978 0.001 0);
  --muted: oklch(0.218 0.01 268.2);        /* #181a1f */
  --muted-foreground: oklch(0.712 0.013 286.1); /* #a1a1aa — 7,78:1 / 6,79:1 elevada */
  --secondary: oklch(0.218 0.01 268.2);
  --secondary-foreground: oklch(0.978 0.001 0);
  --accent: oklch(0.218 0.01 268.2);
  --accent-foreground: oklch(0.978 0.001 0);

  --primary: oklch(0.758 0.159 55.9);      /* #fb923c — 8,79:1 com #09090b */
  --primary-hover: oklch(0.837 0.117 66.3);/* #fdba74 */
  --primary-foreground: oklch(0.141 0.004 285.8); /* #09090b */
  --primary-text: oklch(0.758 0.159 55.9);
  --primary-soft: oklch(0.227 0.039 55.7); /* #2a1709 */

  --success: oklch(0.773 0.153 163.2);     /* #34d399 */
  --success-soft: oklch(0.23 0.034 165.5); /* #0b2219 */
  --warning: oklch(0.837 0.164 84.4);      /* #fbbf24 */
  --warning-strong: oklch(0.837 0.164 84.4);
  --warning-soft: oklch(0.247 0.042 85.1); /* #2a1f06 */
  --destructive: oklch(0.711 0.166 22.2);  /* #f87171 */
  --destructive-foreground: oklch(0.141 0.004 285.8);
  --destructive-soft: oklch(0.217 0.043 21.3); /* #2b1111 */

  --border: oklch(1 0 0 / 0.08);
  --border-strong: oklch(1 0 0 / 0.14);
  --input: oklch(0.552 0.014 285.9);       /* #71717a — 3,84:1 no card */
  --ring: oklch(0.758 0.159 55.9);
  --ring-offset: oklch(0.139 0.003 246.3);

  --chart-1: oklch(0.758 0.159 55.9);
  --chart-2: oklch(0.978 0.001 0);
  --chart-3: oklch(0.773 0.153 163.2);
  --chart-4: oklch(0.837 0.164 84.4);
  --chart-5: oklch(0.712 0.013 286.1);

  /* Escuro: sem drop-shadow pesado — apenas camadas + inset hairline */
  --shadow-hairline: inset 0 0 0 1px oklch(1 0 0 / 0.08);
  --shadow-popover: inset 0 0 0 1px oklch(1 0 0 / 0.1);
}

@theme inline {
  --color-background: var(--background);
  --color-foreground: var(--foreground);
  --color-card: var(--card);
  --color-card-foreground: var(--card-foreground);
  --color-popover: var(--popover);
  --color-popover-foreground: var(--popover-foreground);
  --color-muted: var(--muted);
  --color-muted-foreground: var(--muted-foreground);
  --color-secondary: var(--secondary);
  --color-secondary-foreground: var(--secondary-foreground);
  --color-accent: var(--accent);
  --color-accent-foreground: var(--accent-foreground);
  --color-primary: var(--primary);
  --color-primary-hover: var(--primary-hover);
  --color-primary-foreground: var(--primary-foreground);
  --color-primary-text: var(--primary-text);
  --color-primary-soft: var(--primary-soft);
  --color-success: var(--success);
  --color-success-soft: var(--success-soft);
  --color-warning: var(--warning);
  --color-warning-strong: var(--warning-strong);
  --color-warning-soft: var(--warning-soft);
  --color-destructive: var(--destructive);
  --color-destructive-foreground: var(--destructive-foreground);
  --color-destructive-soft: var(--destructive-soft);
  --color-border: var(--border);
  --color-border-strong: var(--border-strong);
  --color-input: var(--input);
  --color-ring: var(--ring);
  --color-ring-offset: var(--ring-offset);
  --color-chart-1: var(--chart-1);
  --color-chart-2: var(--chart-2);
  --color-chart-3: var(--chart-3);
  --color-chart-4: var(--chart-4);
  --color-chart-5: var(--chart-5);
  --font-sans: var(--font-dm-sans), "DM Sans", ui-sans-serif, system-ui, sans-serif;
  --font-mono: var(--font-jetbrains-mono), "JetBrains Mono", ui-monospace, monospace;
  --radius-sm: calc(var(--radius) - 4px);
  --radius-md: calc(var(--radius) - 2px);
  --radius-lg: var(--radius);
  --radius-xl: var(--radius-card);
  --shadow-hairline: var(--shadow-hairline);
  --shadow-popover: var(--shadow-popover);
  --ease-snappy: var(--ease-snappy);
}

@utility tap {
  min-height: 48px;
  min-width: 48px;
}

@layer base {
  html {
    -webkit-text-size-adjust: 100%;
  }

  body {
    position: relative; /* Base UI: backdrops no Safari iOS 26+ */
    margin: 0;
    background-color: var(--background);
    color: var(--foreground);
    font-family: var(--font-sans);
    font-optical-sizing: auto;
    line-height: 1.5;
    -webkit-font-smoothing: antialiased;
  }

  .root {
    isolation: isolate; /* Base UI: isola empilhamento abaixo dos portais */
  }

  /* Números: preços BRL, parcelas, Frete, Estoque, contador PIX */
  .num {
    font-variant-numeric: tabular-nums lining-nums;
  }

  /* Códigos: Pedido, CEP, Código de Rastreio, código de Produto, linha digitável */
  .code {
    font-family: var(--font-mono);
    font-variant-numeric: tabular-nums;
    letter-spacing: 0;
  }

  /* Foco visível bicolor (CSS-14, WCAG 2.2 SC 2.4.13 / Técnica C40) */
  :focus-visible {
    outline: 2px solid var(--ring);
    outline-offset: 2px;
    box-shadow: 0 0 0 2px var(--ring-offset);
    border-radius: var(--radius);
  }

  .skip-link {
    position: absolute;
    left: 1rem;
    top: -4rem;
    z-index: 100;
    padding: 0.75rem 1rem;
    background: var(--primary);
    color: var(--primary-foreground);
    border-radius: var(--radius);
    font-weight: 600;
  }

  .skip-link:focus {
    top: 1rem;
  }

  /* Movimento reduzido: slides/scales viram cross-fade sem deslocamento (CSS-15, SC 2.3.3) */
  @media (prefers-reduced-motion: reduce) {
    *, *::before, *::after {
      animation-duration: 1ms !important;
      animation-iteration-count: 1 !important;
      scroll-behavior: auto !important;
      transition-property: opacity, color, background-color, border-color !important;
      transition-duration: 1ms !important;
    }

    [data-motion="slide"],
    [data-motion="scale"] {
      transform: none !important;
    }
  }
}
```

### 3.2 Carregamento de fontes (`next/font`, `CSS-13`) e wrapper `.root` em `app/layout.tsx`

Em `apps/web/app/layout.tsx`, carregue as duas famílias via `next/font/google` (proibido `<link href="https://fonts.googleapis.com/...">` em produção) e envolva `{children}` em `<div className="root">` dentro de `<body>` — assim, os portais do `@base-ui/react` montados no `<body>` ficam sempre acima do contexto de empilhamento da página (nos protótipos estáticos sem portais dinâmicos, `_base.html` aplica `.root` diretamente no `<body>`).

```tsx
import { DM_Sans, JetBrains_Mono } from 'next/font/google';
import { headers } from 'next/headers';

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

const SCRIPT_TEMA_ANTI_FOUC = `(function(){try{var k="tema-loja";var m=localStorage.getItem(k)||"light";var e=m==="dark"||(m==="system"&&window.matchMedia("(prefers-color-scheme: dark)").matches);var r=document.documentElement;r.classList.toggle("dark",e);r.dataset.tema=m;}catch(_){}})();`;

export default async function RootLayout({ children }: { children: React.ReactNode }) {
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
```

### 3.3 Script Anti-FOUC e alternador Claro / Escuro / Sistema

- **Execução síncrona antes da primeira pintura:** o `<script nonce={nonce}>` no `<head>` aplica `.dark` e `data-tema="light|dark|system"` antes de o navegador pintar qualquer pixel, respeitando o `nonce` da CSP gerada por `proxy.ts` (`PROD-03`, `RNF-SEG-19`). Esta é a única exceção controlada de script inline da aplicação (conteúdo constante em código, zero entrada externa).
- **Persistência:** `localStorage` com chave `tema-loja` em `apps/web` (e `tema-prototipo` nos protótipos em `docs/prototipos/assets/tema.js`), sempre com `try/catch` para navegar sem erro em modo privado restrito. O padrão inicial sem preferência salva é sempre **`light`**.
- **Controles padronizados:**
  - **Desktop (`md:flex`):** grupo segmentado `role="group" aria-label="Tema"` com 3 botões (`Claro`, `Escuro`, `Sistema`) usando `aria-pressed="true|false"` e alvo mínimo `tap`.
  - **Mobile (`md:hidden`):** botão único de ciclo (`Claro → Escuro → Sistema`) com `tap`, ícone `aria-hidden="true"`, texto curto visível e `aria-label="Tema: Claro. Alternar tema"`.
- **Sincronização com o SO:** quando `tema === "system"`, um `MediaQueryList` ouvindo `(prefers-color-scheme: dark)` atualiza `.dark` em tempo real sem recarregar a página.

---

## 4. Tipografia, Espaçamento, Breakpoints, Raios, Elevação, Ícones e Movimento

### 4.1 Tipografia (`CSS-13`)

| Papel tipográfico | Família | Classe Tailwind | Tamanho | Peso | Line-height | Tracking | Numéricos / Observação |
|---|---|---|---|---|---|---|---|
| **Display (Hero)** | DM Sans | `text-3xl md:text-4xl font-semibold tracking-tight` | `30 px` / `36 px` | `600` | `1.15` (`leading-tight`) | `-0.025em` | Uso pontual no destaque da Home |
| **H1 (Título de página)** | DM Sans | `text-2xl md:text-3xl font-semibold tracking-tight` | `24 px` / `30 px` | `600` | `1.2` | `-0.02em` | Único `<h1>` por página (`CSS-07`) |
| **H2 (Seção)** | DM Sans | `text-xl font-semibold tracking-tight` | `20 px` | `600` | `1.25` | `-0.015em` | Seções da PDP, Checkout e Painel |
| **H3 (Bloco / Card)** | DM Sans | `text-base font-semibold` | `16 px` | `600` | `1.35` | `-0.01em` | Nome do Produto no Card e títulos de bloco |
| **Corpo padrão** | DM Sans | `text-base` (`1rem`) | `16 px` | `400` | `1.5` | `0` | Descrições, textos legais, inputs (evita zoom no iOS) |
| **Corpo compacto / UI** | DM Sans | `text-sm` | `14 px` | `400` / `500` | `1.45` | `0` | Rótulos, tabelas, parcelamento, metadados |
| **Pequeno / Badge / Meta** | DM Sans | `text-xs font-medium` ou `font-semibold` | `12 px` | `500` / `600` | `1.35` | `0` | Badges semânticos, marca no Card, timestamps |
| **Preço à vista (PDP)** | DM Sans | `num text-3xl font-bold tracking-tight` | `30 px` | `700` | `1.15` | `-0.02em` | `tabular-nums lining-nums` (`RN-LEG-02`, `RN-PAG-10`) |
| **Preço à vista (Card)** | DM Sans | `num text-xl font-semibold tracking-tight` | `20 px` | `600` | `1.2` | `-0.015em` | Sempre maior e mais contrastado que a parcela |
| **Preço riscado / Parcela** | DM Sans | `num text-sm text-muted-foreground` | `14 px` | `400` | `1.4` | `0` | Preço original riscado com `line-through` + `sr-only` "De" |
| **Código técnico** | JetBrains Mono | `code text-xs` ou `text-sm` | `12 px` / `14 px` | `400` / `500` | `1.4` | `0` | Número do Pedido, CEP, Código de Rastreio, código do Produto, linha digitável, Pix Copia e Cola |

**Regras tipográficas:**
- Nunca usar `JetBrains Mono` em preços BRL nem em parágrafos corridos; preços usam **DM Sans + `.num`**.
- Inputs em mobile usam obrigatoriamente `text-base` (`16 px`) para impedir zoom automático indesejado no Safari iOS.

### 4.2 Espaçamento e ergonomia tátil (`CSS-01`, `CSS-04`, `CSS-05`, `CSS-06`, `RNF-INT-03`)

Usa-se exclusivamente a escala de múltiplos de `4 px` (`0.25rem`) do Tailwind, sem valores mágicos (`CSS-04`), sem `style={{}}` (`CSS-02`) e sem `@apply` (`CSS-10`):

| Token Tailwind | Valor | Aplicação padronizada |
|---|---|---|
| `gap-1` / `p-1` | `4 px` (`0.25rem`) | Folga interna de containers segmentados (ex.: alternador de tema) |
| `gap-2` / `p-2` | `8 px` (`0.5rem`) | **Piso obrigatório de separação entre alvos interativos adjacentes (`RNF-INT-03`)** |
| `gap-3` / `p-3` | `12 px` (`0.75rem`) | Padding interno de controles, grupos compactos e chips |
| `gap-4` / `p-4` | `16 px` (`1rem`) | Margem horizontal mobile (`px-4`), padding de cards, gap padrão de grid |
| `gap-6` / `p-6` | `24 px` (`1.5rem`) | Padding de painéis/modais no desktop e espaçamento entre blocos da PDP |
| `gap-8` / `py-8` | `32 px` (`2rem`) | Separação entre grandes seções de página |
| `tap` (`min-h-12 min-w-12`) | `48 × 48 px` | **Piso obrigatório de área interativa (`RNF-INT-03`)** |

**Larguras máximas de contêiner:**
- Vitrine, Busca, Listagem, PDP e Comparador: `mx-auto max-w-7xl px-4` (`1280 px`).
- Checkout encapsulado (`/checkout`): `mx-auto max-w-5xl px-4` (`1024 px`), sem navegação global.
- Autenticação (`/login`, `/cadastro`, `/recuperar-senha`): `mx-auto max-w-md px-4` (`448 px`).
- Painel do Administrador e Fila do Operador Logístico: `mx-auto max-w-7xl px-4` com barra lateral colapsável em `< lg`.

### 4.3 Breakpoints e layout responsivo (`CSS-03`, `RNF-INT-02`)

Mobile-first rigoroso a partir do **piso de `360 px`** (validado em `360 px`, `375 px` e `1280 px` com zero rolagem horizontal global):

| Breakpoint | Largura mínima | Grid de Cards de Produto | Layout da PDP | Navegação e Filtros |
|---|---|---|---|---|
| **Base (mobile)** | `360 px` (piso `RNF-INT-02`) | `grid-cols-1` (ou `2` apenas em vitrines compactas sem truncar preço) | 1 coluna; Especificações e Avaliações em `Accordion` | Barra inferior/cabeçalho compacto; filtros em `Sheet` |
| **`sm:`** | `640 px` | `sm:grid-cols-2` | 1 coluna com galeria mais ampla | Filtros em `Sheet` |
| **`md:`** | `768 px` | `md:grid-cols-3` | 2 colunas (Galeria + Bloco de Compra); seções expandidas | Alternador de tema segmentado (`Claro / Escuro / Sistema`) |
| **`lg:`** | `1024 px` | `lg:grid-cols-3` (com barra lateral de facetas) ou `lg:grid-cols-4` (Home) | 2 colunas (`7/5`) + seções verticais expandidas | Barra lateral de filtros facetados fixa; sidebar no Admin/Operação |
| **`xl:`** | `1280 px` | `xl:grid-cols-4` | Contêiner `max-w-7xl` centralizado | Espaçamento pleno; Comparador até 4 Produtos lado a lado |

### 4.4 Raios, Elevação e Camadas (`z-index`)

| Elemento | Raio (Tailwind) | Elevação — Tema Claro | Elevação — Tema Escuro |
|---|---|---|---|
| Micro-elementos (checkbox, indicador) | `rounded-sm` (`4 px`) | Borda `border-input` | Borda `border-input` |
| Segmento interno (pill de alternador, selo quadrado) | `rounded-md` (`6 px`) | `shadow-hairline` quando ativo | `shadow-hairline` (inset `1 px`) |
| Botões, inputs, selects, alertas | `rounded-lg` (`8 px`, `--radius`) | `border-input` ou `border-border-strong` | `border-input` ou `border-border-strong` |
| Cards, painéis, caixas de checkout, modais | `rounded-xl` (`12 px`, `--radius-card`) | `bg-card shadow-hairline` | `bg-card shadow-hairline` (camada `#121316` + inset `1 px`) |
| Popovers, menus, tooltips, dialogs | `rounded-xl` (`12 px`) | `bg-popover shadow-popover` | `bg-popover shadow-popover` (camada `#181a1f` + inset `1 px`) |
| Badges de Status, contadores, tags | `rounded-full` (`9999 px`) | Fundo `bg-*-soft` + `text-*` | Fundo `bg-*-soft` + `text-*` |

**Escala de `z-index`:**
- `z-0`: fluxo normal do documento dentro de `.root` (`isolation: isolate`).
- `z-20`: cabeçalhos fixos de tabelas (`sticky top-0` interno à `TabelaComparativa`).
- `z-30`: barra fixa de resumo / ações no mobile (checkout ou PDP).
- `z-40`: `<header>` principal fixo (`sticky top-0 bg-card/95 backdrop-blur`).
- `z-50`: portais do `@base-ui/react` (`Dialog`, `Sheet`, `Popover`, `Select`, `Tooltip`) montados no `<body>`, acima de `.root`.
- `z-60`: `Toast.Viewport` (Notificações transitórias).
- `z-100`: `.skip-link`.

### 4.5 Ícones (`lucide-react`)

- **Biblioteca única:** `lucide-react` (padrão do `shadcn/ui`, `STACK-02`), sem misturar pacotes de ícones nem SVGs de texto.
- **Traço e cor:** `strokeWidth={1.75}` (ou `2` em `16 px`), sempre herdando `currentColor`.
- **Tamanhos padronizados:** `size-4` (`16 px`) em botões, badges e campos; `size-5` (`20 px`) em cabeçalho, sino de Notificações e menu; `size-6` (`24 px`) em estados vazios e cabeçalhos de seção.
- **Acessibilidade:** ícone decorativo junto a rótulo textual leva `aria-hidden="true"`. Botão somente ícone leva `aria-label` descritivo em pt-BR, `title` opcional e classe `tap` (`≥ 48 × 48 px`).

### 4.6 Movimento — Snappy Linear (`CSS-15`)

Toda animação usa a curva `--ease-snappy: cubic-bezier(0.25, 0.46, 0.45, 0.94)` e restringe-se a propriedades compositor-only (`transform`, `opacity`) ou micro-mudanças cromáticas (`color`, `background-color`, `border-color`). É proibido animar `width`, `height`, `top`, `left` ou usar `transition-all` / durações `≥ 500 ms` (`CSS-15`).

| Interação | Duração | Token / Classe | Propriedades animadas | Comportamento em `prefers-reduced-motion` |
|---|---|---|---|---|
| Hover / foco de botão, link, checkbox, filtro | `120 ms` | `--duration-micro` (`duration-[120ms] ease-snappy`) | `background-color`, `border-color`, `color`, `transform` (`active:scale-[0.98]`) | Troca instantânea de cor sem `scale` |
| Abertura de `Popover`, `Select`, `Tooltip`, menu | `160 ms` | `--duration-fast` (`duration-[160ms] ease-snappy`) | `opacity`, `transform` (`scale(0.97) → scale(1)` via `[data-starting-style]`/`[data-ending-style]`) | Cross-fade puro (`data-motion="scale"` anula `transform`) |
| `Dialog`, `Sheet` / gaveta mobile, `Accordion`, `Toast` | `200 ms` | `--duration-overlay` (`duration-[200ms] ease-snappy`) | `opacity`, `transform` (`translateX`/`translateY` em `data-motion="slide"`) | Cross-fade puro sem deslizamento (`transform: none`) |
| Lightbox da Galeria e confirmação de Pedido Pago via SSE | `200 ms` | `--duration-overlay` | `opacity`, `transform` sutil | Cross-fade instantâneo sem pulso ou salto |
| Navegação por teclado em listas, autocomplete e paginação | `0 ms` | Sem transição | Nenhuma (resposta imediata) | Idêntico (`0 ms`) |
| Cronômetro regressivo do PIX | Estático | Sem animação pulsante | Atualização textual em `.num` (`tabular-nums`) | Idêntico (nunca pulsar nem piscar — evita padrão manipulativo) |

---

## 5. `shadcn/ui` sobre Base UI (`STACK-02`, `DEC-11`, `DEC-12`)

### 5.1 Regras de governança de `components/ui/`

1. **Inicialização obrigatória (`STACK-02`):** `npx shadcn@latest init -b base -t next` gera `components.json` (`"base": "base"`), `lib/utils.ts` (`cn`) e integra `@base-ui/react`. Novos primitivos entram exclusivamente via `npx shadcn@latest add <nome>`. É proibido instalar `@radix-ui/*` ou reescrever primitivos com `<div>` + `useState`.
2. **Customização só de visual (`DEC-11`):** em `components/ui/`, alteram-se **apenas** as classes Tailwind para aplicar os tokens deste `DESIGN.md`. Nomes exportados, props, variantes (`default`, `outline`, `secondary`, `ghost`, `destructive`, `link`), tamanhos (`default`, `sm`, `lg`, `icon`) e toda a árvore `@base-ui/react` permanecem intactos.
3. **Fronteira de domínio (`DEC-11`):** componentes que conhecem regras da loja (preço BRL, Estoque, Frete, Status do Pedido, PIX, Ocorrência) ficam em `components/` (fora de `components/ui/`).
4. **Animações Base UI:** todos os overlays em `components/ui/` usam os atributos nativos `[data-starting-style]` e `[data-ending-style]` (transições interrompíveis), além de `data-motion="slide"` ou `data-motion="scale"` para obedecer à regra global de `prefers-reduced-motion`.

### 5.2 Receita de classes por primitivo (`components/ui/`)

| Primitivo (`components/ui/`) | Base UI / Estrutura | Receita de classes Tailwind (tokens + acessibilidade) |
|---|---|---|
| **`Button`** (`button.tsx`) | `@base-ui/react/button` ou `buttonVariants` | **Base:** `tap inline-flex items-center justify-center gap-2 rounded-lg text-sm font-semibold transition-[background-color,border-color,color,transform] duration-[120ms] ease-snappy active:scale-[0.98] disabled:pointer-events-none disabled:opacity-50`<br>**`default`:** `bg-primary text-primary-foreground hover:bg-primary-hover`<br>**`outline`:** `border border-border-strong bg-card text-foreground hover:bg-muted`<br>**`secondary`:** `bg-secondary text-secondary-foreground hover:bg-muted`<br>**`ghost`:** `text-foreground hover:bg-muted`<br>**`destructive`:** `bg-destructive text-destructive-foreground hover:opacity-90`<br>**`link`:** `text-primary-text underline-offset-4 hover:underline` (exceção `min-h-0 min-w-0` apenas quando inline em parágrafo)<br>**`size`:** `default` (`px-4 py-2.5 min-h-12`), `sm` (`px-3 text-xs min-h-12 md:min-h-9`), `lg` (`px-6 text-base min-h-12`), `icon` (`size-12`) |
| **`Input`** (`input.tsx`) | `@base-ui/react/input` | `min-h-12 w-full rounded-lg border border-input bg-card px-3 py-2 text-base text-foreground placeholder:text-muted-foreground transition-colors duration-[120ms] ease-snappy aria-invalid:border-destructive disabled:cursor-not-allowed disabled:opacity-50` |
| **`Select`** (`select.tsx`) | `@base-ui/react/select` (`Root`, `Trigger`, `Portal`, `Positioner`, `Popup`, `Item`) | **Trigger:** `min-h-12 inline-flex w-full items-center justify-between gap-2 rounded-lg border border-input bg-card px-3 text-base text-foreground aria-invalid:border-destructive`<br>**Popup:** `z-50 rounded-xl bg-popover p-1 text-popover-foreground shadow-popover transition-[opacity,transform] duration-[160ms] ease-snappy data-[starting-style]:opacity-0 data-[starting-style]:scale-95 data-[ending-style]:opacity-0 data-[ending-style]:scale-95` (`data-motion="scale"`)<br>**Item:** `min-h-12 md:min-h-10 flex cursor-pointer items-center justify-between rounded-lg px-3 text-sm data-[highlighted]:bg-accent data-[selected]:font-semibold` |
| **`Checkbox`** (`checkbox.tsx`) | `@base-ui/react/checkbox` (`Root`, `Indicator`) | **Wrapper `<label>`:** `min-h-12 inline-flex cursor-pointer items-center gap-3 text-sm text-foreground`<br>**Box:** `grid size-5 shrink-0 place-items-center rounded-sm border border-input bg-card text-primary-foreground transition-colors duration-[120ms] ease-snappy data-[checked]:border-primary data-[checked]:bg-primary aria-invalid:border-destructive` |
| **`RadioGroup`** (`radio-group.tsx`) | `@base-ui/react/radio-group` + `radio` | **Lista:** `grid gap-2`<br>**Item em card (Checkout/Endereço):** `min-h-12 flex cursor-pointer items-start gap-3 rounded-xl border border-border-strong bg-card p-4 transition-colors duration-[120ms] ease-snappy has-[[data-checked]]:border-primary has-[[data-checked]]:bg-primary-soft/40`<br>**Indicador:** `mt-0.5 grid size-5 shrink-0 place-items-center rounded-full border border-input bg-card data-[checked]:border-primary` |
| **`Dialog`** (`dialog.tsx`) | `@base-ui/react/dialog` (`Root`, `Portal`, `Backdrop`, `Popup`, `Title`, `Description`, `Close`) | **Backdrop:** `fixed inset-0 z-50 bg-black/50 transition-opacity duration-[200ms] ease-snappy data-[starting-style]:opacity-0 data-[ending-style]:opacity-0`<br>**Popup:** `fixed left-1/2 top-1/2 z-50 w-[calc(100%-2rem)] max-w-lg -translate-x-1/2 -translate-y-1/2 rounded-xl bg-popover p-6 text-popover-foreground shadow-popover transition-[opacity,transform] duration-[200ms] ease-snappy data-[starting-style]:opacity-0 data-[starting-style]:scale-95 data-[ending-style]:opacity-0 data-[ending-style]:scale-95` (`data-motion="scale"`) |
| **`Sheet` / `Drawer`** (`sheet.tsx`) | `@base-ui/react/dialog` (variante lateral) | **Backdrop:** igual ao `Dialog`<br>**Popup lateral (filtros mobile / menu):** `fixed inset-y-0 right-0 z-50 flex w-full max-w-sm flex-col bg-popover p-4 text-popover-foreground shadow-popover transition-[opacity,transform] duration-[200ms] ease-snappy data-[starting-style]:translate-x-full data-[starting-style]:opacity-0 data-[ending-style]:translate-x-full data-[ending-style]:opacity-0` (`data-motion="slide"`) |
| **`Popover`** (`popover.tsx`) | `@base-ui/react/popover` (`Root`, `Trigger`, `Portal`, `Positioner`, `Popup`) | **Popup:** `z-50 max-w-xs rounded-xl bg-popover p-4 text-sm text-popover-foreground shadow-popover [transform-origin:var(--transform-origin)] transition-[opacity,transform] duration-[160ms] ease-snappy data-[starting-style]:opacity-0 data-[starting-style]:scale-95 data-[ending-style]:opacity-0 data-[ending-style]:scale-95` (`data-motion="scale"`) |
| **`Tooltip`** (`tooltip.tsx`) | `@base-ui/react/tooltip` (`Provider`, `Root`, `Trigger`, `Portal`, `Positioner`, `Popup`) | **Popup:** `z-50 max-w-64 rounded-lg bg-foreground px-2.5 py-1.5 text-xs font-medium text-background shadow-popover transition-[opacity,transform] duration-[160ms] ease-snappy data-[starting-style]:opacity-0 data-[ending-style]:opacity-0`<br>*Regra:* apenas auxílio complementar (ex.: sigla técnica em Especificação); nunca ocultar dado obrigatório em hover |
| **`Accordion`** (`accordion.tsx`) | `@base-ui/react/accordion` (`Root`, `Item`, `Header`, `Trigger`, `Panel`) | **Item:** `border-b border-border`<br>**Trigger:** `min-h-12 flex w-full items-center justify-between gap-2 py-3 text-left text-base font-semibold text-foreground hover:text-primary-text`<br>**Panel:** `pb-4 text-sm text-foreground transition-opacity duration-[200ms] ease-snappy data-[starting-style]:opacity-0 data-[ending-style]:opacity-0`<br>*Uso:* obrigatório na PDP mobile para Descrição, Especificações, Garantia e Avaliações |
| **`Tabs`** (`tabs.tsx`) | `@base-ui/react/tabs` (`Root`, `List`, `Tab`, `Panel`) | **List:** `inline-flex flex-wrap gap-1 rounded-lg border border-border bg-muted p-1`<br>**Tab:** `tap inline-flex items-center justify-center rounded-md px-3 text-sm font-medium text-muted-foreground transition-colors duration-[120ms] ease-snappy data-[selected]:bg-card data-[selected]:text-foreground data-[selected]:shadow-hairline`<br>*Restrição:* **proibido na PDP**; permitido em `/conta` e `/admin/produtos/[id]` |
| **`Toast`** (`toast.tsx`) | `@base-ui/react/toast` (`Provider`, `Viewport`, `Root`, `Title`, `Description`, `Close`) | **Viewport:** `fixed bottom-4 right-4 z-60 flex w-[calc(100%-2rem)] max-w-sm flex-col gap-2`<br>**Root:** `rounded-xl border border-border bg-popover p-4 text-sm text-popover-foreground shadow-popover transition-opacity duration-[200ms] ease-snappy data-[starting-style]:opacity-0 data-[ending-style]:opacity-0`<br>*ARIA:* `aria-live="polite"` para confirmações (cópia PIX, Carrinho); `role="alert"` para falhas; sem deslizamento brusco periférico |
| **`Badge`** (`badge.tsx`) | `<span>` com `badgeVariants` | **Base:** `inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-semibold`<br>**Variantes:** `default` (`bg-primary-soft text-primary-text`), `secondary` (`bg-muted text-foreground`), `success` (`bg-success-soft text-success`), `warning` (`bg-warning-soft text-warning`), `destructive` (`bg-destructive-soft text-destructive`), `outline` (`border border-border-strong bg-card text-foreground`) |
| **`Skeleton`** (`skeleton.tsx`) | `<div aria-hidden="true">` | `rounded-lg bg-muted animate-pulse` (com altura/proporção idêntica ao conteúdo real para CLS = 0; em `prefers-reduced-motion`, fica estático) |
| **`Table`** (`table.tsx`) | `<table>` semântico + wrapper rolável | **Wrapper:** `w-full overflow-x-auto rounded-xl bg-card shadow-hairline` (`role="region" aria-label="..." tabIndex={0}`)<br>**`<thead>`:** `border-b border-border bg-muted/60 text-left text-xs font-semibold uppercase tracking-wide text-muted-foreground`<br>**`<th>`/`<td>`:** `px-4 py-3 text-sm` (colunas de dinheiro/quantidade com `num text-right`; códigos com `code`) |
| **`Pagination`** (`pagination.tsx`) | `<nav aria-label="Paginação">` + `<Link>` | **Lista:** `flex flex-wrap items-center justify-center gap-2`<br>**Link/Botão:** `tap inline-flex items-center justify-center rounded-lg border border-border-strong bg-card px-3 text-sm font-medium hover:bg-muted aria-[current=page]:border-primary aria-[current=page]:bg-primary aria-[current=page]:text-primary-foreground`<br>*Regra:* paginação explícita (`RNF-INT-14`), preserva filtros na URL (`ROTA-14`), zero rolagem infinita |

### 5.3 Rota interna de vitrine do Design System (`DEC-12`)

- **Rota:** `apps/web/app/design-system/page.tsx` (Server Component estático, fora dos menus públicos e fora de `sitemap.ts`).
- **Metadados obrigatórios:** `export const metadata = { title: 'Vitrine do Design System', robots: { index: false, follow: false } };` (`PROD-04`, `DEC-12`).
- **Dados:** 100% constantes locais no próprio arquivo (zero chamadas a `lib/api.ts`, sem depender de API ou banco).
- **Conteúdo mínimo da vitrine:**
  1. Alternador de tema Claro / Escuro / Sistema para auditoria visual imediata.
  2. Swatches de todos os tokens de cor com contraste exibido e exemplos de proibições (ex.: `--primary-text` vs `--primary`).
  3. Amostras da escala tipográfica (`DM Sans`, `.num`, `.code`).
  4. Todos os 16 primitivos de `components/ui/` em todos os estados (padrão, hover, foco, `aria-invalid`, desabilitado, carregando).
  5. Instâncias demonstrativas dos 6 componentes de domínio com cenários normais e de borda (Promoção, indisponível, atrasado, Ocorrência aberta, PIX expirado).

---

## 6. Especificação dos 6 Componentes de Domínio

Conforme `DEC-11` e a seção 2.1 de [`docs/pre-implementacao.md`](docs/pre-implementacao.md), os seis componentes abaixo residem em `apps/web/components/` (fora de `components/ui/`) e consomem tipos compatíveis com `packages/contrato/openapi.yaml` ([`docs/contrato/dtos.md`](docs/contrato/dtos.md)).

### 6.1 Card de Produto (`components/CardProduto.tsx`)

- **Referências:** `D-07`, `D-13`, `D-21`, `D-22`, `D-34`, `RN-CAT-08`, `RN-PRC-03`, `RN-PAG-02`, `RN-PAG-10`, `RN-LEG-02`, `RNF-DES-01`, `RNF-ADQ-05`, `RNF-INT-03`, `UC-CAT-01`, `UC-CAR-02`.
- **Anatomia:**
  1. Contêiner `<article>` em `rounded-xl bg-card p-4 shadow-hairline flex flex-col`.
  2. **Cabeçalho visual:** área de imagem com proporção fixa `aspect-square` (`overflow-hidden rounded-lg bg-muted`), `next/image` WebP (`/imagens/...`) com `width`/`height` explícitos para CLS = 0, selo de Promoção (`-XX% Promoção`, `bg-primary-soft text-primary-text`) ou selo `Indisponível` (`bg-destructive-soft text-destructive`) no topo esquerdo, e botão de Lista de Desejos (`tap`, `48 × 48 px`, `aria-pressed`) no topo direito sem invadir a área do link.
  3. **Identificação:** marca (`text-xs font-medium text-muted-foreground`), título completo (`<h3>` com `<Link href="/produtos/[slug]">`, exibindo a configuração diferenciadora como RAM/armazenamento/cor, já que não há variações agrupadas no domínio), e linha de nota média de Avaliações (ícone estrela + `num` ex. `4,8 (42)` ou `"Sem Avaliações"`).
  4. **Bloco de preço (`RN-LEG-02`, `RN-PAG-10`, `D-07`):** se `emPromocao`, preço original riscado (`num text-xs text-muted-foreground line-through` com `<span className="sr-only">De </span>`); preço à vista em destaque (`num text-xl font-semibold text-foreground`); linha de parcelamento (`num text-sm text-muted-foreground`, ex.: `"em até 12x de R$ 358,25 sem juros"` — omitida quando o Produto não atinge 2 parcelas acima de `R$ 50,00`, nunca exibindo preço só em parcelas e sem desconto fictício no PIX).
  5. **Rodapé de ações (`mt-auto pt-3 flex items-center gap-2`):** CTA `"Adicionar ao Carrinho"` (`variant="default"`, largura flexível) ou botão desativado `"Indisponível"` + controle `"Comparar"` (`Checkbox` ou botão toggle `aria-pressed`, `tap`, folga `gap-2` = `8 px`).
- **Estados:**
  - *Padrão:* em Estoque, preço vigente, CTA primário ativo.
  - *Em Promoção:* selo `-XX% Promoção`, preço original riscado + preço promocional em destaque.
  - *Hover / Foco:* elevação discreta da borda (`hover:border-border-strong`), anel de foco bicolor `2 px` em cada alvo interativo (nunca card inteiro clicável envolvendo botões aninhados).
  - *Carregando:* `Skeleton` com `aspect-square` + 4 barras de texto + bloco de botão, mesma altura do card final.
  - *Indisponível / Produto Desativado (na Lista de Desejos, `RN-CAR-07`)*: imagem em `opacity-60`, selo `bg-destructive-soft text-destructive` `"Indisponível"`, botão de Carrinho indisponível/oculto e ação `"Remover da Lista de Desejos"`.
  - *Limite de comparação atingido (4 Produtos selecionados, `RN-CAT-11`):* controle `"Comparar"` dos demais cards anuncia limite atingido em `aria-live="polite"`.
  - *Vazio / Erro (na grade que contém os cards):* tratado pela listagem com `EstadoVazio` (ex.: `"Limpar filtros"`) ou `error.tsx` (`API-09`–`11`).
- **Variantes:** `grade` (padrão na Home, Busca e Categoria) e `listaDesejos` (exibe data de adição, status de Estoque/Desativado e ação direta `"Mover para o Carrinho"` ou `"Remover"`).
- **Tokens aplicados:** `bg-card`, `shadow-hairline`, `text-foreground`, `text-muted-foreground`, `bg-primary`, `bg-primary-hover`, `text-primary-foreground`, `bg-primary-soft`, `text-primary-text`, `bg-destructive-soft`, `text-destructive`, `border-border-strong`.
- **Responsivo:** `1` coluna em `360 px` (evita espremer preço e botões de `48 px`), `2` em `sm`, `3` em `md`/`lg` (com facetas), `4` em `xl`.
- **Acessibilidade:** `<h3>` dentro de `<li>`; imagem com `alt` descritivo (nome + marca); `aria-pressed` nos botões de Lista de Desejos e Comparação; nenhum alvo abaixo de `48 × 48 px` nem sobreposto.
- **Props TypeScript sugeridas:**

```ts
export interface CardProdutoProps {
  produto: {
    id: string;
    nome: string;
    slug: string;
    marca: string;
    categoriaId: string;
    precoOriginalCentavos: number;
    precoAtualCentavos: number;
    emPromocao: boolean;
    emEstoque: boolean;
    produtoDesativado?: boolean;
    notaMedia: number | null;
    totalAvaliacoes: number;
    imagemPrincipalUrl: string | null;
    maxParcelasSemJuros: number;
  };
  variante?: 'grade' | 'listaDesejos';
  naListaDesejos?: boolean;
  selecionadoParaComparar?: boolean;
  comparacaoBloqueada?: boolean;
  carregandoAcao?: boolean;
  onAdicionarCarrinho?: (produtoId: string) => void;
  onAlternarListaDesejos?: (produtoId: string) => void;
  onAlternarComparacao?: (produtoId: string) => void;
}
```

### 6.2 Galeria e Zoom de Produto (`components/GaleriaProduto.tsx`)

- **Referências:** `D-22`, `RN-CAT-05`, `RNF-DES-01`, `RNF-DES-07`, `RNF-INT-01`, `RNF-INT-02`, `RNF-INT-03`, `UC-CAT-02`.
- **Anatomia:**
  1. **Palco principal (`aspect-square rounded-xl bg-card shadow-hairline relative overflow-hidden`):** exibe a imagem ativa (`next/image` WebP em `/imagens/...`, `priority` na imagem principal para proteger `LCP ≤ 2,5 s`), contador discreto (`1 / 5` em `.num`) e botão explícito `"Ampliar imagem"` (`tap`, `48 × 48 px`, canto inferior direito).
  2. **Faixa de miniaturas (1 a 8 imagens, `RN-CAT-05`):** lista horizontal em mobile (`overflow-x-auto gap-2 pb-1`) ou coluna vertical à esquerda em `lg:` (`grid-cols-[80px_1fr]`). Cada miniatura é um `<button type="button" className="tap ...">` (`≥ 48 × 48 px`, preferencialmente `64 × 64 px`) com `aria-current="true"` e borda `border-primary ring-1 ring-primary` na ativa.
  3. **Lightbox de ampliação acessível (`Dialog` Base UI):** aberto por clique ou teclado (`Enter`/`Space`) no botão `"Ampliar imagem"`, com controles explícitos `"Zoom +"`, `"Zoom -"`, `"Imagem anterior"`, `"Próxima imagem"` e `"Fechar"` (`Esc`), todos `tap` (`48 × 48 px`).
- **Estados:**
  - *Padrão (1 a 8 imagens):* primeira imagem (`principal: true`) selecionada; setas/botões anterior/próxima exibidos apenas quando `imagens.length > 1`.
  - *Hover / Foco:* realce de borda na miniatura; nunca ativar zoom automático em hover que sequestre a rolagem ou oculte o preço.
  - *Ampliado (Lightbox):* foco preso no `Dialog` Base UI e restaurado ao gatilho ao fechar (`Esc`).
  - *Carregando:* `Skeleton` `aspect-square` + linha de 4 miniaturas `64 × 64 px` com dimensões reservadas (zero CLS).
  - *Vazio / Fallback de imagem indisponível:* placeholder neutro em `bg-muted` com ícone `ImageOff` (`aria-hidden="true"`) e texto `"Imagem indisponível"`.
  - *Erro de carregamento de imagem:* fallback local sem quebrar a proporção do palco.
- **Variantes:** `pdp` (palco + miniaturas + lightbox) e `compacta` (usada no preview do Painel do Administrador em `/admin/produtos/[id]`, sem lightbox).
- **Tokens aplicados:** `bg-card`, `bg-muted`, `shadow-hairline`, `shadow-popover`, `border-primary`, `border-border`, `text-foreground`, `bg-popover`.
- **Responsivo:** em `360 px` / `375 px`, palco `1:1` acima da dobra + miniaturas abaixo em rolagem horizontal contida; ampliação ocorre **somente** no lightbox explícito para nunca bloquear a rolagem vertical por toque (`touch-action: pan-y`). Em `≥ 1024 px`, miniaturas em coluna lateral esquerda de `80 px` + palco principal.
- **Acessibilidade:** `role="region" aria-roledescription="Galeria de imagens" aria-label="Imagens de <nome>"`; navegação por teclado (`ArrowLeft`/`ArrowRight` nas miniaturas e no lightbox, `Home`/`End`, `Escape` fecha lightbox); região `aria-live="polite"` anunciando `"Imagem 2 de 5"`.
- **Props TypeScript sugeridas:**

```ts
export interface ImagemGaleriaItem {
  id: string;
  url: string;
  ordem: number;
  principal: boolean;
  larguraPx: number;
  alturaPx: number;
}

export interface GaleriaProdutoProps {
  produtoNome: string;
  imagens: ImagemGaleriaItem[];
  variante?: 'pdp' | 'compacta';
}
```

### 6.3 Tabela Comparativa (`components/TabelaComparativa.tsx`)

- **Referências:** `D-21`, `RN-CAT-11`, `UC-CAT-03`, `RNF-INT-02`, `RNF-INT-03`, `CSS-12`.
- **Anatomia:**
  1. **Barra de controle superior:** título com nome da Categoria (`categoriaNome`), contador (`"Comparando 3 de 4 Produtos"`), `Checkbox` / switch `"Mostrar apenas diferenças"` (`tap`) e botão `"Limpar comparação"` (`variant="outline"`).
  2. **Faixa de avisos (quando houver `indisponiveis.length > 0` ou conflito `CATEGORIAS_DIFERENTES`):** banner `bg-warning-soft text-warning` informando Produtos Desativados removidos da comparação.
  3. **Tabela semântica (`<table>`) dentro de contêiner com rolagem horizontal isolada:**
     - `<thead>` fixo (`sticky top-0 z-20 bg-card shadow-hairline`): primeira coluna `"Especificação"`; colunas de 2 a 4 Produtos contendo miniatura `48 × 48 px`, nome com `<Link>`, preço à vista (`.num`), nota média, selo de Estoque e botão `"Remover"` (`tap`, `aria-label="Remover <nome> da comparação"`).
     - `<tbody>`: linhas fixas iniciais (**Preço à vista**, **Parcelamento**, **Avaliação**, **Garantia**, **Disponibilidade**) seguidas da união ordenada de todas as Especificações (`EspecificacaoProdutoSaida[]`) dos Produtos comparados; valores ausentes exibem `"Não informado"` (nunca célula vazia silenciosa).
     - **Destaque de diferenças (`CSS-12`):** linhas cujos valores diferem entre os Produtos recebem fundo sutil `bg-primary-soft/60` **e** selo textual `"Diferente"` (`text-xs font-semibold text-primary-text`) na coluna de rótulo — nunca sinalizadas apenas por cor.
- **Estados:**
  - *Padrão (2 a 4 Produtos da mesma Categoria):* comparação completa + ação `"Adicionar ao Carrinho"` no rodapé de cada coluna.
  - *Filtrado ("Apenas diferenças"):* oculta linhas idênticas e anuncia em `aria-live="polite"` quantas Especificações diferem (ou exibe nota `"Todas as Especificações listadas são idênticas"`).
  - *Menos de 2 Produtos (Vazio / Insuficiente):* `EstadoVazio` explicando que são necessários de 2 a 4 Produtos da mesma Categoria, com CTA `"Explorar Catálogo"`.
  - *Carregando:* `Skeleton` tabular com 3 colunas e 6 linhas.
  - *Erro (`422 CATEGORIAS_DIFERENTES` ou falha de rede):* banner `role="alert"` com botão `"Limpar seleção"` ou `"Tentar de novo"`.
  - *Produto Desativado na seleção (`indisponiveis`):* aviso textual listando quantos Produtos ficaram indisponíveis.
- **Variantes:** `pagina` (tela completa `/comparar`) e `barraFlutuante` (dock compacto na listagem/PDP mostrando os 1–4 Produtos selecionados e o botão `"Comparar (N)"`, `tap`).
- **Tokens aplicados:** `bg-card`, `bg-muted`, `bg-primary-soft`, `text-primary-text`, `bg-warning-soft`, `text-warning`, `border-border`, `shadow-hairline`.
- **Responsivo:** em `360 px`/`375 px`, a página inteira mantém zero rolagem horizontal; a tabela rola horizontalmente **apenas dentro do próprio contêiner** (`overflow-x-auto`) com a primeira coluna (`th[scope="row"]`) fixa à esquerda (`sticky left-0 bg-card min-w-32`) e colunas de Produto com largura mínima confortável (`min-w-44`), priorizando leitura de 2 Produtos por vez no mobile e até 4 no desktop (`1280 px`).
- **Acessibilidade:** `<div role="region" aria-label="Comparação de Produtos" tabIndex={0}>`; `<th scope="col">` e `<th scope="row">`; `<caption>` (pode ser `sr-only`) nomeando a Categoria comparada; remoção de um Produto move o foco de forma previsível para o próximo cabeçalho ou para o botão `"Explorar Catálogo"`.
- **Props TypeScript sugeridas:**

```ts
export interface ProdutoComparavel {
  id: string;
  nome: string;
  slug: string;
  marca: string;
  precoAtualCentavos: number;
  precoOriginalCentavos: number;
  emPromocao: boolean;
  emEstoque: boolean;
  notaMedia: number | null;
  totalAvaliacoes: number;
  maxParcelasSemJuros: number;
  garantiaLegalDias: number;
  garantiaContratualMeses: number | null;
  imagemPrincipalUrl: string | null;
  especificacoes: Array<{ nome: string; valor: string; ordem: number }>;
}

export interface TabelaComparativaProps {
  categoriaNome: string;
  produtos: ProdutoComparavel[];
  indisponiveis?: string[];
  apenasDiferencasInicial?: boolean;
  onRemoverProduto: (produtoId: string) => void;
  onLimparComparacao: () => void;
  onAdicionarCarrinho?: (produtoId: string) => void;
}
```

### 6.4 Linha do Tempo do Histórico do Pedido (`components/LinhaTempoPedido.tsx`)

- **Referências:** `ADR-0006`, `ADR-0008`, `D-09`, `D-27`, `D-45`, `D-59`, `RN-PED-08`, `RN-PED-09`, `RNF-ADQ-06`, `RNF-DES-04`, `RNF-INT-07`, `UC-COM-05`, `UC-LOG-01`–`04`.
- **Anatomia:**
  1. **Cabeçalho do progresso:** badge do Status do Pedido atual + indicador discreto de conexão em tempo real (`"Atualização ao vivo"` com ponto verde + texto, ou aviso de reconexão se o stream SSE fechar).
  2. **Trilha de macroetapas (fluxo feliz):** `Aguardando Pagamento` → `Pago` → `Em Separação` → `Enviado` → `Entregue` (ou desvio explícito para `Cancelado` com estado de Estorno quando aplicável). Cada etapa exibe ícone + rótulo textual + estado (`concluída`, `atual` com `aria-current="step"`, `pendente` ou `cancelada`).
  3. **Lista cronológica detalhada (`<ol>`):** cada entrada de `HistoricoPedidoSaida` mostra:
     - Badge do Status do Pedido (`statusNovo`), com cor + ícone + rótulo textual (`CSS-12`);
     - Data e hora formatadas em `America/Sao_Paulo` (`DD/MM/AAAA HH:mm`, `RNF-ADQ-06`, classe `.num`);
     - Autor legível (`Cliente`, `Sistema`, `Operador Logístico` ou `Administrador`);
     - Observação registrada (ex.: motivo do cancelamento `RN-CAN-02`, Transportadora + Código de Rastreio em `.code`, ou resolução de Ocorrência).
  4. **Região `aria-live="polite"` dedicada:** anuncia cada atualização recebida por SSE (`PEDIDO_STATUS_ALTERADO` ou `ESTORNO_CONCLUIDO`, ex.: `"Status do Pedido #2026-0042 atualizado para Pago."`) sem duplicar entradas (deduplicado por `sequencia`, `RNF-CON-06`).
- **Estados:**
  - *Em andamento (Aguardando Pagamento / Pago / Em Separação / Enviado):* etapa atual destacada em `bg-primary-soft text-primary-text` ou `bg-warning-soft text-warning`.
  - *Concluído (`Entregue`):* todas as 5 etapas concluídas em `text-success`.
  - *Cancelado (`Cancelado`):* nó terminal em `bg-destructive-soft text-destructive`, exibindo motivo e, se houve Pagamento aprovado, cartão complementar de Estorno (`Solicitado`, `Concluído` ou `Falhou` no Painel do Administrador `D-57`).
  - *Atualização ao vivo via SSE:* transição suave de opacidade (`200 ms ease-snappy`) na nova entrada recém-inserida; em `prefers-reduced-motion`, sem animação espacial.
  - *Carregando:* `Skeleton` vertical com 4 marcos circulares e linhas de texto.
  - *Vazio / Erro de recarga:* fallback com botão `"Atualizar Histórico"` (`tap`).
- **Variantes:** `cliente` (foco na clareza do andamento e rastreio) e `interna` (Operador Logístico e Administrador, exibindo autor detalhado e vínculos de Ocorrência/Estorno).
- **Tokens aplicados:** `bg-card`, `border-border`, `bg-success-soft`, `text-success`, `bg-warning-soft`, `text-warning`, `bg-primary-soft`, `text-primary-text`, `bg-destructive-soft`, `text-destructive`, `text-muted-foreground`.
- **Responsivo:** em `360 px`–`767 px`, sempre **vertical** (evita etapas horizontais comprimidas); em `≥ 768 px`, a barra de macroetapas pode ser horizontal acima da lista cronológica vertical detalhada.
- **Acessibilidade:** `<section aria-labelledby="titulo-historico">`, `<ol>` semântico, `aria-current="step"` na etapa atual, região `aria-live="polite" aria-atomic="true"` para eventos SSE (`RNF-INT-07`), foco preservado durante `router.refresh()`.
- **Props TypeScript sugeridas:**

```ts
export type StatusPedido =
  | 'AGUARDANDO_PAGAMENTO'
  | 'PAGO'
  | 'EM_SEPARACAO'
  | 'ENVIADO'
  | 'ENTREGUE'
  | 'CANCELADO';

export interface EntradaHistoricoPedido {
  id: string;
  statusAnterior: StatusPedido | null;
  statusNovo: StatusPedido;
  autorPapel: 'CLIENTE' | 'SISTEMA' | 'OPERADOR_LOGISTICO' | 'ADMINISTRADOR';
  observacao: string | null;
  criadoEm: string; // ISO 8601 UTC
}

export interface LinhaTempoPedidoProps {
  numeroPedido: string;
  statusAtual: StatusPedido;
  historico: EntradaHistoricoPedido[];
  variante?: 'cliente' | 'interna';
  sseConectado?: boolean;
  ultimoAnuncioSse?: string | null;
}
```

### 6.5 Painel PIX e Boleto (`components/PainelPixBoleto.tsx`)

- **Referências:** `D-08`, `D-15`, `D-16`, `ADR-0006`, `ADR-0009`, `RN-PAG-01`, `RN-PAG-03`, `RN-PAG-04`, `RN-PAG-05`, `RN-PAG-06`, `RNF-DES-04`, `RNF-INT-07`, `RNF-INT-11`, `UC-COM-02`, `UC-COM-04`.
- **Anatomia:**
  1. **Cabeçalho de status e Prazo de Pagamento (`RN-PAG-03`):**
     - Valor total do Pedido em `.num text-2xl font-bold` + badge do método (`PIX — à vista` em `bg-success-soft text-success` ou `Boleto — à vista` em `bg-muted text-foreground`).
     - **Cronômetro regressivo (PIX) ou data limite (Boleto):** calculado **exclusivamente** a partir de `expiraEm` (ISO 8601 UTC da API — equivalente ao `expiresAt` citado em `RNF-INT-11`) ajustado pelo delta `servidorAgoraIso` para garantir erro `≤ 1 s` mesmo com o relógio do dispositivo adiantado. Exibido em `.num` sem pulsar.
     - Aviso explícito e permanente: `"Prazo de Pagamento: 30 minutos no PIX e no cartão, ou 3 dias corridos no boleto, contados da criação do Pedido. Novas tentativas não renovam o prazo."` (`D-08`, `RN-PAG-03`).
  2. **Bloco PIX (`forma === 'PIX'`):**
     - **No mobile (`< md`), o botão `"Copiar código Pix Copia e Cola"` aparece ANTES do QR Code** (maior ergonomia de pagamento no mesmo celular).
     - QR Code gerado sobre fundo branco fixo (`bg-white p-4 rounded-xl border border-border` — **mesmo no tema escuro**, preservando legibilidade por câmeras bancárias!).
     - Campo somente leitura com o código `pixCopiaECola` em `.code text-xs break-all` + botão primário `tap` `"Copiar código Pix"` que alterna para `"Código copiado"` por `3 s` com anúncio em `aria-live="polite"`.
  3. **Bloco Boleto (`forma === 'BOLETO'`):**
     - Linha digitável formatada em `.code text-sm` com botão `tap` `"Copiar linha digitável"` + confirmação acessível em `aria-live="polite"`.
     - Data de vencimento em `America/Sao_Paulo` (`.num`) e botão secundário `"Imprimir / Ver comprovante"` (`tap`).
     - Aviso explícito de `RN-PAG-04`: Pedidos criados em boleto não permitem troca de forma de pagamento.
  4. **Rodapé de acompanhamento SSE:** indicador `"Aguardando confirmação automática do Pagamento..."` que, ao receber `PEDIDO_STATUS_ALTERADO` (`statusNovo === 'PAGO'`), transita em `≤ 2 s` (`RNF-DES-04`) para o estado aprovado.
- **Estados:**
  - *Pendente (dentro do prazo):* QR Code / linha digitável ativos, botão copiar habilitado, contador correndo a cada segundo (PIX).
  - *Atenção (`< 5 min` restantes no PIX):* badge passa a `bg-warning-soft text-warning` com rótulo `"Restam menos de 5 minutos"` (sem piscar nem pulsar).
  - *Aprovado (via SSE ou recarga):* banner `bg-success-soft text-success` `"Pagamento aprovado"`, oculta QR Code/linha digitável e exibe CTA primário `"Ver comprovante do Pedido"` (`tap`).
  - *Expirado (`expiraEm` vencido ou `409 PRAZO_PAGAMENTO_EXPIRADO` / `statusNovo === 'CANCELADO'`):* desativa QR Code (`opacity-40` + selo `"Prazo esgotado"`) e botão copiar, informa cancelamento automático com devolução de Estoque e exibe CTA `"Refazer Pedido"` (`tap`).
  - *Recusado (quando combinado com troca de cartão recusado para PIX dentro do prazo restante, `RN-PAG-04`):* exibe tempo restante original e botão para gerar PIX sem renovar os 30 minutos.
  - *Carregando:* `Skeleton` com bloco quadrado do QR Code + barra de código + botão.
  - *Erro ao copiar (clipboard bloqueado):* seleciona automaticamente o texto do campo e anuncia `"Não foi possível copiar automaticamente. Pressione Ctrl+C para copiar."` em `role="alert"`.
- **Variantes:** `pix` e `boleto`.
- **Tokens aplicados:** `bg-card`, `bg-success-soft`, `text-success`, `bg-warning-soft`, `text-warning`, `bg-destructive-soft`, `text-destructive`, `bg-primary`, `text-primary-foreground`, `bg-white` (exclusivo da zona silenciosa do QR Code).
- **Responsivo:** em `360 px`/`375 px`, empilhamento vertical com botão `"Copiar código Pix"` em largura total (`w-full tap`) antes do QR Code (`max-w-56 mx-auto`); em `≥ 768 px`, grade de 2 colunas (QR Code à esquerda, instruções + copia-e-cola + cronômetro à direita).
- **Acessibilidade:** região `aria-live="polite"` dedicada a confirmação de cópia, mudança de status SSE e marco de `5 min` / `1 min` / `0 s` (nunca colocar `aria-live` diretamente no tick de 1 em 1 segundo do cronômetro, para não inundar leitores de tela!); `img`/`svg` do QR Code com `role="img" aria-label="QR Code PIX do Pedido <numero>"`.
- **Props TypeScript sugeridas:**

```ts
export interface PainelPixBoletoProps {
  numeroPedido: string;
  forma: 'PIX' | 'BOLETO';
  statusPagamento: 'PENDENTE' | 'APROVADO' | 'RECUSADO' | 'EXPIRADO' | 'ESTORNADO';
  valorCentavos: number;
  expiraEm: string; // ISO 8601 UTC (expiresAt da API)
  servidorAgoraEm: string; // ISO 8601 UTC da resposta para calibrar delta de relógio
  pixCopiaECola?: string | null;
  boletoLinhaDigitavel?: string | null;
  urlComprovante: string;
  onRefazerPedido?: () => void;
  onExpirarPrazo?: () => void;
}
```

### 6.6 Cards de Fila do Operador Logístico (`components/CardFilaOperador.tsx`)

- **Referências:** `D-09`, `D-17`, `D-18`, `D-27`, `D-28`, `D-62`, `RN-LOG-01`–`06`, `RN-CAN-04`, `RNF-DES-04`, `RNF-INT-03`, `UC-LOG-01`–`04`.
- **Anatomia:**
  1. **Faixa superior de prioridade:** número do Pedido em `.code font-semibold`, badge do Status do Pedido (`Pago`, `Em Separação`, `Enviado` ou `Entregue`), data/hora do pagamento (`America/Sao_Paulo`, `.num`) e prazo de entrega em dias úteis.
  2. **Marcadores de atenção (`CSS-12`, sempre cor + ícone + texto):**
     - Quando `atrasado === true` (`Pago` ou `Em Separação` há `> 2 dias úteis`, `RN-LOG-06`, `D-28`): faixa/borda esquerda `border-l-4 border-warning-strong` + badge `bg-warning-soft text-warning` `"Atrasado (> 2 dias úteis)"`.
     - Quando `temOcorrenciaAberta === true` (`RN-LOG-03`, `D-17`): badge `bg-destructive-soft text-destructive` `"Ocorrência aberta — aguardando Administrador"` (bloqueia início de separação e expedição).
  3. **Corpo operacional (sem dados financeiros sensíveis do Cliente):**
     - Lista resumida de Produtos e quantidades (`2× Notebook Pro 14" 16 GB`, quantidade em `.num font-semibold`) + resumo do destino (cidade/UF e CEP em `.code`).
     - Quando `Enviado` ou `Entregue`: exibe Transportadora (`Correios`, `Jadlog`, `Loggi` ou `Entrega própria`) e Código de Rastreio em `.code`.
  4. **Barra de ações diretas (`flex flex-wrap gap-2`, todos `tap` ≥ `48 × 48 px`):**
     - Em `Pago` (sem Ocorrência): CTA primário `"Iniciar separação"` (`UC-LOG-01`) + botão `outline` `"Registrar Ocorrência"` (`UC-LOG-02`).
     - Em `Em Separação` (sem Ocorrência): CTA primário `"Informar envio"` (abre `Dialog` com select da lista fixa de 4 Transportadoras + campo Código de Rastreio + aviso explícito de imutabilidade `D-62` / `RN-LOG-01`) + botão `outline` `"Registrar Ocorrência"`.
     - Em `Enviado`: CTA primário `"Confirmar entrega"` (`UC-LOG-04`, com confirmação em `Dialog`).
     - Com Ocorrência aberta: ações de avanço desabilitadas com explicação textual visível (`"Separação travada até resolução pelo Administrador"`) e link `"Ver detalhe da Ocorrência"`.
     - Link secundário `"Abrir detalhe"` em todos os cards.
     - *Nota de domínio (`RN-CAN-04`):* nunca exibir botão `"Cancelar Pedido"` para o Operador Logístico.
- **Estados:**
  - *Padrão (`Pago` / `Em Separação`):* pronto para ação, ordenado por FIFO (mais antigos primeiro).
  - *Atrasado (`> 2 dias úteis`):* realce visual + textual de prioridade no topo da fila.
  - *Travado por Ocorrência:* bloqueio claro com status da Ocorrência.
  - *Conflito de concorrência (`409 TRANSICAO_INVALIDA` ou `409 OCORRENCIA_JA_ABERTA`):* banner `role="alert"` no topo do card informando que outro Operador Logístico já alterou o Pedido + `router.refresh()`.
  - *Novo Pedido via SSE (`NOVO_PEDIDO_PAGO`):* inserido na fila em `≤ 2 s` com anúncio em `aria-live="polite"`.
  - *Carregando:* `Skeleton` de card operacional com cabeçalho, 3 linhas de Produtos e 2 botões.
  - *Vazio:* `EstadoVazio` `"Nenhum Pedido pendente nesta fila."` com filtro rápido para consultar `Enviados`/`Entregues`.
- **Variantes:** `filaCompacta` (`/operacao/pedidos`, listagem FIFO com ações rápidas) e `detalheOperacional` (`/operacao/pedidos/[id]`, incluindo endereço completo, Histórico do Pedido e histórico de Ocorrências).
- **Tokens aplicados:** `bg-card`, `shadow-hairline`, `border-warning-strong`, `bg-warning-soft`, `text-warning`, `bg-destructive-soft`, `text-destructive`, `bg-success-soft`, `text-success`, `bg-primary`, `text-primary-foreground`, `bg-primary-soft`, `text-primary-text`.
- **Responsivo:** em `360 px`/`375 px`, cabeçalho empilhado, lista de Produtos legível sem truncar quantidades e botões em largura total (`w-full sm:w-auto tap`); em `≥ 1024 px`, grade de 1 ou 2 colunas com barra de ações alinhada à direita.
- **Acessibilidade:** `<article aria-labelledby="pedido-<id>">`; modais de Ocorrência e Expedição via `Dialog` Base UI com validação inline RHF + Zod; aviso de imutabilidade de Transportadora e Código de Rastreio (`D-62`) associado por `aria-describedby` ao botão de confirmação de envio.
- **Props TypeScript sugeridas:**

```ts
export type Transportadora =
  | 'CORREIOS'
  | 'JADLOG'
  | 'LOGGI'
  | 'ENTREGA_PROPRIA';

export interface CardFilaOperadorProps {
  pedido: {
    id: string;
    numero: string;
    status: 'PAGO' | 'EM_SEPARACAO' | 'ENVIADO' | 'ENTREGUE';
    atrasado: boolean;
    temOcorrenciaAberta: boolean;
    pagoEm: string | null; // ISO 8601 UTC
    prazoEntregaDiasUteis: number;
    transportadora: Transportadora | null;
    codigoRastreio: string | null;
    cidadeUf: string;
    cep: string;
    itens: Array<{ produtoId: string; produtoNome: string; quantidade: number }>;
  };
  variante?: 'filaCompacta' | 'detalheOperacional';
  executandoAcao?: boolean;
  onIniciarSeparacao?: (pedidoId: string) => void;
  onAbrirModalOcorrencia?: (pedidoId: string) => void;
  onAbrirModalExpedicao?: (pedidoId: string) => void;
  onConfirmarEntrega?: (pedidoId: string) => void;
}
```

---

## 7. Padrões de Conteúdo, Formatação e Estados de Tela (`API-09`–`API-11`)

### 7.1 Formatação numérica, monetária e temporal (`lib/formatar.ts`)

| Tipo de dado | Entrada vinda da API | Regra de formatação (`pt-BR`) | Exemplo renderizado | Classe CSS |
|---|---|---|---|---|
| **Valor monetário BRL (`RNF-ADQ-01`, `RNF-ADQ-05`)** | Inteiro em centavos (`*Centavos`) | `new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(centavos / 100)` | `R$ 4.299,00` | `.num` |
| **Parcelamento (`RN-PAG-02`, `RN-PAG-10`, `RN-PRC-12`)** | `OpcaoParcelamentoSaida` | Sempre abaixo do preço à vista em destaque; nunca omitir o total; resto de centavos na 1ª parcela | `12x de R$ 358,25 sem juros (total R$ 4.299,00)` | `.num` |
| **Data e hora (`RNF-ADQ-06`, `D-37`)** | ISO 8601 UTC (`...Z`) | `new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Sao_Paulo', dateStyle: 'short', timeStyle: 'short' })` | `2026-11-27T02:30:00Z` → `26/11/2026 23:30` | `.num` |
| **CEP (`RN-FRT-05`)** | 8 dígitos (`"01310100"`) | Máscara `00000-000` + `inputmode="numeric"` e `autocomplete="postal-code"` (`RNF-INT-06`) | `01310-100` | `.code` |
| **Número do Pedido, Rastreio, Linha digitável, Pix** | `string` | Sem truncamento destrutivo; permitir seleção e cópia | `PED-2026-00042` / `BR123456789XX` | `.code` |
| **Cartão salvo em resumo (`RN-PAG-09`, `RNF-SEG-15`)** | `cartaoBandeira` + `cartaoUltimos4` | Nunca exibir nem persistir número completo ou CVV; durante digitação, grupos de 4 dígitos (`RNF-INT-12`) | `Visa •••• 4242` | `.code` |
| **Peso (`RN-FRT-03`)** | Inteiro em gramas (`pesoGramas`) | `< 1000 g` em `g` (ex.: `450 g`); `≥ 1000 g` em `kg` com vírgula brasileira (`1,45 kg`) | `1,45 kg` | `.num` |

### 7.2 Microcopy e glossário de domínio (`GLOSSARY.md`)

Toda tela, rótulo de botão, cabeçalho de tabela e mensagem de erro usa estritamente os termos do [`GLOSSARY.md`](GLOSSARY.md):

- **Usar:** Visitante, Cliente, Administrador, Operador Logístico, Usuário, Produto, Produto Desativado, Categoria, Subcategoria, Especificação, Promoção, Carrinho, Lista de Desejos, Cupom, Endereço de Entrega, Frete, Região de Frete, Pedido, Status do Pedido, Histórico do Pedido, Prazo de Pagamento, Pagamento, Estorno, Código de Rastreio, Transportadora, Ocorrência, Avaliação, Notificação, Estoque, Movimentação de Estoque, Reserva de Estoque, Estoque Mínimo.
- **Nunca usar em textos de UI:** *guest*, *comprador*, *consumidor*, *admin* (em texto formal), *estoquista*, *SKU*, *mercadoria*, *produto excluído*, *departamento*, *oferta*, *sacola*, *cesta*, *favoritos*, *wishlist*, *voucher*, *tracking*, *reembolso*, *devolução* (como sinônimo de Estorno), *chamado*, *review*.

### 7.3 Os quatro estados obrigatórios de tela (`API-09`, `API-10`, `API-11`, `ROTA-21`)

Nenhuma rota com dados pode renderizar tela em branco, tabela vazia silenciosa ou erro técnico bruto:

| Estado | Implementação obrigatória | Padrão visual e textual |
|---|---|---|
| **1. Carregando (`API-10`)** | `loading.tsx` na pasta da rota ou `<Suspense fallback={...}>` para blocos lentos | `Skeleton` com geometria e proporções equivalentes ao conteúdo final (CLS = 0); nunca apenas `"Carregando..."` dentro da `page.tsx` |
| **2. Vazio (`API-09`)** | Componente `EstadoVazio` em `components/EstadoVazio.tsx` | Card hairline centralizado com ícone `size-6 text-muted-foreground`, título objetivo, explicação curta e **1 ação primária ou secundária clara** (ex.: `"Limpar filtros"`, `"Explorar Catálogo"`, `"Cadastrar Endereço de Entrega"`) |
| **3. Erro recuperável (`API-11`)** | `error.tsx` (`'use client'`) por segmento + `app/error.tsx` global | Mensagem humana em pt-BR (jamais exibir `error.message` técnico ou stack trace) + botão `tap` `"Tentar de novo"` chamando **`retry()`** (Next 16.4, para reexecutar a busca no servidor) + `correlationId` discreto apenas para suporte |
| **4. Sucesso (`API-09`)** | Dados validados via Zod (`API-04`) | Renderização limpa sem banners residuais |

### 7.4 Estados de erro de formulário e respostas HTTP críticas (`RNF-INT-04`, `RNF-INT-05`)

- **Validação inline (`RNF-INT-04`, `RNF-INT-05`):** ocorre ao sair do campo (`onBlur`) e na submissão — nunca enquanto o Usuário ainda digita o primeiro valor, e um erro do servidor **nunca** apaga o que foi digitado. Cada mensagem cita o campo e como corrigir (ex.: `"Informe um CEP com 8 dígitos"`), vinculada por `aria-describedby` e `aria-invalid="true"`.
- **Botão de confirmação do checkout (`RNF-INT-08`):** permanece habilitado antes do preenchimento; clicar com campos pendentes exibe todos os erros inline e move o foco para o primeiro campo inválido. Só fica desabilitado durante o envio ativo (`pending`) para evitar duplo envio.
- **Respostas HTTP frequentes na UI:**
  - `409 VALORES_ALTERADOS` (`D-25`, `RN-PED-06`): banner `role="alert"` em `bg-warning-soft text-warning` listando item a item o valor anterior e o novo total, exigindo nova confirmação explícita.
  - `409 ESTOQUE_INSUFICIENTE` (`RNF-CON-01`): lista os Produtos sem Estoque suficiente (solicitado vs disponível) com CTA `"Ajustar no Carrinho"`.
  - `429` (`D-52`, `RNF-SEG-14`): aviso claro com tempo de espera (`Retry-After`), sem retentativa automática em laço.
  - `503 SERVICO_CEP_INDISPONIVEL` (`D-24`, `RNF-CON-10`): aviso discreto em `bg-warning-soft text-warning` liberando preenchimento manual completo do Endereço de Entrega sem travar o fluxo.

---

## 8. Checklist de Aceite do Design e Protótipos

### 8.1 Protótipos navegáveis e validação automatizada

Os protótipos estáticos das 8 jornadas prioritárias estão reunidos em [`docs/prototipos/index.html`](docs/prototipos/index.html) e utilizam integralmente os tokens de [`docs/prototipos/assets/tokens.css`](docs/prototipos/assets/tokens.css) e [`docs/prototipos/assets/tema.js`](docs/prototipos/assets/tema.js). Para validar todas as páginas em `360 px`, `375 px` e `1280 px` nos temas claro e escuro:

```bash
python docs/prototipos/validar_prototipos.py
```

### 8.2 Checklist de aceite para revisão de PRs e telas (Fase 2 e Marcos 0–4)

- [ ] **Paridade de tokens (`CSS-09`, `CSS-12`):** zero cores hexadecimais hardcoded em `apps/web/app` ou `apps/web/components` (exceto ícones/ativos SVG); 100% das cores vindas dos tokens de `app/globals.css`.
- [ ] **Contraste WCAG 2.2 AA (`D-35`, `RNF-INT-01`):** zero violações `@axe-core/playwright` (`wcag2a`, `wcag2aa`, `wcag21a`, `wcag21aa`, `wcag22aa`) em tema claro e tema escuro; laranja como texto sempre em `text-primary-text`; texto de aviso sempre em `text-warning`; inputs no claro sobre `bg-card`.
- [ ] **Foco e teclado (`CSS-14`, `RNF-INT-01`):** todos os fluxos críticos concluídos apenas com `Tab`/`Shift+Tab`/`Enter`/`Space`/`Esc`, com anel bicolor de `2 px` sempre visível e zero `outline-none` sem substituto.
- [ ] **Ergonomia mobile (`RNF-INT-02`, `RNF-INT-03`, `CSS-03`):** zero rolagem horizontal global em `360 px`, `375 px` e `1280 px`; todos os alvos interativos em mobile medindo `≥ 48 × 48 px` (`tap`) com separação `≥ 8 px` (`gap-2`).
- [ ] **Tipografia e formatação (`RNF-ADQ-05`, `RNF-ADQ-06`, `CSS-13`):** `DM Sans` via `next/font`, `.num` em todos os preços BRL/parcelas/Frete/contadores, `.code` em códigos técnicos, datas exibidas em `America/Sao_Paulo`.
- [ ] **Sem padrões enganosos (`D-07`, `D-13`, `RNF-INT-08`–`15`):** preço à vista em destaque, parcelamento `12x` sem juros (mínimo `R$ 50,00`), sem desconto fictício no PIX, PDP sem abas horizontais, Frete por CEP antes do login, consentimento de marketing desmarcado, cancelamento em até 2 cliques, paginação explícita sem rolagem infinita.
- [ ] **`shadcn/ui` sobre Base UI (`STACK-02`, `DEC-11`, `DEC-12`):** `components/ui/` preservando `@base-ui/react` e a API pública; `.root { isolation: isolate; }` e `body { position: relative; }` ativos; vitrine interna em `/design-system` com `robots: { index: false }`.
- [ ] **Movimento e desempenho (`CSS-15`, `RNF-DES-01`, `RNF-DES-07`):** apenas `transform`/`opacity` abaixo de `220 ms`, `prefers-reduced-motion` ativo, imagens WebP com `width`/`height` explícitos (`LCP ≤ 2,5 s`, CLS = 0).
- [ ] **Quatro estados e tempo real (`API-09`–`11`, `RNF-INT-07`, `RNF-INT-11`):** `loading.tsx`, `EstadoVazio` e `error.tsx` (com `retry()`) em toda rota com dados; atualizações SSE e cópia PIX anunciadas em `aria-live="polite"`; contador PIX calibrado pelo `expiraEm` da API.
- [ ] **Glossário (`GLOSSARY.md`):** zero termos proibidos da coluna *Evitar* em rótulos, títulos e mensagens de erro.
