import { Module } from '@nestjs/common';
import { IntegracoesModule } from '../integracoes/integracoes.module.js';
import { AuthController } from './auth.controller.js';
import { AuthService } from './auth.service.js';
import { CadastroController } from './cadastro.controller.js';
import { CadastroService } from './cadastro.service.js';
import { RecuperacaoSenhaController } from './recuperacao-senha.controller.js';
import { RecuperacaoSenhaService } from './recuperacao-senha.service.js';
import { SenhaService } from './senha.service.js';

@Module({
  imports: [IntegracoesModule],
  controllers: [AuthController, CadastroController, RecuperacaoSenhaController],
  providers: [AuthService, CadastroService, RecuperacaoSenhaService, SenhaService],
  exports: [AuthService, SenhaService],
})
export class AuthModule {}
