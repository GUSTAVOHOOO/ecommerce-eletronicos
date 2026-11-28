import { z } from 'zod';
import { retornoSeguro } from '@/lib/retorno';

export const loginSchema = z.object({
  email: z
    .string()
    .trim()
    .max(254, 'Informe um e-mail válido.')
    .pipe(z.email('Informe um e-mail válido.')),
  senha: z
    .string()
    .min(1, 'Informe sua senha.')
    .max(64, 'A senha deve ter no máximo 64 caracteres.'),
});
export const trocaSenhaSchema = z
  .object({
    novaSenha: z
      .string()
      .min(12, 'A nova senha deve ter entre 12 e 64 caracteres.')
      .max(64, 'A nova senha deve ter entre 12 e 64 caracteres.'),
    confirmacao: z.string().min(1, 'Confirme a nova senha.'),
  })
  .refine((dados) => dados.novaSenha === dados.confirmacao, {
    path: ['confirmacao'],
    message: 'As senhas não coincidem.',
  });

export function destinoAutenticado(valor?: string | null): string {
  const destino = retornoSeguro(valor, '/conta');
  let caminho = (destino.split(/[?#]/, 1)[0] ?? '').replace(/\/+$/, '') || '/';
  for (let i = 0; i < 8 && /%[\da-f]{2}/i.test(caminho); i++) {
    try {
      const decodificado = decodeURIComponent(caminho);
      if (decodificado === caminho) break;
      caminho = decodificado;
    } catch {
      return '/conta';
    }
  }
  caminho = caminho.replace(/\/+$/, '') || '/';
  return ['/login', '/sessao-expirada', '/trocar-senha-obrigatoria'].includes(caminho)
    ? '/conta'
    : destino;
}
