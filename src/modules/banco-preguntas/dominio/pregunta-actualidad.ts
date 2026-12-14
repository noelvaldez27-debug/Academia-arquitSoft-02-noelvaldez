import { ContenidoPregunta, validarContenidoPregunta } from './pregunta';
import { ErrorBancoPreguntas } from './errores';
import { DISTRIBUCION_SIMULACRO_INTEGRAL, CANTIDAD_PREGUNTAS_SIMULACRO_INTEGRAL } from './distribucion-simulacro-integral';

export const CATEGORIA_ACTUALIDAD = 'actualidad';
export const AMBITOS_ACTUALIDAD = ['REGIONAL', 'NACIONAL', 'INTERNACIONAL'] as const;
export type AmbitoActualidad = typeof AMBITOS_ACTUALIDAD[number];
export const CANTIDAD_ACTUALIDAD_SIMULACRO = DISTRIBUCION_SIMULACRO_INTEGRAL
  .find(categoria => categoria.codigo === CATEGORIA_ACTUALIDAD)!.cantidad;

export interface PreguntaActualidad extends ContenidoPregunta {
  id: string;
  sedeId: string;
  fuenteUrl: string;
  publicadaEn: Date;
  consultadaEn: Date;
  sustento: string;
  /** Metadato opcional explícito; null preserva históricos sin clasificación inventada. */
  ambito: AmbitoActualidad | null;
  estado: 'PENDIENTE_VALIDACION' | 'VALIDADA' | 'RETIRADA';
  numeroVersion: number;
  versionAnteriorId: string | null;
}

export type DatosPreguntaActualidad = Omit<PreguntaActualidad, 'id' | 'estado' | 'consultadaEn' | 'numeroVersion' | 'versionAnteriorId' | 'ambito'> & {
  ambito?: AmbitoActualidad | null;
};

export function crearPreguntaActualidad(datos: DatosPreguntaActualidad, id: string, consultadaEn: Date): PreguntaActualidad {
  if (!id.trim() || !/^[1-9]\d*$/.test(datos.sedeId)) {
    throw new ErrorBancoPreguntas('validacion', 'La pregunta de Actualidad requiere identificador y sede válidos.');
  }
  const fuente = validarFuente(datos.fuenteUrl);
  const publicadaEn = new Date(datos.publicadaEn);
  if (Number.isNaN(publicadaEn.getTime()) || Number.isNaN(consultadaEn.getTime()) || publicadaEn > consultadaEn) {
    throw new ErrorBancoPreguntas('validacion', 'Las fechas de publicación y consulta de la fuente no son válidas.');
  }
  const sustento = typeof datos.sustento === 'string' ? datos.sustento.trim() : '';
  if (!sustento || sustento.length > 4000) {
    throw new ErrorBancoPreguntas('validacion', 'La pregunta requiere un sustento de fuente de hasta 4000 caracteres.');
  }
  const ambito = validarAmbitoActualidad(datos.ambito);
  return {
    ...validarContenidoPregunta(datos), id: id.trim(), sedeId: datos.sedeId,
    fuenteUrl: fuente, publicadaEn, consultadaEn, sustento, ambito, estado: 'VALIDADA', numeroVersion: 1, versionAnteriorId: null,
  };
}

export function crearVersionActualidad(
  actual: PreguntaActualidad, datos: DatosPreguntaActualidad, id: string, consultadaEn: Date,
): PreguntaActualidad {
  if (actual.estado !== 'VALIDADA' || actual.sedeId !== datos.sedeId) {
    throw new ErrorBancoPreguntas('conflicto', 'Solo se puede corregir una pregunta vigente de la misma sede.');
  }
  const nueva = crearPreguntaActualidad({ ...datos, ambito: datos.ambito === undefined ? actual.ambito : datos.ambito }, id, consultadaEn);
  const mismoContenido = JSON.stringify({
    enunciado: actual.enunciado, alternativas: actual.alternativas, correcta: actual.correcta,
    visuales: actual.visuales, fuenteUrl: actual.fuenteUrl, publicadaEn: actual.publicadaEn, sustento: actual.sustento,
    ambito: actual.ambito,
  }) === JSON.stringify({
    enunciado: nueva.enunciado, alternativas: nueva.alternativas, correcta: nueva.correcta,
    visuales: nueva.visuales, fuenteUrl: nueva.fuenteUrl, publicadaEn: nueva.publicadaEn, sustento: nueva.sustento,
    ambito: nueva.ambito,
  });
  if (mismoContenido) throw new ErrorBancoPreguntas('validacion', 'La corrección debe cambiar contenido o procedencia.');
  return { ...nueva, estado: 'PENDIENTE_VALIDACION', numeroVersion: actual.numeroVersion + 1, versionAnteriorId: actual.id };
}

export function validarAmbitoActualidad(valor: unknown): AmbitoActualidad | null {
  if (valor === undefined || valor === null) return null;
  if (typeof valor === 'string' && (AMBITOS_ACTUALIDAD as readonly string[]).includes(valor)) return valor as AmbitoActualidad;
  throw new ErrorBancoPreguntas('validacion', 'El ámbito debe ser REGIONAL, NACIONAL o INTERNACIONAL.');
}

export function validarSeleccionActualidad(ids: string[]): void {
  if (!Array.isArray(ids) || ids.length > CANTIDAD_ACTUALIDAD_SIMULACRO ||
      ids.some(id => typeof id !== 'string' || !id.trim()) || new Set(ids).size !== ids.length) {
    throw new ErrorBancoPreguntas('validacion',
      `La selección de Actualidad admite hasta ${CANTIDAD_ACTUALIDAD_SIMULACRO} preguntas únicas.`);
  }
}

export function validarCantidadPreguntasIntegrales(total: number): void {
  if (total !== CANTIDAD_PREGUNTAS_SIMULACRO_INTEGRAL) {
    throw new ErrorBancoPreguntas('conflicto', 'El simulacro integral debe contener exactamente 100 preguntas.');
  }
}

function validarFuente(valor: string): string {
  if (typeof valor !== 'string') throw new ErrorBancoPreguntas('validacion', 'Indica una URL de fuente verificable.');
  try {
    const url = new URL(valor.trim());
    if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password) throw new Error();
    return url.toString();
  } catch {
    throw new ErrorBancoPreguntas('validacion', 'La URL de fuente debe usar HTTP o HTTPS y no incluir credenciales.');
  }
}
