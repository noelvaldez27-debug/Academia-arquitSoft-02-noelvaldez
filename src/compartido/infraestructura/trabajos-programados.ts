export function trabajosProgramadosHabilitados(valor = process.env.EVALUA_TRABAJOS_PROGRAMADOS): boolean {
  return valor !== '0';
}
