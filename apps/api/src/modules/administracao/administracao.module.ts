import { Module } from '@nestjs/common';
import { AvaliacoesAdminModule } from './avaliacoes/avaliacoes-admin.module.js';
import { CategoriasAdminModule } from './categorias/categorias-admin.module.js';
import { ContasInternasAdminModule } from './contas-internas/contas-internas-admin.module.js';
import { CuponsAdminModule } from './cupons/cupons-admin.module.js';
import { EstoqueAdminModule } from './estoque/estoque-admin.module.js';
import { FreteAdminModule } from './frete/frete-admin.module.js';
import { ImagensAdminModule } from './imagens/imagens-admin.module.js';
import { OcorrenciasAdminModule } from './ocorrencias/ocorrencias-admin.module.js';
import { PainelAdminModule } from './painel/painel-admin.module.js';
import { PedidosAdminModule } from './pedidos/pedidos-admin.module.js';
import { ProdutosAdminModule } from './produtos/produtos-admin.module.js';
import { PromocoesAdminModule } from './promocoes/promocoes-admin.module.js';

/**
 * Módulo de Administração (D-68, Marco 4). Usa `DataSource` nos submódulos: fica no `AppModule`,
 * nunca no `AppCoreModule`. Cada fatia do painel preenche só o próprio submódulo.
 */
@Module({
  imports: [
    CategoriasAdminModule,
    ProdutosAdminModule,
    ImagensAdminModule,
    EstoqueAdminModule,
    PromocoesAdminModule,
    CuponsAdminModule,
    FreteAdminModule,
    ContasInternasAdminModule,
    PedidosAdminModule,
    OcorrenciasAdminModule,
    AvaliacoesAdminModule,
    PainelAdminModule,
  ],
})
export class AdministracaoModule {}
