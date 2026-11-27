import { Module } from '@nestjs/common';

/**
 * Módulo de Integrações externas (D-68 — implementado no Marco 1).
 * Responsável pelo envio de e-mail via SMTP/Mailpit (verificação e recuperação)
 * e consulta de CEP via ViaCEP com timeout rígido e fallback manual.
 */
@Module({})
export class IntegracoesModule {}
