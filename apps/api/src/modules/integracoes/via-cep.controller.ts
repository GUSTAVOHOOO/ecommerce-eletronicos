import { Publico } from '../../common/auth/acesso.js';
import { Controller, Get, Inject, Param } from '@nestjs/common';
import type { components } from '@loja/contrato';
import { ViaCepService } from './via-cep.service.js';

type ConsultaCepSaida = components['schemas']['ConsultaCepSaida'];

@Publico()
@Controller('cep')
export class ViaCepController {
  constructor(@Inject(ViaCepService) private readonly viaCepService: ViaCepService) {}

  @Get(':cep')
  consultar(@Param('cep') cep: string): Promise<ConsultaCepSaida> {
    return this.viaCepService.consultar(cep);
  }
}
