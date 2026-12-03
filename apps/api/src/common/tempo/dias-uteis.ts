const FUSO = 'America/Sao_Paulo';
const DIA_MS = 86_400_000;
const formato = new Intl.DateTimeFormat('en-CA', {
  timeZone: FUSO,
  hourCycle: 'h23',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
});

/** Relógio de parede de São Paulo no instante `t`, como milissegundos "UTC" (só para aritmética de calendário). */
function parede(t: number): number {
  const p = Object.fromEntries(formato.formatToParts(t).map((x) => [x.type, Number(x.value)]));
  return Date.UTC(p.year!, p.month! - 1, p.day!, p.hour!, p.minute!, p.second!) + (((t % 1000) + 1000) % 1000);
}

/** Instante cuja parede em São Paulo é `p`; duas iterações absorvem uma eventual mudança de offset. */
function instante(p: number): number {
  let t = p - (parede(p) - p);
  t = p - (parede(t) - t);
  return t;
}

/** Início e fim (exclusivo) do dia e do mês de `agora` no relógio de America/Sao_Paulo (UC-ADM-11). */
export function periodosDoPainel(agora: Date) {
  const hoje = new Date(parede(agora.getTime()));
  const [a, m, d] = [hoje.getUTCFullYear(), hoje.getUTCMonth(), hoje.getUTCDate()];
  const meiaNoite = (mes: number, dia: number) => new Date(instante(Date.UTC(a, mes, dia)));
  return { inicioDia: meiaNoite(m, d), fimDia: meiaNoite(m, d + 1), inicioMes: meiaNoite(m, 1), fimMes: meiaNoite(m + 1, 1) };
}

/**
 * Instante limite do atraso (RN-LOG-06): volta `dias` dias úteis (segunda a sexta, no relógio de
 * America/Sao_Paulo) a partir de `agora`, pulando sábados e domingos. Pedido pago antes dele está atrasado.
 * Feriados não entram na conta. Em fim de semana, o limite parte da sexta às 24h.
 */
export function inicioDoAtraso(agora: Date, dias = 2): Date {
  let cursor = parede(agora.getTime());
  let falta = dias * DIA_MS;
  for (;;) {
    const inicioDia = Math.floor((cursor - 1) / DIA_MS) * DIA_MS;
    const diaSemana = new Date(inicioDia).getUTCDay();
    if (diaSemana !== 0 && diaSemana !== 6) {
      const util = cursor - inicioDia;
      if (util >= falta) return new Date(instante(cursor - falta));
      falta -= util;
    }
    cursor = inicioDia;
  }
}
