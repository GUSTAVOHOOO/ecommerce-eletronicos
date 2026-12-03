import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module.js';
import { ContaController } from './conta.controller.js';
import { ContaService } from './conta.service.js';
import { EnderecosController } from './enderecos.controller.js';
import { EnderecosService } from './enderecos.service.js';
import { LgpdController } from './lgpd.controller.js';
import { LgpdService } from './lgpd.service.js';

/**
 * Módulo de Conta do Usuário (D-68 — base e Endereços de Entrega no Marco 1; LGPD no Marco 4).
 * Responsável por perfil, alteração de senha, Endereços de Entrega, consentimento e LGPD.
 */
@Module({
  imports: [AuthModule],
  controllers: [ContaController, EnderecosController, LgpdController],
  providers: [ContaService, EnderecosService, LgpdService],
})
export class ContaModule {}
