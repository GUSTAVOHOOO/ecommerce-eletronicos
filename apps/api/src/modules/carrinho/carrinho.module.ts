import { Module } from '@nestjs/common';
import { CarrinhoController } from './carrinho.controller.js';
import { CarrinhoService } from './carrinho.service.js';
import { LimpezaCarrinhosJob } from './limpeza-carrinhos.job.js';

@Module({
  controllers: [CarrinhoController],
  providers: [CarrinhoService, LimpezaCarrinhosJob],
  exports: [CarrinhoService],
})
export class CarrinhoModule {}
