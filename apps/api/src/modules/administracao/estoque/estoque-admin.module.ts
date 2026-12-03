import { Module } from '@nestjs/common';
import { EstoqueAdminController } from './estoque-admin.controller.js';
import { EstoqueAdminService } from './estoque-admin.service.js';

@Module({ controllers: [EstoqueAdminController], providers: [EstoqueAdminService] })
export class EstoqueAdminModule {}
