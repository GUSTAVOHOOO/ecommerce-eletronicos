import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { TypeOrmModule } from '@nestjs/typeorm';
import type { ApiEnv } from '../config/env.js';
import { criarOpcoesTypeOrmRuntime } from './typeorm-options.js';

@Module({
  imports: [
    TypeOrmModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (configService: ConfigService<ApiEnv, true>) =>
        criarOpcoesTypeOrmRuntime({
          DATABASE_URL_API: configService.get('DATABASE_URL_API', { infer: true }),
          NODE_ENV: configService.get('NODE_ENV', { infer: true }),
        }),
    }),
  ],
})
export class DatabaseModule {}
