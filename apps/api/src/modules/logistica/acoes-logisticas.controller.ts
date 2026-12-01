import { Body, Controller, HttpCode, Inject, Param, Post } from '@nestjs/common';
import { z } from 'zod';
import { Papeis, SessaoAtual, type SessaoAutenticada } from '../../common/auth/acesso.js';
import { validarEntrada } from '../auth/validar-entrada.js';
import { AcoesLogisticasService } from './acoes-logisticas.service.js';

/** RegistrarOcorrenciaEntrada; o trim faz descrição só de espaços cair no mínimo (UC-LOG-02 3a). */
const ocorrenciaSchema = z.strictObject({
  tipo: z.enum(['ESTOQUE_DIVERGENTE', 'AVARIA', 'ENDERECO_INVALIDO']),
  descricao: z.string().trim().min(5).max(1000),
});
/** ExpedirPedidoEntrada: Transportadora da lista fixa (RN-LOG-01, D-18) e rastreio de 3 a 50 caracteres. */
const expedicaoSchema = z.strictObject({
  transportadora: z.enum(['CORREIOS', 'JADLOG', 'LOGGI', 'ENTREGA_PROPRIA']),
  codigoRastreio: z.string().trim().min(3).max(50),
});

@Controller('operacao/pedidos')
export class AcoesLogisticasController {
  constructor(@Inject(AcoesLogisticasService) private readonly service: AcoesLogisticasService) {}

  @Post(':pedidoId/separacao')
  @HttpCode(200)
  @Papeis('OPERADOR_LOGISTICO')
  async iniciarSeparacao(@SessaoAtual() sessao: SessaoAutenticada, @Param('pedidoId') pedidoId: string) {
    return this.service.iniciarSeparacao(sessao.usuarioId, pedidoId);
  }

  @Post(':pedidoId/ocorrencias')
  @Papeis('OPERADOR_LOGISTICO')
  async registrarOcorrencia(
    @SessaoAtual() sessao: SessaoAutenticada,
    @Param('pedidoId') pedidoId: string,
    @Body() corpo: unknown,
  ) {
    return this.service.registrarOcorrencia(sessao.usuarioId, pedidoId, validarEntrada(ocorrenciaSchema, corpo));
  }

  @Post(':pedidoId/expedicao')
  @HttpCode(200)
  @Papeis('OPERADOR_LOGISTICO')
  async expedir(@SessaoAtual() sessao: SessaoAutenticada, @Param('pedidoId') pedidoId: string, @Body() corpo: unknown) {
    return this.service.expedir(sessao.usuarioId, pedidoId, validarEntrada(expedicaoSchema, corpo));
  }

  @Post(':pedidoId/entrega')
  @HttpCode(200)
  @Papeis('OPERADOR_LOGISTICO')
  async confirmarEntrega(@SessaoAtual() sessao: SessaoAutenticada, @Param('pedidoId') pedidoId: string) {
    return this.service.confirmarEntrega(sessao.usuarioId, pedidoId);
  }
}
