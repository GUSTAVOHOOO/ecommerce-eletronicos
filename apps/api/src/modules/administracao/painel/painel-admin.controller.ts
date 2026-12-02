import { Controller, Get, Inject } from '@nestjs/common';
import { Papeis } from '../../../common/auth/acesso.js';
import { PainelAdminService } from './painel-admin.service.js';

@Controller('admin/painel')
export class PainelAdminController {
  constructor(@Inject(PainelAdminService) private readonly service: PainelAdminService) {}

  /** UC-ADM-11 passo 2. */
  @Get()
  @Papeis('ADMINISTRADOR')
  async obter() {
    return this.service.obter();
  }
}
