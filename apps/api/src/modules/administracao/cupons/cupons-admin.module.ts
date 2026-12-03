import { Module } from '@nestjs/common';
import { CuponsAdminController } from './cupons-admin.controller.js';
import { CuponsAdminService } from './cupons-admin.service.js';

@Module({ controllers: [CuponsAdminController], providers: [CuponsAdminService] })
export class CuponsAdminModule {}
