import { z } from 'zod';
import {
  cvvValido, extrairDigitosCartao, luhnValido, parseValidadeCartao, validadeCartaoNaoVencida,
} from '@/lib/cartao';

export const cartaoPagamentoSchema = z.object({
  numero: z.string().transform(extrairDigitosCartao).refine(luhnValido, 'Informe um número de cartão válido.'),
  nomeTitular: z.string().trim().min(2, 'Informe o nome impresso no cartão.').max(100, 'Máximo de 100 caracteres.'),
  validade: z
    .string()
    .trim()
    .refine((v) => parseValidadeCartao(v) !== null, 'Informe a validade no formato MM/AA.')
    .refine((v) => validadeCartaoNaoVencida(v), 'Este cartão está vencido.'),
  cvv: z.string().trim().refine(cvvValido, 'Informe o CVV com 3 ou 4 dígitos.'),
  parcelas: z.coerce
    .number()
    .int('Selecione um número inteiro de parcelas.')
    .min(1, 'Selecione ao menos 1 parcela.')
    .max(12, 'O parcelamento máximo é de 12x.'),
});

export type CartaoPagamentoEntradaForm = z.input<typeof cartaoPagamentoSchema>;
export type CartaoPagamentoForm = z.output<typeof cartaoPagamentoSchema>;
