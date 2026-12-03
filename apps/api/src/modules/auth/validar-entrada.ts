import { z, type ZodType } from 'zod';
import { ProblemaException } from '../../common/errors/problema.exception.js';

z.config(z.locales.ptBR());

export function validarEntrada<T>(schema: ZodType<T>, entrada: unknown): T {
  const resultado = schema.safeParse(entrada);
  if (!resultado.success) {
    throw new ProblemaException({
      status: 400,
      codigo: 'VALIDACAO_ENTRADA',
      title: 'Dados de entrada inválidos',
      detail: 'Verifique os campos informados e corrija os erros apontados.',
      erros: resultado.error.issues.map((item) => ({
        campo: item.path.join('.'),
        ponteiro: `/${item.path
          .map(String)
          .map((s) => s.replace(/~/g, '~0').replace(/\//g, '~1'))
          .join('/')}`,
        mensagem: item.message,
      })),
    });
  }
  return resultado.data;
}
