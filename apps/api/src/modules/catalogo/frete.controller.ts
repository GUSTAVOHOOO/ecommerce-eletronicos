import { Body, Controller, HttpCode, Inject, Post } from '@nestjs/common';
import { z } from 'zod';
import { Publico } from '../../common/auth/acesso.js';
import { validarEntrada } from '../auth/validar-entrada.js';
import { FreteService } from './frete.service.js';

const entradaSchema = z.strictObject({
  cep: z.string().regex(/^[0-9]{8}$/),
  itens: z
    .array(z.strictObject({ produtoId: z.uuid(), quantidade: z.number().int().min(1).max(50) }))
    .min(1)
    .max(50),
  cupomCodigo: z.string().min(1).max(50).optional(),
});

@Publico()
@Controller('frete')
export class FreteController {
  constructor(@Inject(FreteService) private readonly frete: FreteService) {}

  @Post('calcular')
  @HttpCode(200)
  calcular(@Body() entrada: unknown) {
    return this.frete.calcular(validarEntrada(entradaSchema, entrada));
  }
}
