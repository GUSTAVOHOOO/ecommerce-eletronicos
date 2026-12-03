import { Module } from '@nestjs/common';
import { PedidosModule } from '../../pedidos/pedidos.module.js';
import { PedidosAdminController } from './pedidos-admin.controller.js';
import { PedidosAdminService } from './pedidos-admin.service.js';

/** Consulta de Pedidos (UC-ADM-08). Usa `DataSource`: só no `AppModule`, via `AdministracaoModule`. */
@Module({ imports: [PedidosModule], controllers: [PedidosAdminController], providers: [PedidosAdminService] })
export class PedidosAdminModule {}
