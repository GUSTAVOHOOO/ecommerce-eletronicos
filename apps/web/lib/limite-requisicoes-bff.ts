const LIMITE = 300;
const JANELA_MS = 60_000;

export function criarLimiteBff() {
  const chamadasPorIp = new Map<string, number[]>();
  let proximaLimpeza = 0;

  return function verificar(ip: string): number | undefined {
    const agora = Date.now();
    const corte = agora - JANELA_MS;
    if (agora >= proximaLimpeza) {
      for (const [chave, chamadas] of chamadasPorIp) {
        if (chamadas.at(-1)! <= corte) chamadasPorIp.delete(chave);
      }
      proximaLimpeza = agora + JANELA_MS;
    }

    const recentes = (chamadasPorIp.get(ip) ?? []).filter((instante) => instante > corte);
    if (recentes.length >= LIMITE) {
      return Math.ceil((recentes[0]! - corte) / 1_000);
    }
    recentes.push(agora);
    chamadasPorIp.set(ip, recentes);
  };
}
