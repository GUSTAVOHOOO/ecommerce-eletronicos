import { z } from 'zod';

const centavos = z.number().int().min(1).nullable().optional();
const instante = z.iso.datetime({ offset: true });
const campos = {
  codigo: z.string().min(2).max(50).regex(/^[A-Za-z0-9_-]+$/),
  tipo: z.enum(['VALOR_FIXO', 'PERCENTUAL']),
  valorCentavos: centavos,
  percentual: z.number().int().min(1).max(100).nullable().optional(),
  tetoDescontoCentavos: centavos,
  validoDe: instante,
  validoAte: instante,
  limiteUsos: z.number().int().min(1).max(2_147_483_647).nullable().optional(),
  valorMinimoPedidoCentavos: centavos,
  umUsoPorCliente: z.boolean(),
  acumulaComPromocao: z.boolean(),
};
const estrito = z.strictObject(campos);

type Regras = Pick<z.output<typeof estrito>, 'tipo' | 'valorCentavos' | 'percentual' | 'tetoDescontoCentavos' | 'validoDe' | 'validoAte'>;

/** RN-PRC-04/05 e UC-ADM-05 3b: o que o ck_cupons_valor e o ck_cupons_validade exigem, apontando o campo. */
function coerencia(c: Regras, ctx: z.RefinementCtx): void {
  const erro = (campo: keyof Regras, message: string) => ctx.addIssue({ code: 'custom', path: [campo], message });
  const fixo = c.tipo === 'VALOR_FIXO';
  const [obrigatorio, proibido] = fixo ? (['valorCentavos', 'percentual'] as const) : (['percentual', 'valorCentavos'] as const);
  if (c[obrigatorio] == null) erro(obrigatorio, 'Campo obrigatório para o tipo do Cupom.');
  if (c[proibido] != null) erro(proibido, 'Campo não se aplica ao tipo do Cupom.');
  if (fixo && c.tetoDescontoCentavos != null) erro('tetoDescontoCentavos', 'O teto só vale para Cupom percentual.');
  if (Date.parse(c.validoAte) <= Date.parse(c.validoDe)) erro('validoAte', 'O fim da validade precisa ser depois do início.');
}

export const criarSchema = estrito.superRefine(coerencia);
/** Para o Cupom já combinado com a alteração. */
export const coerenteSchema = z.custom<Regras>().superRefine(coerencia);
export const atualizarSchema = estrito
  .extend({ ativo: z.boolean() })
  .partial()
  .refine((e) => Object.keys(e).length > 0, 'Informe ao menos um campo.');

const inteiro = z.string().regex(/^[1-9]\d*$/).transform(Number);
const pagina = {
  page: inteiro.pipe(z.number().int().max(Number.MAX_SAFE_INTEGER / 50)).default(1),
  size: inteiro.pipe(z.number().int().min(1).max(50)).default(20),
};
export const usosSchema = z.strictObject(pagina);
const booleano = z.enum(['true', 'false']).transform((v) => v === 'true');
export const listaSchema = z.strictObject({ busca: z.string().trim().max(50).optional(), ativo: booleano.optional(), ...pagina });

export type CriarCupom = z.output<typeof criarSchema>;
export type AtualizarCupom = z.output<typeof atualizarSchema>;
export type FiltroCupons = z.output<typeof listaSchema>;
export type PaginaUsos = z.output<typeof usosSchema>;
