import { Module } from '@nestjs/common';
import { ViaCepController } from './via-cep.controller.js';
import { ViaCepService } from './via-cep.service.js';

/**
 * Módulo de Integrações externas (D-68 — implementado no Marco 1).
 * Responsável pelo envio de e-mail via SMTP/Mailpit (verificação e recuperação)
 * e consulta de CEP via ViaCEP com timeout rígido e fallback manual.
 */
@Module({
  controllers: [ViaCepController],
  providers: [ViaCepService],
})
export class IntegracoesModule {}
