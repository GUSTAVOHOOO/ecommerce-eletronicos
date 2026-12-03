import { z } from 'zod';
import { retornoSeguro } from '@/lib/retorno';
import type { PapelConta } from '@/lib/schemas/conta';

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

export function cpfValido(valor: string): boolean {
  const d = valor.replace(/\D/g, '');
  if (!/^\d{11}$/.test(d) || /^(\d)\1{10}$/.test(d)) return false;
  return [9, 10].every((pos) => {
    let soma = 0;
    for (let i = 0; i < pos; i++) soma += Number(d[i]) * (pos + 1 - i);
    return ((soma * 10) % 11) % 10 === Number(d[pos]);
  });
}

const msgSenha = 'A senha deve ter entre 8 e 64 caracteres.';
export const cadastroSchema = z.object({
  nome: z.string().trim().min(2, 'Informe seu nome completo.').max(120, 'Máximo de 120 caracteres.'),
  cpf: z.string().transform((v) => v.replace(/\D/g, '')).refine(cpfValido, 'Informe um CPF válido.'),
  email: z.string().trim().max(254, 'Informe um e-mail válido.').pipe(z.email('Informe um e-mail válido.')),
  telefone: z.string().transform((v) => v.replace(/\D/g, '')).refine((v) => /^\d{10,11}$/.test(v), 'Informe um telefone com DDD (10 ou 11 dígitos).'),
  senha: z.string().transform((v) => v.normalize('NFC')).pipe(z.string().min(8, msgSenha).max(64, msgSenha)),
  consentimentoMarketing: z.boolean().default(false),
});

const DESTINO_PADRAO_PAPEL: Record<PapelConta, string> = {
  CLIENTE: '/conta',
  ADMINISTRADOR: '/admin',
  OPERADOR_LOGISTICO: '/operacao/pedidos',
};

const ROTAS_BLOQUEADAS_RETORNO = new Set([
  '/login',
  '/cadastro',
  '/sessao-expirada',
  '/trocar-senha-obrigatoria',
]);

const PREFIXOS_AREA_CLIENTE = [
  '/pedidos',
  '/enderecos',
  '/lista-desejos',
  '/avaliacoes',
  '/notificacoes',
  '/checkout',
  '/carrinho',
] as const;

export function destinoPadraoPorPapel(papel: PapelConta = 'CLIENTE'): string {
  return DESTINO_PADRAO_PAPEL[papel] ?? '/conta';
}

function correspondePrefixo(caminho: string, prefixo: string): boolean {
  return caminho === prefixo || caminho.startsWith(`${prefixo}/`);
}

function ehAreaDeOutroPapel(caminho: string, papel: PapelConta): boolean {
  if (papel === 'CLIENTE') return false;
  if (PREFIXOS_AREA_CLIENTE.some((prefixo) => correspondePrefixo(caminho, prefixo))) return true;
  if (papel === 'ADMINISTRADOR') return correspondePrefixo(caminho, '/operacao');
  return correspondePrefixo(caminho, '/admin');
}

export function destinoAutenticado(valor?: string | null, papel: PapelConta = 'CLIENTE'): string {
  const padrao = destinoPadraoPorPapel(papel);
  const destino = retornoSeguro(valor, padrao);
  let caminho = (destino.split(/[?#]/, 1)[0] ?? '').replace(/\/+$/, '') || '/';
  for (let i = 0; i < 8 && /%[\da-f]{2}/i.test(caminho); i++) {
    try {
      const decodificado = decodeURIComponent(caminho);
      if (decodificado === caminho) break;
      caminho = decodificado;
    } catch {
      return padrao;
    }
  }
  caminho = (caminho.replace(/\/+$/, '') || '/').toLowerCase();
  if (ROTAS_BLOQUEADAS_RETORNO.has(caminho) || ehAreaDeOutroPapel(caminho, papel)) {
    return padrao;
  }
  return destino;
}

export const solicitarRecuperacaoSchema = z.object({
  email: z.string().trim().max(254, 'Informe um e-mail válido.').pipe(z.email('Informe um e-mail válido.')),
});
export const redefinirSenhaSchema = z.object({
  token: z.string().trim().min(16, 'Este link expirou ou é inválido.').max(256, 'Este link expirou ou é inválido.'),
  novaSenha: z.string().transform((v) => v.normalize('NFC')).pipe(z.string().min(8, msgSenha).max(64, msgSenha)),
  confirmacao: z.string().min(1, 'Confirme a nova senha.'),
}).refine((d) => d.novaSenha === d.confirmacao, { path: ['confirmacao'], message: 'As senhas não coincidem.' });
export const verificarEmailSchema = z.object({ token: z.string().trim().min(16, 'Informe um código de verificação válido.').max(256, 'Informe um código de verificação válido.') });
