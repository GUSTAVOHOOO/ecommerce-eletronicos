import {
  Body,
  Controller,
  Delete,
  Get,
  Headers,
  HttpCode,
  Inject,
  Param,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { z } from 'zod';
import {
  ClienteOuVisitante,
  Papeis,
  SessaoAtual,
  type SessaoAutenticada,
} from '../../common/auth/acesso.js';
import { LimiteTaxa } from '../../common/rate-limit/limite-taxa.decorator.js';
import { validarEntrada } from '../auth/validar-entrada.js';
import { CarrinhoService } from './carrinho.service.js';

const tokenSchema = z.string().min(16).max(128);
const idSchema = z.uuid();
const quantidade = z.number().int().min(1).max(2147483647);
const adicionar = z.strictObject({ produtoId: idSchema, quantidade });
const atualizar = z.strictObject({ quantidade });
const consulta = z.strictObject({
  cep: z
    .string()
    .regex(/^[0-9]{8}$/)
    .optional(),
  cupomCodigo: z.string().max(50).optional(),
});

@Controller('carrinho')
export class CarrinhoController {
  constructor(@Inject(CarrinhoService) private readonly carrinho: CarrinhoService) {}
  private token(token: string | undefined, sessao?: SessaoAutenticada) {
    return sessao || token === undefined ? undefined : validarEntrada(tokenSchema, token);
  }
  @Get()
  @ClienteOuVisitante()
  @LimiteTaxa('CUPOM_QUERY')
  obter(
    @SessaoAtual() sessao: SessaoAutenticada | undefined,
    @Headers('x-carrinho-id') token: string | undefined,
    @Query() query: unknown,
  ) {
    return this.carrinho.obter(
      sessao?.usuarioId,
      this.token(token, sessao),
      validarEntrada(consulta, query),
    );
  }
  @Post('itens')
  @HttpCode(200)
  @ClienteOuVisitante()
  adicionar(
    @SessaoAtual() sessao: SessaoAutenticada | undefined,
    @Headers('x-carrinho-id') token: string | undefined,
    @Body() body: unknown,
  ) {
    return this.carrinho.adicionar(
      sessao?.usuarioId,
      this.token(token, sessao),
      validarEntrada(adicionar, body),
    );
  }
  @Patch('itens/:produtoId')
  @ClienteOuVisitante()
  atualizar(
    @SessaoAtual() sessao: SessaoAutenticada | undefined,
    @Headers('x-carrinho-id') token: string | undefined,
    @Param('produtoId') id: string,
    @Body() body: unknown,
  ) {
    return this.carrinho.atualizar(
      sessao?.usuarioId,
      this.token(token, sessao),
      validarEntrada(idSchema, id),
      validarEntrada(atualizar, body).quantidade,
    );
  }
  @Delete('itens/:produtoId')
  @ClienteOuVisitante()
  remover(
    @SessaoAtual() sessao: SessaoAutenticada | undefined,
    @Headers('x-carrinho-id') token: string | undefined,
    @Param('produtoId') id: string,
  ) {
    return this.carrinho.remover(
      sessao?.usuarioId,
      this.token(token, sessao),
      validarEntrada(idSchema, id),
    );
  }
  @Post('uniao')
  @HttpCode(200)
  @Papeis('CLIENTE')
  unir(@SessaoAtual() sessao: SessaoAutenticada, @Headers('x-carrinho-id') token: string | undefined) {
    return this.carrinho.unir(sessao.usuarioId, validarEntrada(tokenSchema, token));
  }
}
