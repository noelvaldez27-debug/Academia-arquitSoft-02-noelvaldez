import { ErrorBancoPreguntas } from './errores';
import { ContenidoPregunta, validarContenidoPregunta } from './pregunta';
import {
  DISTRIBUCION_SIMULACRO_INTEGRAL, validarCuotasAcademicasIntegrales, validarDistribucionCompletaSimulacro,
} from './distribucion-simulacro-integral';
import { PreguntaActualidad, CANTIDAD_ACTUALIDAD_SIMULACRO, validarCantidadPreguntasIntegrales } from './pregunta-actualidad';

export type EstadoVersionPregunta = 'LEGADO_NO_CLASIFICADO' | 'PENDIENTE_VALIDACION' | 'VALIDADA' | 'RECHAZADA';

export interface VersionPregunta extends ContenidoPregunta {
  preguntaId: string;
  numeroVersion: number;
  sedeId: string | null;
  cursoId: string;
  estado: EstadoVersionPregunta;
  autorDocenteId: string | null;
  autorAdminId?: string | null;
  validadaPor: string | null;
  validadaEn: Date | null;
}

export function crearVersionPreguntaAdministrativa(
  actual: VersionPregunta, contenido: ContenidoPregunta, administradorId: string,
): VersionPregunta {
  if (!actual.sedeId || actual.estado !== 'VALIDADA') {
    throw new ErrorBancoPreguntas('conflicto', 'Solo se puede corregir una versión validada y clasificada de la sede.');
  }
  if (!administradorId.trim()) throw new ErrorBancoPreguntas('validacion', 'No se pudo identificar al administrador responsable.');
  const normalizado = validarContenidoPregunta(contenido);
  if (JSON.stringify(normalizado) === JSON.stringify(validarContenidoPregunta(actual))) {
    throw new ErrorBancoPreguntas('validacion', 'La corrección debe cambiar el contenido de la pregunta.');
  }
  return { ...normalizado, preguntaId: actual.preguntaId, numeroVersion: actual.numeroVersion + 1,
    sedeId: actual.sedeId, cursoId: actual.cursoId, estado: 'PENDIENTE_VALIDACION',
    autorDocenteId: null, autorAdminId: administradorId.trim(), validadaPor: null, validadaEn: null };
}

export interface SeleccionPregunta {
  preguntaId: string;
  numeroVersion: number;
  orden: number;
}

export interface CursoSimulacroBanco {
  simulacroId: string;
  sedeId: string;
  cursoId: string;
  cantidad: number;
  publicado: boolean;
  seleccion: SeleccionPregunta[];
}

export function crearVersionPregunta(
  actual: VersionPregunta,
  contenido: ContenidoPregunta,
  autorDocenteId: string,
): VersionPregunta {
  if (!actual.sedeId || actual.estado === 'LEGADO_NO_CLASIFICADO') {
    throw new ErrorBancoPreguntas('conflicto', 'La pregunta histórica requiere clasificación autorizada antes de editarse.');
  }
  if (actual.estado !== 'VALIDADA') {
    throw new ErrorBancoPreguntas('conflicto', 'Solo se puede crear una versión desde una pregunta validada.');
  }
  if (!autorDocenteId.trim()) throw new ErrorBancoPreguntas('validacion', 'Se requiere identificar al docente responsable.');
  const normalizado = validarContenidoPregunta(contenido);
  const contenidoActual = validarContenidoPregunta(actual);
  if (JSON.stringify(normalizado) === JSON.stringify(contenidoActual)) {
    throw new ErrorBancoPreguntas('validacion', 'La nueva versión debe contener un cambio.');
  }
  return {
    ...normalizado,
    preguntaId: actual.preguntaId,
    numeroVersion: actual.numeroVersion + 1,
    sedeId: actual.sedeId,
    cursoId: actual.cursoId,
    estado: 'PENDIENTE_VALIDACION',
    autorDocenteId: autorDocenteId.trim(),
    validadaPor: null,
    validadaEn: null,
  };
}

export function validarVersionPregunta(
  version: VersionPregunta,
  docenteId: string,
  fecha: Date,
): VersionPregunta {
  if (version.estado !== 'PENDIENTE_VALIDACION' || !version.sedeId || !docenteId.trim() ||
      !version.autorDocenteId || version.autorDocenteId !== docenteId) {
    throw new ErrorBancoPreguntas('acceso', 'Solo el docente responsable puede validar su versión pendiente.');
  }
  validarContenidoPregunta(version);
  return { ...version, estado: 'VALIDADA', validadaPor: docenteId, validadaEn: fecha };
}

export interface CandidataSeleccion extends VersionPregunta {
  habilitada: boolean;
}

export function seleccionarPreguntasCurso(
  curso: CursoSimulacroBanco,
  ids: string[],
  candidatas: CandidataSeleccion[],
): SeleccionPregunta[] {
  if (curso.publicado) throw new ErrorBancoPreguntas('conflicto', 'El simulacro publicado no admite cambios.');
  if (!Number.isInteger(curso.cantidad) || curso.cantidad < 1 || ids.length > curso.cantidad) {
    throw new ErrorBancoPreguntas('validacion', 'La selección progresiva no puede superar la cantidad configurada.');
  }
  if (new Set(ids).size !== ids.length) {
    throw new ErrorBancoPreguntas('validacion', 'No se puede repetir una pregunta en el mismo simulacro.');
  }
  const porId = new Map(candidatas.map(pregunta => [pregunta.preguntaId, pregunta]));
  return ids.map((id, indice) => {
    const candidata = porId.get(id);
    if (!candidata || !candidata.habilitada || candidata.estado !== 'VALIDADA' ||
        candidata.sedeId !== curso.sedeId || candidata.cursoId !== curso.cursoId) {
      throw new ErrorBancoPreguntas('validacion', 'Solo se seleccionan preguntas habilitadas y validadas del mismo curso y sede.');
    }
    return { preguntaId: id, numeroVersion: candidata.numeroVersion, orden: indice + 1 };
  });
}

