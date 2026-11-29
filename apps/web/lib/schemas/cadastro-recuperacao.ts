import { z } from 'zod';
const email = z
  .string()
  .trim()
  .max(254, 'Informe um e-mail válido.')
  .pipe(z.email('Informe um e-mail válido.'));
const senha = z
  .string()
  .transform((v) => v.normalize('NFC'))
  .pipe(
    z
      .string()
      .min(8, 'A senha deve ter entre 8 e 64 caracteres.')
      .max(64, 'A senha deve ter entre 8 e 64 caracteres.'),
  );
const digitos = (v: string) => v.replace(/[.()\s-]/g, '');
function cpfValido(cpf: string) {
  if (!/^\d{11}$/.test(cpf) || /^(\d)\1{10}$/.test(cpf)) return false;
  for (let n = 9; n < 11; n++) {
    let soma = 0;
    for (let i = 0; i < n; i++) soma += Number(cpf[i]) * (n + 1 - i);
    if (((soma * 10) % 11) % 10 !== Number(cpf[n])) return false;
  }
  return true;
}
export const cadastroSchema = z
  .object({
    nome: z
      .string()
      .trim()
      .min(2, 'Informe seu nome completo.')
      .max(120, 'Use até 120 caracteres.'),
    cpf: z.string().transform(digitos).refine(cpfValido, 'Informe um CPF válido.'),
    email,
    telefone: z
      .string()
      .transform(digitos)
      .refine((v) => /^\d{10,11}$/.test(v), 'Informe DDD e telefone válidos.'),
    senha,
    confirmacao: z.string(),
    consentimentoMarketing: z.boolean(),
  })
  .refine((v) => v.senha === v.confirmacao.normalize('NFC'), {
    path: ['confirmacao'],
    message: 'As senhas não coincidem.',
  });
export const emailSchema = z.object({ email });
export const tokenSchema = z
  .string()
  .min(16, 'Este link é inválido.')
  .max(256, 'Este link é inválido.');
export const redefinicaoSchema = z
  .object({ token: tokenSchema, novaSenha: senha, confirmacao: z.string() })
  .refine((v) => v.novaSenha === v.confirmacao.normalize('NFC'), {
    path: ['confirmacao'],
    message: 'As senhas não coincidem.',
  });
