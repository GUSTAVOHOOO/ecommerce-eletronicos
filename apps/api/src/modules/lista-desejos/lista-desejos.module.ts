import { Module } from '@nestjs/common';
import { ListaDesejosController } from './lista-desejos.controller.js';
import { ListaDesejosService } from './lista-desejos.service.js';

/** Lista de Desejos (UC-CAR-02). Usa `DataSource`: fica no `AppModule`, nunca no `AppCoreModule`. */
@Module({ controllers: [ListaDesejosController], providers: [ListaDesejosService] })
export class ListaDesejosModule {}
