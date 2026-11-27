import { Module } from '@nestjs/common';

/**
 * Módulo de autenticação e sessão (D-68 — implementado no Marco 1).
 * Responsável por cadastro, verificação de e-mail, login, JWT (15 min) com
 * `sessao_id`, renovação rotativa (7 dias, janela de 10 s), logout e recuperação de senha.
 */
@Module({})
export class AuthModule {}
