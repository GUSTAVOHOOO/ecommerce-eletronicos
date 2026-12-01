import { z } from 'zod';

export const TIPOS_OCORRENCIA = ['ESTOQUE_DIVERGENTE', 'AVARIA', 'ENDERECO_INVALIDO'] as const;
export type TipoOcorrencia = (typeof TIPOS_OCORRENCIA)[number];
export const DESCRICAO_OCORRENCIA_MIN = 5, DESCRICAO_OCORRENCIA_MAX = 1000;
export const ROTULO_TIPO_OCORRENCIA: Record<TipoOcorrencia, string> = { ESTOQUE_DIVERGENTE: 'Estoque divergente', AVARIA: 'Avaria', ENDERECO_INVALIDO: 'Endereço inválido' };
export const ROTULO_RESOLUCAO_OCORRENCIA = { SEPARACAO_LIBERADA: 'Separação liberada', PEDIDO_CANCELADO: 'Pedido cancelado' } as const;
export const registrarOcorrenciaSchema = z.object({
  tipo: z.string({ error: 'Selecione o tipo da ocorrência.' }).pipe(z.enum(TIPOS_OCORRENCIA, { error: 'Selecione o tipo da ocorrência.' })),
  descricao: z.string({ error: 'Descreva o problema encontrado.' }).trim().min(DESCRICAO_OCORRENCIA_MIN, 'Descreva o problema com pelo menos 5 caracteres.').max(DESCRICAO_OCORRENCIA_MAX, 'A descrição deve ter no máximo 1.000 caracteres.'),
});
export type RegistrarOcorrenciaForm = z.input<typeof registrarOcorrenciaSchema>;
export type RegistrarOcorrenciaDados = z.output<typeof registrarOcorrenciaSchema>;
