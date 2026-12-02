import { Module } from '@nestjs/common';
import { AvaliacoesController } from './avaliacoes.controller.js';
import { AvaliacoesService } from './avaliacoes.service.js';

/** Avaliações do Cliente (UC-COM-07): criar, listar as próprias e editar. */
@Module({ controllers: [AvaliacoesController], providers: [AvaliacoesService] })
export class AvaliacoesModule {}
