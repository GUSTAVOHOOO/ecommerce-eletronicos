import { Publico } from '../../common/auth/acesso.js';
import { Controller, Get, Inject } from '@nestjs/common';
import type { components } from '@loja/contrato';
import { CategoriasService } from './categorias.service.js';

type ListaCategoriasSaida = components['schemas']['ListaCategoriasSaida'];

@Publico()
@Controller('categorias')
export class CategoriasController {
  constructor(
    @Inject(CategoriasService)
    private readonly categoriasService: CategoriasService,
  ) {}

  @Get()
  listar(): Promise<ListaCategoriasSaida> {
    return this.categoriasService.listar();
  }
}
