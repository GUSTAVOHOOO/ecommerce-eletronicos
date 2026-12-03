import { z } from 'zod';

export const LIMITE_ENDERECOS = 5;
export const UFS_BRASIL = ['AC', 'AL', 'AP', 'AM', 'BA', 'CE', 'DF', 'ES', 'GO', 'MA', 'MT', 'MS', 'MG', 'PA', 'PB', 'PR', 'PE', 'PI', 'RJ', 'RN', 'RS', 'RO', 'RR', 'SC', 'SP', 'SE', 'TO'] as const;
export const cepSchema = z.string().transform((v) => v.replace(/\D/g, '')).pipe(z.string().regex(/^[0-9]{8}$/, 'Informe um CEP válido com 8 dígitos.'));
export const consultaCepSaidaSchema = z.object({ cep: z.string(), logradouro: z.string(), bairro: z.string(), cidade: z.string(), uf: z.enum(UFS_BRASIL) });
const txt = (min: number, max: number, msg: string) => z.string().trim().min(min, msg).max(max, `Máximo de ${max} caracteres.`);

export const enderecoSchema = z.object({
  apelido: txt(1, 40, 'Informe um apelido para o endereço.'), destinatario: txt(2, 120, 'Informe o nome do destinatário.'),
  cep: cepSchema, logradouro: txt(1, 200, 'Informe o logradouro.'), numero: txt(1, 20, 'Informe o número.'),
  complemento: z.string().trim().max(100, 'Máximo de 100 caracteres.').nullish().transform((v) => (v ? v : null)),
  bairro: txt(1, 100, 'Informe o bairro.'), cidade: txt(1, 100, 'Informe a cidade.'),
  uf: z.string().trim().toUpperCase().pipe(z.enum(UFS_BRASIL, { error: 'Selecione uma UF válida.' })),
  padrao: z.boolean().optional().default(false),
});

export type EnderecoEntradaForm = z.input<typeof enderecoSchema>;
export type EnderecoSaidaForm = z.output<typeof enderecoSchema>;
export type ConsultaCepDados = z.output<typeof consultaCepSaidaSchema>;
