import { Module } from '@nestjs/common';
import { CategoriasController } from './categorias.controller.js';
import { CategoriasService } from './categorias.service.js';

/**
 * Módulo de Catálogo (D-68 — implementado no Marco 1).
 * Responsável por Categorias, Produtos, Especificações, imagens WebP, busca
 * full-text + `pg_trgm`, Comparador e cálculo público de Frete.
 */
@Module({
  controllers: [CategoriasController],
  providers: [CategoriasService],
})
export class CatalogoModule {}
