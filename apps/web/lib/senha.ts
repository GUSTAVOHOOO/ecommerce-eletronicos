import { z } from 'zod';

export function senhaNormalizada(minimo: number, mensagemMin: string, mensagemMax = mensagemMin) {
  return z
    .string()
    .transform((senha) => senha.normalize('NFC'))
    .superRefine((senha, ctx) => {
      const tamanho = [...senha].length;
      if (tamanho < minimo) ctx.addIssue({ code: 'custom', message: mensagemMin });
      if (tamanho > 64) ctx.addIssue({ code: 'custom', message: mensagemMax });
    });
}
