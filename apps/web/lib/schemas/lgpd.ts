import { z } from 'zod';

const senhaAtual = z.string().min(1, 'Informe sua senha atual.').max(64, 'A senha atual deve ter no máximo 64 caracteres.');
const MSG_ACEITE = 'Confirme ciência sobre a anonimização e a retenção fiscal de pedidos por 5 anos.';
export const consentimentoMarketingSchema = z.object({ consentimentoMarketing: z.boolean() });
export const exportarDadosSchema = z.object({ senhaAtual });
export const excluirContaSchema = z.object({ senhaAtual, confirmacao: z.boolean({ error: MSG_ACEITE }).pipe(z.literal(true, { error: MSG_ACEITE })) });
export const pedidoPendenteExclusaoSchema = z.object({ id: z.string(), numero: z.number(), status: z.string() });
export const exportacaoDadosSaidaSchema = z.object({ id: z.string().min(1), criadoEm: z.string().min(1), reutilizada: z.boolean(), dados: z.record(z.string(), z.unknown()) });
export type PedidoPendenteExclusao = z.infer<typeof pedidoPendenteExclusaoSchema>;
export type ExportacaoDadosSaida = z.infer<typeof exportacaoDadosSaidaSchema>;
