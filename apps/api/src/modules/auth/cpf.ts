/** Valida o formato e os dígitos verificadores de um CPF. */
export function cpfValido(cpf: string): boolean {
  if (!/^[0-9]{11}$/.test(cpf) || /^([0-9])\1{10}$/.test(cpf)) {
    return false;
  }

  const calcularDigito = (limite: number): number => {
    let soma = 0;
    for (let indice = 0; indice < limite; indice += 1) {
      soma += Number(cpf[indice]) * (limite + 1 - indice);
    }
    const resto = soma % 11;
    return resto < 2 ? 0 : 11 - resto;
  };

  return calcularDigito(9) === Number(cpf[9]) && calcularDigito(10) === Number(cpf[10]);
}
