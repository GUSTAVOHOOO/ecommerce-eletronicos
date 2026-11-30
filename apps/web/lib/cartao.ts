export type BandeiraCartao = 'Visa' | 'Mastercard' | 'Elo' | 'American Express' | 'Hipercard';

const REGRAS_BANDEIRA: ReadonlyArray<readonly [BandeiraCartao, RegExp]> = [
  ['Elo', /^(4011|4312|4389|4514|4576|5041|5066|509|6277|6362|6363|650|6516|6550)/],
  ['Hipercard', /^(606282|3841)/],
  ['American Express', /^3[47]/],
  ['Mastercard', /^(5[1-5]|222[1-9]|22[3-9]\d|2[3-6]\d{2}|27[01]\d|2720)/],
  ['Visa', /^4/],
];

export const extrairDigitosCartao = (valor: string): string => valor.replace(/\D/g, '');

export function mascararNumeroCartao(valor: string, maxDigitos = 19): string {
  return extrairDigitosCartao(valor).slice(0, maxDigitos).replace(/(\d{4})(?=\d)/g, '$1 ');
}

export const ultimos4DigitosCartao = (numero: string): string => extrairDigitosCartao(numero).slice(-4);

/** Valida número de cartão pelo algoritmo de Luhn (13 a 19 dígitos, RNF-INT-12). */
export function luhnValido(numero: string): boolean {
  const digitos = extrairDigitosCartao(numero);
  if (digitos.length < 13 || digitos.length > 19) return false;
  let soma = 0;
  let dobrar = false;
  for (let i = digitos.length - 1; i >= 0; i -= 1) {
    let n = Number(digitos[i]);
    if (dobrar) n = n * 2 > 9 ? n * 2 - 9 : n * 2;
    soma += n;
    dobrar = !dobrar;
  }
  return soma % 10 === 0;
}

export function detectarBandeiraCartao(numero: string): BandeiraCartao | null {
  const digitos = extrairDigitosCartao(numero);
  if (!digitos) return null;
  return REGRAS_BANDEIRA.find(([, padrao]) => padrao.test(digitos))?.[0] ?? null;
}

export function mascararValidadeCartao(valor: string): string {
  const digitos = extrairDigitosCartao(valor).slice(0, 4);
  return digitos.length > 2 ? `${digitos.slice(0, 2)}/${digitos.slice(2)}` : digitos;
}

export function parseValidadeCartao(validade: string): { mes: number; ano: number } | null {
  const match = /^(\d{2})\/(\d{2})$/.exec(validade.trim());
  if (!match) return null;
  const mes = Number(match[1]);
  const ano = 2000 + Number(match[2]);
  return mes >= 1 && mes <= 12 ? { mes, ano } : null;
}

export function validadeCartaoNaoVencida(validade: string, referencia: Date = new Date()): boolean {
  const parsed = parseValidadeCartao(validade);
  if (!parsed) return false;
  const anoAtual = referencia.getUTCFullYear();
  const mesAtual = referencia.getUTCMonth() + 1;
  return parsed.ano > anoAtual || (parsed.ano === anoAtual && parsed.mes >= mesAtual);
}

export const cvvValido = (cvv: string): boolean => /^\d{3,4}$/.test(cvv.trim());
