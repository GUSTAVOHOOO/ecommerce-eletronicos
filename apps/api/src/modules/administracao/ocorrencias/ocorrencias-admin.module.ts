import { Module } from '@nestjs/common';
import { PagamentosModule } from '../../pagamentos/pagamentos.module.js';
import { OcorrenciasAdminController } from './ocorrencias-admin.controller.js';
import { OcorrenciasAdminService } from './ocorrencias-admin.service.js';

/** Ocorrências (UC-ADM-09). Usa `DataSource`: só no `AppModule`, via `AdministracaoModule`. */
@Module({
  imports: [PagamentosModule],
  controllers: [OcorrenciasAdminController],
  providers: [OcorrenciasAdminService],
})
export class OcorrenciasAdminModule {}
