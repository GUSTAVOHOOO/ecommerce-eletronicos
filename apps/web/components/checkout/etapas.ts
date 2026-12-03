import { z } from 'zod';
export const ETAPAS_CHECKOUT = [
  { id: 'identificacao', numero: 1, rotulo: 'Identificação' },
  { id: 'endereco', numero: 2, rotulo: 'Endereço' },
  { id: 'pagamento', numero: 3, rotulo: 'Pagamento' },
  { id: 'revisao', numero: 4, rotulo: 'Revisão' },
] as const;
export type EtapaCheckout = (typeof ETAPAS_CHECKOUT)[number]['id'];
export const etapaCheckoutSchema = z.enum(['identificacao', 'endereco', 'pagamento', 'revisao']);
export function normalizarEtapaCheckout(valor: string | string[] | null | undefined): EtapaCheckout {
  const parsed = etapaCheckoutSchema.safeParse(Array.isArray(valor) ? valor[0] : valor);
  return parsed.success ? parsed.data : 'identificacao';
}
