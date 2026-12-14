/** Reglas para ciclos nuevos. Las fechas son date ISO, no instantes locales. */
export function validarCicloAcademico(iniciaEl: string, terminaEl: string): boolean {
  if (!fechaIso(iniciaEl) || !fechaIso(terminaEl)) return false;
  const inicio = new Date(`${iniciaEl}T00:00:00.000Z`);
  const fin = new Date(`${terminaEl}T00:00:00.000Z`);
  const dias = (fin.getTime() - inicio.getTime()) / 86_400_000;
  return inicio.getUTCDay() === 1 && fin.getUTCDay() === 6 && dias >= 5 && (dias - 5) % 7 === 0;
}

export function cantidadSemanasCiclo(iniciaEl: string, terminaEl: string): number | null {
  return validarCicloAcademico(iniciaEl, terminaEl)
    ? ((Date.parse(`${terminaEl}T00:00:00Z`) - Date.parse(`${iniciaEl}T00:00:00Z`)) / 86_400_000 + 2) / 7
    : null;
}

function fechaIso(valor: string): boolean {
  return /^\d{4}-\d{2}-\d{2}$/.test(valor) && Number.isFinite(Date.parse(`${valor}T00:00:00.000Z`)) &&
    new Date(`${valor}T00:00:00.000Z`).toISOString().slice(0, 10) === valor;
}
