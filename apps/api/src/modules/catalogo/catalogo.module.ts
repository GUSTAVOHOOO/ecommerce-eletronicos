import { Module } from '@nestjs/common';
import { ArmazenamentoImagens } from './armazenamento-imagens.service.js';
import { AvaliacoesPublicasController } from './avaliacoes-publicas.controller.js';
import { AvaliacoesPublicasService } from './avaliacoes-publicas.service.js';
import { CategoriasController } from './categorias.controller.js';
import { CategoriasService } from './categorias.service.js';
import { FreteController } from './frete.controller.js';
import { FreteService } from './frete.service.js';
import { ImagensController } from './imagens.controller.js';
import { ProdutosController } from './produtos.controller.js';
import { ProdutosService } from './produtos.service.js';

/**
 * Módulo de Catálogo (D-68 — implementado no Marco 1).
 * Responsável por Categorias, Produtos, Especificações, imagens WebP, busca
 * full-text + `pg_trgm`, Comparador e cálculo público de Frete.
 */
@Module({
  controllers: [
    CategoriasController,
    ProdutosController,
    AvaliacoesPublicasController,
    ImagensController,
    FreteController,
  ],
  providers: [
    CategoriasService,
    ProdutosService,
    AvaliacoesPublicasService,
    ArmazenamentoImagens,
    FreteService,
  ],
  exports: [ArmazenamentoImagens],
})
export class CatalogoModule {}
