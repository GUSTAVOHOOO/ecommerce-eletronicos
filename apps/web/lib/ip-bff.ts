import { isIP } from 'node:net';

export function obterIpIngress(
  confiar: boolean,
  cabecalhos?: Pick<Headers, 'get'>,
): string | undefined {
  if (!confiar) return undefined;
  const valor = cabecalhos?.get('x-ingress-client-ip');
  if (!valor || valor.includes('%')) return undefined;
  const versao = isIP(valor);
  if (versao === 4) return valor;
  if (versao !== 6) return undefined;

  const ip = new URL(`http://[${valor}]/`).hostname.slice(1, -1);
  const mapeado = /^::ffff:([\da-f]{1,4}):([\da-f]{1,4})$/.exec(ip);
  if (!mapeado) return ip;
  const alto = parseInt(mapeado[1]!, 16);
  const baixo = parseInt(mapeado[2]!, 16);
  return `${alto >> 8}.${alto & 255}.${baixo >> 8}.${baixo & 255}`;
}
