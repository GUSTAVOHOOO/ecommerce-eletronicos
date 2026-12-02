import { Module } from '@nestjs/common';
import { PainelAdminController } from './painel-admin.controller.js';
import { PainelAdminService } from './painel-admin.service.js';

/** Painel (UC-ADM-11). Usa `DataSource`: só no `AppModule`, via `AdministracaoModule`. */
@Module({ controllers: [PainelAdminController], providers: [PainelAdminService] })
export class PainelAdminModule {}
