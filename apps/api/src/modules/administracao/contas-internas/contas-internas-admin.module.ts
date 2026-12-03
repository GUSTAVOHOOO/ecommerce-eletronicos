import { Module } from '@nestjs/common';
import { AuthModule } from '../../auth/auth.module.js';
import { ContasInternasAdminController } from './contas-internas-admin.controller.js';
import { ContasInternasAdminService } from './contas-internas-admin.service.js';

/** Contas internas (UC-ADM-07). Usa `DataSource`: só no `AppModule`, via `AdministracaoModule`. */
@Module({
  imports: [AuthModule],
  controllers: [ContasInternasAdminController],
  providers: [ContasInternasAdminService],
})
export class ContasInternasAdminModule {}
