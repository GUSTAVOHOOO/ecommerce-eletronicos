import { z } from 'zod';

export const perfilContaSchema = z.object({
  nome: z.string().trim().min(2, 'Informe um nome com ao menos 2 caracteres.').max(120, 'O nome deve ter no máximo 120 caracteres.'),
  telefone: z
    .string()
    .trim()
    .transform((valor) => valor.replace(/[\s()-]/g, ''))
    .pipe(z.string().regex(/^[0-9]{10,11}$/, 'Informe um telefone válido com DDD (10 ou 11 dígitos).')),
});

const msgSenha = 'A nova senha deve ter entre 8 e 64 caracteres.';
export const alterarSenhaSchema = z.object({
  senhaAtual: z.string().min(1, 'Informe sua senha atual.').max(64, 'A senha atual deve ter no máximo 64 caracteres.'),
  novaSenha: z.string().transform((v) => v.normalize('NFC')).pipe(z.string().min(8, msgSenha).max(64, msgSenha)),
  confirmacao: z.string().min(1, 'Confirme a nova senha.'),
}).refine((d) => d.novaSenha === d.confirmacao.normalize('NFC'), { path: ['confirmacao'], message: 'As senhas não coincidem.' });
