import { Body, Controller, Get, Inject, Param, Patch, Post, Query } from '@nestjs/common';
import { Papeis, SessaoAtual, type SessaoAutenticada } from '../../../common/auth/acesso.js';
import { validarEntrada } from '../../auth/validar-entrada.js';
import { atualizarSchema, criarSchema, listaSchema, usosSchema } from './cupons-admin.schemas.js';
import { CuponsAdminService } from './cupons-admin.service.js';

/** UC-ADM-05: Cupons no painel. Não há DELETE: o Cupom é desativado pelo PATCH. */
@Controller('admin/cupons')
@Papeis('ADMINISTRADOR')
export class CuponsAdminController {
  constructor(@Inject(CuponsAdminService) private readonly service: CuponsAdminService) {}

  @Get()
  listar(@Query() query: unknown) {
    return this.service.listar(validarEntrada(listaSchema, query));
  }

  @Post()
  criar(@SessaoAtual() sessao: SessaoAutenticada, @Body() corpo: unknown) {
    return this.service.criar(sessao.usuarioId, validarEntrada(criarSchema, corpo));
  }

  @Get(':cupomId')
  detalhar(@Param('cupomId') id: string) {
    return this.service.detalhar(id);
  }

  @Patch(':cupomId')
  atualizar(@Param('cupomId') id: string, @Body() corpo: unknown) {
    return this.service.atualizar(id, validarEntrada(atualizarSchema, corpo));
  }

  @Get(':cupomId/usos')
  listarUsos(@Param('cupomId') id: string, @Query() query: unknown) {
    return this.service.listarUsos(id, validarEntrada(usosSchema, query));
  }
}
