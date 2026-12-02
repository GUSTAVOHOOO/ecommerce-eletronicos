import { Module } from '@nestjs/common';
import { AvaliacoesAdminController } from './avaliacoes-admin.controller.js';
import { AvaliacoesAdminService } from './avaliacoes-admin.service.js';

/** Moderação de Avaliações (UC-ADM-10). Usa `DataSource`: só no `AppModule`, via `AdministracaoModule`. */
@Module({ controllers: [AvaliacoesAdminController], providers: [AvaliacoesAdminService] })
export class AvaliacoesAdminModule {}
