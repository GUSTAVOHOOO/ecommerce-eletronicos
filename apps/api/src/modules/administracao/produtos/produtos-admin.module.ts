import { Module } from '@nestjs/common';
import { ProdutosAdminController } from './produtos-admin.controller.js';
import { ProdutosAdminService } from './produtos-admin.service.js';

@Module({ controllers: [ProdutosAdminController], providers: [ProdutosAdminService] })
export class ProdutosAdminModule {}
