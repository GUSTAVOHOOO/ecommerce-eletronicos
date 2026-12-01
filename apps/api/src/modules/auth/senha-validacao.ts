export function tamanhoSenhaValido(senha: string, minimo: number, maximo = 64): boolean {
  const tamanho = [...senha.normalize('NFC')].length;
  return tamanho >= minimo && tamanho <= maximo;
}
