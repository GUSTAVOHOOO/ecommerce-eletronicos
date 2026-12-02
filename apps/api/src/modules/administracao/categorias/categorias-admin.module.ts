import { Module } from '@nestjs/common';
import { CategoriasAdminController } from './categorias-admin.controller.js';
import { CategoriasAdminService } from './categorias-admin.service.js';

@Module({ controllers: [CategoriasAdminController], providers: [CategoriasAdminService] })
export class CategoriasAdminModule {}