export function reemplazarPreguntaSeleccionada(
  curso: CursoSimulacroBanco,
  preguntaActualId: string,
  reemplazo: CandidataSeleccion,
): SeleccionPregunta[] {
  if (curso.publicado) throw new ErrorBancoPreguntas('conflicto', 'El simulacro publicado no admite cambios.');
  const indice = curso.seleccion.findIndex(p => p.preguntaId === preguntaActualId);
  if (indice < 0) throw new ErrorBancoPreguntas('no-encontrado', 'La pregunta seleccionada no existe en este simulacro.');
  if (reemplazo.preguntaId === preguntaActualId) {
    throw new ErrorBancoPreguntas('validacion', 'El reemplazo debe ser una pregunta diferente.');
  }
  if (!reemplazo.habilitada || reemplazo.estado !== 'VALIDADA' ||
      reemplazo.sedeId !== curso.sedeId || reemplazo.cursoId !== curso.cursoId) {
    throw new ErrorBancoPreguntas('validacion', 'El reemplazo debe estar validado y pertenecer al mismo curso y sede.');
  }
  if (curso.seleccion.some((p, i) => i !== indice && p.preguntaId === reemplazo.preguntaId)) {
    throw new ErrorBancoPreguntas('validacion', 'No se puede repetir una pregunta en el mismo simulacro.');
  }
  return curso.seleccion.map((pregunta, i) => i === indice
    ? { preguntaId: reemplazo.preguntaId, numeroVersion: reemplazo.numeroVersion, orden: pregunta.orden }
    : pregunta);
}

export interface EstadoEntregaPregunta {
  entregaId: string;
  estado: 'RECIBIDA' | 'EN_PROCESO' | 'PENDIENTE_REVISION' | 'VALIDADA' | 'ERROR';
}

export function validarPublicacionBanco(
  cursos: CursoSimulacroBanco[],
  candidatas: CandidataSeleccion[],
  entregas: EstadoEntregaPregunta[],
  preguntasActualidad: PreguntaActualidad[] = [],
): void {
  if (cursos.length === 0) throw new ErrorBancoPreguntas('conflicto', 'El simulacro requiere al menos un curso configurado.');
  const primerCurso = cursos[0];
  if (cursos.some(curso => curso.simulacroId !== primerCurso.simulacroId || curso.sedeId !== primerCurso.sedeId) ||
      new Set(cursos.map(curso => curso.cursoId)).size !== cursos.length) {
    throw new ErrorBancoPreguntas('validacion', 'La configuración debe pertenecer a un solo simulacro y sede, sin cursos duplicados.');
  }
  if (entregas.some(entrega => entrega.estado !== 'VALIDADA')) {
    throw new ErrorBancoPreguntas('conflicto', 'Todas las preguntas entregadas deben validarse antes de publicar.');
  }
  const cursosOrdenados: string[] = DISTRIBUCION_SIMULACRO_INTEGRAL
    .filter(categoria => categoria.codigo !== 'actualidad').map(categoria => categoria.codigo);
  const cuotas = cursos.map(curso => ({ cursoId: curso.cursoId, cantidad: curso.cantidad }))
    .sort((a, b) => cursosOrdenados.indexOf(a.cursoId) - cursosOrdenados.indexOf(b.cursoId));
  const seleccionadas = cursos.flatMap(curso => curso.seleccion.map(seleccion => ({
    cursoId: curso.cursoId, preguntaId: seleccion.preguntaId,
  })));
  validarCuotasAcademicasIntegrales(cuotas, seleccionadas);
  for (const curso of cursos) {
    const seleccion = seleccionarPreguntasCurso(curso, curso.seleccion.map(p => p.preguntaId), candidatas);
    if (seleccion.length !== curso.cantidad) {
      throw new ErrorBancoPreguntas('conflicto', 'El curso no tiene la cantidad de preguntas validada configurada.');
    }
  }
  if (preguntasActualidad.length !== CANTIDAD_ACTUALIDAD_SIMULACRO ||
      preguntasActualidad.some(pregunta => pregunta.sedeId !== primerCurso.sedeId || pregunta.estado !== 'VALIDADA')) {
    throw new ErrorBancoPreguntas('conflicto', 'El simulacro integral requiere cinco preguntas validadas de Actualidad de la misma sede.');
  }
  for (const pregunta of preguntasActualidad) {
    validarContenidoPregunta(pregunta);
    if (!pregunta.fuenteUrl || !pregunta.sustento || pregunta.publicadaEn > pregunta.consultadaEn) {
      throw new ErrorBancoPreguntas('validacion', 'Cada pregunta de Actualidad debe conservar fuente, fecha y sustento válidos.');
    }
  }
  const preguntasOrdenadas = [
    ...seleccionadas.map(pregunta => ({ ...pregunta, categoriaId: pregunta.cursoId })),
    ...preguntasActualidad.map(pregunta => ({ categoriaId: 'actualidad', preguntaId: pregunta.id })),
  ];
  validarDistribucionCompletaSimulacro(preguntasOrdenadas);
  validarCantidadPreguntasIntegrales(preguntasOrdenadas.length);
}
