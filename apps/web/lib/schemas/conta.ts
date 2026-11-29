import { z } from 'zod';

export const perfilContaSchema = z.object({
  nome: z.string().trim().min(2, 'Informe um nome com ao menos 2 caracteres.').max(120, 'O nome deve ter no máximo 120 caracteres.'),
  telefone: z
    .string()
    .trim()
    .transform((valor) => valor.replace(/[\s()-]/g, ''))
    .pipe(z.string().regex(/^[0-9]{10,11}$/, 'Informe um telefone válido com DDD (10 ou 11 dígitos).')),
});
