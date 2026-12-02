import { Body, Controller, Delete, Get, HttpCode, Inject, Param, Patch, Post } from '@nestjs/common';
import { z } from 'zod';
import { Papeis } from '../../../common/auth/acesso.js';
import { validarEntrada } from '../../auth/validar-entrada.js';
import { CategoriasAdminService } from './categorias-admin.service.js';

const nome = z.string().trim().min(2).max(80);
const ordem = z.number().int().min(0);
const idSchema = z.uuid();
const criarSchema = z.strictObject({ nome, categoriaPaiId: z.uuid().nullish(), ordem: ordem.optional() });
const atualizarSchema = z
  .strictObject({ nome: nome.optional(), ordem: ordem.optional() })
  .refine((e) => Object.keys(e).length > 0, 'Informe nome e/ou ordem.');

/** UC-ADM-01: Categorias no painel. */
@Controller('admin/categorias')
@Papeis('ADMINISTRADOR')
export class CategoriasAdminController {
  constructor(@Inject(CategoriasAdminService) private readonly service: CategoriasAdminService) {}

  @Get()
  listar() {
    return this.service.listar();
  }

  @Post()
  criar(@Body() corpo: unknown) {
    return this.service.criar(validarEntrada(criarSchema, corpo));
  }

  @Patch(':categoriaId')
  atualizar(@Param('categoriaId') id: string, @Body() corpo: unknown) {
    return this.service.atualizar(validarEntrada(idSchema, id), validarEntrada(atualizarSchema, corpo));
  }

  @Delete(':categoriaId')
  @HttpCode(204)
  excluir(@Param('categoriaId') id: string) {
    return this.service.excluir(validarEntrada(idSchema, id));
  }
}
