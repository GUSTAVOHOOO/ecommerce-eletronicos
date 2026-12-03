import { Module } from '@nestjs/common';
import { CatalogoModule } from '../../catalogo/catalogo.module.js';
import { ImagensAdminController } from './imagens-admin.controller.js';
import { ImagensAdminService } from './imagens-admin.service.js';

/** Reusa o `ArmazenamentoImagens` (WebP, sem EXIF, nome UUID no STORAGE_DIR) exportado pelo Catálogo. */
@Module({ imports: [CatalogoModule], controllers: [ImagensAdminController], providers: [ImagensAdminService] })
export class ImagensAdminModule {}
