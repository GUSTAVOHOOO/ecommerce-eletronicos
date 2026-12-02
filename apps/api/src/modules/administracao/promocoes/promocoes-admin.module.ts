import { Module } from '@nestjs/common';
import { PromocoesAdminController } from './promocoes-admin.controller.js';
import { PromocoesAdminService } from './promocoes-admin.service.js';

@Module({ controllers: [PromocoesAdminController], providers: [PromocoesAdminService] })
export class PromocoesAdminModule {}
