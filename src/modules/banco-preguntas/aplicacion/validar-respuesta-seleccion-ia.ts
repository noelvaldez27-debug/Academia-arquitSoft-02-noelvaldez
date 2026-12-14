import { ErrorBancoPreguntas } from '../dominio/errores';

/** Valida el conjunto de referencias contra el pool exacto que recibió el proveedor. */
export function validarRespuestaSeleccionIA(
  referencias: unknown,
  candidatasPermitidas: ReadonlySet<string>,
  cantidadRequerida: number,
): string[] {
  if (!Array.isArray(referencias) || referencias.some(id => typeof id !== 'string' || !id.trim())) {
    throw new ErrorBancoPreguntas('validacion', 'El proveedor devolvió una selección inválida.');
  }
  const ids = referencias as string[];
  if (ids.length !== cantidadRequerida || new Set(ids).size !== ids.length ||
      ids.some(id => !candidatasPermitidas.has(id))) {
    throw new ErrorBancoPreguntas('validacion', 'La selección del proveedor no coincide con las candidatas o la cuota solicitada.');
  }
  return ids;
}
