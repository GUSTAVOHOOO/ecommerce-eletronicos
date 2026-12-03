import { describe, expect, it } from '@jest/globals';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { AdministracaoModule } from './administracao.module.js';

const imports = (modulo: object) => (Reflect.getMetadata('imports', modulo) ?? []) as Array<{ name: string }>;

describe('AdministracaoModule (plano M4, decisão 1)', () => {
  // Importar AppModule/AppCoreModule no Jest unitário valida o env (process.exit) e cai no ciclo
  // ESM do @nestjs/throttler; por isso a fiação é conferida no fonte e os e2e sobem os módulos.
  it('sai do núcleo sem banco e entra no AppModule, com o interceptor global', () => {
    const fonte = (arquivo: string) => readFileSync(join(process.cwd(), 'src', arquivo), 'utf8');
    expect(fonte('app-core.module.ts')).not.toMatch(/AdministracaoModule/);
    const app = fonte('app.module.ts');
    expect(app).toMatch(/^\s+AdministracaoModule,$/m);
    expect(app).toContain('{ provide: APP_INTERCEPTOR, useClass: AuditoriaObrigatoriaInterceptor }');
  });

  it('importa um submódulo por área do painel', () => {
    expect(imports(AdministracaoModule).map((m) => m.name)).toEqual([
      'CategoriasAdminModule',
      'ProdutosAdminModule',
      'ImagensAdminModule',
      'EstoqueAdminModule',
      'PromocoesAdminModule',
      'CuponsAdminModule',
      'FreteAdminModule',
      'ContasInternasAdminModule',
      'PedidosAdminModule',
      'OcorrenciasAdminModule',
      'AvaliacoesAdminModule',
      'PainelAdminModule',
    ]);
  });
});
