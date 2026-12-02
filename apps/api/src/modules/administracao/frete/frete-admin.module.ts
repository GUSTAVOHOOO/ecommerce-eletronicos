import { Module } from '@nestjs/common';
import { ConfiguracoesAdminController, FreteAdminController } from './frete-admin.controller.js';
import { FreteAdminService } from './frete-admin.service.js';

@Module({ controllers: [FreteAdminController, ConfiguracoesAdminController], providers: [FreteAdminService] })
export class FreteAdminModule {}
