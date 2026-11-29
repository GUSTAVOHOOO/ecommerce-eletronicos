import { senhaNormalizada } from '@/lib/senha';
import { z } from 'zod';

const texto = (nome: string, max: number, min = 1) =>
  z
    .string()
    .trim()
    .min(min, `Informe ${nome}.`)
    .max(max, `${nome} deve ter no máximo ${max} caracteres.`);
export const contaSchema = z.object({
  nome: texto('o nome', 120, 2),
  telefone: z.string().regex(/^(?:[0-9]{10,11})?$/, 'Informe um telefone com DDD e 10 ou 11 dígitos.'),
  consentimentoMarketing: z.boolean(),
});
export const senhaSchema = (min: number) =>
  z
    .object({
      senhaAtual: senhaNormalizada(
        1,
        'Informe a senha atual.',
        'A senha atual deve ter at\u00e9 64 caracteres.',
      ),
      novaSenha: senhaNormalizada(
        min,
        `A nova senha deve ter entre ${min} e 64 caracteres.`,
        'A nova senha deve ter at\u00e9 64 caracteres.',
      ),
      confirmacao: z.string().min(1, 'Confirme a nova senha.'),
    })
    .refine((v) => v.novaSenha === v.confirmacao.normalize('NFC'), {
      path: ['confirmacao'],
      message: 'As senhas não coincidem.',
    });
export const ufSchema = z.enum([
  'AC',
  'AL',
  'AP',
  'AM',
  'BA',
  'CE',
  'DF',
  'ES',
  'GO',
  'MA',
  'MT',
  'MS',
  'MG',
  'PA',
  'PB',
  'PR',
  'PE',
  'PI',
  'RJ',
  'RN',
  'RS',
  'RO',
  'RR',
  'SC',
  'SP',
  'SE',
  'TO',
]);
export const cepSchema = z.string().regex(/^[0-9]{8}$/, 'Informe um CEP com 8 dígitos.');
export const enderecoSchema = z.object({
  apelido: texto('o apelido', 40),
  destinatario: texto('o destinatário', 120, 2),
  cep: cepSchema,
  logradouro: texto('o logradouro', 200),
  numero: texto('o número', 20),
  complemento: z.string().trim().max(100),
  bairro: texto('o bairro', 100),
  cidade: texto('a cidade', 100),
  uf: ufSchema,
  padrao: z.boolean(),
});
export const enderecoSaidaSchema = enderecoSchema.extend({
  id: z.uuid(),
  complemento: z.string().nullable(),
  regiaoFreteDigito: z.string().regex(/^[0-9]$/),
});
export const listaEnderecosSchema = z.object({ itens: z.array(enderecoSaidaSchema).max(5) });
export const consultaCepSchema = z.object({
  cep: cepSchema,
  logradouro: z.string(),
  bairro: z.string(),
  cidade: z.string(),
  uf: ufSchema,
  regiaoFreteDigito: z.string().regex(/^[0-9]$/),
});
export type Endereco = z.infer<typeof enderecoSaidaSchema>;
export type DadosEndereco = z.input<typeof enderecoSchema>;
