import { afterEach, describe, expect, it, vi } from 'vitest';
import { obterIpIngress } from '@/lib/ip-bff';
import { criarLimiteBff } from '@/lib/limite-requisicoes-bff';

afterEach(() => vi.restoreAllMocks());

describe('limite de requisições do BFF', () => {
  it('isola os IPs e libera quando o primeiro acesso expira', () => {
    const relogio = vi.spyOn(Date, 'now').mockReturnValue(100_000);
    const verificar = criarLimiteBff();

    for (let i = 0; i < 299; i += 1) expect(verificar('203.0.113.27')).toBeUndefined();
    relogio.mockReturnValue(159_000);
    expect(verificar('203.0.113.27')).toBeUndefined();
    expect(verificar('203.0.113.27')).toBe(1);
    expect(verificar('203.0.113.27')).toBe(1);
    expect(verificar('203.0.113.28')).toBeUndefined();

    relogio.mockReturnValue(160_000);
    expect(verificar('203.0.113.27')).toBeUndefined();
  });

  it('aceita só o cabeçalho configurado do proxy de entrada e normaliza IPv6', () => {
    const cabecalhos = new Headers({
      'X-Ingress-Client-IP': '::ffff:203.0.113.27',
      'X-Forwarded-For': '203.0.113.28',
    });
    expect(obterIpIngress(false, cabecalhos)).toBeUndefined();
    expect(obterIpIngress(true, cabecalhos)).toBe('203.0.113.27');
    cabecalhos.set('X-Ingress-Client-IP', '2001:0db8:0000::1');
    expect(obterIpIngress(true, cabecalhos)).toBe('2001:db8::1');
    cabecalhos.set('X-Ingress-Client-IP', '203.0.113.27, 203.0.113.28');
    expect(obterIpIngress(true, cabecalhos)).toBeUndefined();
  });
});
