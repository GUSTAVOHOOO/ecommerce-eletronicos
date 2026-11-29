import { Controller, Get, Inject, Param } from '@nestjs/common';
import { Papeis, SessaoAtual, type SessaoAutenticada } from '../../common/auth/acesso.js';
import { ConsultaPedidosService } from './consulta-pedidos.service.js';

@Controller('pedidos')
export class ConsultaPedidosController {
  constructor(@Inject(ConsultaPedidosService) private readonly service: ConsultaPedidosService) {}

  @Get(':pedidoId')
  @Papeis('CLIENTE')
  detalhar(@SessaoAtual() sessao: SessaoAutenticada, @Param('pedidoId') pedidoId: string) {
    return this.service.detalhar(sessao.usuarioId, pedidoId);
  }

  @Get(':pedidoId/comprovante')
  @Papeis('CLIENTE')
  comprovante(@SessaoAtual() sessao: SessaoAutenticada, @Param('pedidoId') pedidoId: string) {
    return this.service.comprovante(sessao.usuarioId, pedidoId);
  }
}
