import { Publico } from '../common/auth/acesso.js';
import { Controller, Get } from '@nestjs/common';

export interface SaudeResposta {
  status: 'ok';
  servico: 'api';
  versao: string;
  timestamp: string;
}

/**
 * Rota técnica de prontidão montada fora do prefixo `/v1` (`GET /saude`),
 * pois `packages/contrato/openapi.yaml` não declara rota de healthcheck e
 * `RNF-MAN-01` proíbe rotas fora do contrato sob `/v1`.
 */
@Publico()
@Controller('saude')
export class SaudeController {
  @Get()
  verificar(): SaudeResposta {
    return {
      status: 'ok',
      servico: 'api',
      versao: '1.0.0',
      timestamp: new Date().toISOString(),
    };
  }
}
