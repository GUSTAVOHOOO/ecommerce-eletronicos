import { SetMetadata } from '@nestjs/common';

export type EscopoLimiteTaxa = 'CUPOM_QUERY' | 'CUPOM_BODY' | 'CRIAR_PEDIDO';

export const LIMITE_TAXA = 'limite-taxa:escopo';

/** Declara limite específico de taxa (D-52, RNF-SEG-14) aplicado pelo AcessoGuard. */
export const LimiteTaxa = (escopo: EscopoLimiteTaxa) => SetMetadata(LIMITE_TAXA, escopo);
