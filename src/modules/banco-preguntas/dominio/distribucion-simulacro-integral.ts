import { ErrorBancoPreguntas } from './errores';

/** Distribución confirmada del examen de admisión. Actualidad es una categoría,
 * no forma parte del catálogo oficial de cursos.
 */
export const DISTRIBUCION_SIMULACRO_INTEGRAL = [
  { codigo: 'razonamiento-verbal', nombre: 'Razonamiento Verbal', cantidad: 6, desde: 1, hasta: 6 },
  { codigo: 'lenguaje', nombre: 'Lenguaje', cantidad: 6, desde: 7, hasta: 12 },
  { codigo: 'literatura', nombre: 'Literatura', cantidad: 6, desde: 13, hasta: 18 },
  { codigo: 'razonamiento-matematico', nombre: 'Razonamiento Matemático', cantidad: 6, desde: 19, hasta: 24 },
  { codigo: 'aritmetica', nombre: 'Aritmética', cantidad: 6, desde: 25, hasta: 30 },
  { codigo: 'algebra', nombre: 'Álgebra', cantidad: 4, desde: 31, hasta: 34 },
  { codigo: 'geometria', nombre: 'Geometría', cantidad: 4, desde: 35, hasta: 38 },
  { codigo: 'trigonometria', nombre: 'Trigonometría', cantidad: 4, desde: 39, hasta: 42 },
  { codigo: 'fisica', nombre: 'Física', cantidad: 6, desde: 43, hasta: 48 },
  { codigo: 'quimica', nombre: 'Química', cantidad: 6, desde: 49, hasta: 54 },
  { codigo: 'biologia', nombre: 'Biología', cantidad: 6, desde: 55, hasta: 60 },
  { codigo: 'anatomia', nombre: 'Anatomía', cantidad: 6, desde: 61, hasta: 66 },
  { codigo: 'historia-universal', nombre: 'Historia Universal', cantidad: 6, desde: 67, hasta: 72 },
  { codigo: 'historia-del-peru', nombre: 'Historia del Perú', cantidad: 6, desde: 73, hasta: 78 },
  { codigo: 'geografia', nombre: 'Geografía', cantidad: 6, desde: 79, hasta: 84 },
  { codigo: 'economia', nombre: 'Economía', cantidad: 6, desde: 85, hasta: 90 },
  { codigo: 'civica', nombre: 'Cívica', cantidad: 5, desde: 91, hasta: 95 },
  { codigo: 'actualidad', nombre: 'Actualidad', cantidad: 5, desde: 96, hasta: 100 },
] as const;

export const CANTIDAD_PREGUNTAS_SIMULACRO_INTEGRAL = 100;
export const CANTIDAD_PREGUNTAS_ACADEMICAS_INTEGRALES = 95;

export interface DiagnosticoCategoriaSimulacro {
  categoriaId: string;
  nombre: string;
  requerida: number;
  seleccionada: number;
  faltante: number;
  excedente: number;
}

export function diagnosticarBorradorIntegral(
  seleccionadas: ReadonlyArray<{ categoriaId: string; preguntaId: string }>,
): {
  categorias: DiagnosticoCategoriaSimulacro[];
  seleccionadas: number;
  requeridas: number;
  faltantes: number;
  excedentes: number;
  duplicadas: string[];
  ordenValido: boolean;
  publicable: boolean;
  avancePorcentaje: number;
} {
  const cantidades = new Map<string, number>();
  for (const item of seleccionadas) cantidades.set(item.categoriaId, (cantidades.get(item.categoriaId) ?? 0) + 1);
  const conocidas = new Set<string>(DISTRIBUCION_SIMULACRO_INTEGRAL.map(item => item.codigo));
  const categorias: DiagnosticoCategoriaSimulacro[] = DISTRIBUCION_SIMULACRO_INTEGRAL.map(item => {
    const seleccionada = cantidades.get(item.codigo) ?? 0;
    return { categoriaId: item.codigo, nombre: item.nombre, requerida: item.cantidad,
      seleccionada, faltante: Math.max(0, item.cantidad - seleccionada),
      excedente: Math.max(0, seleccionada - item.cantidad) };
  });
  for (const [categoriaId, seleccionada] of cantidades) {
    if (!conocidas.has(categoriaId)) categorias.push({ categoriaId, nombre: categoriaId,
      requerida: 0, seleccionada, faltante: 0, excedente: seleccionada });
  }
  const vistos = new Set<string>();
  const duplicadas = [...new Set(seleccionadas.filter(item => {
    if (vistos.has(item.preguntaId)) return true;
    vistos.add(item.preguntaId);
    return false;
  }).map(item => item.preguntaId))];
  let ultimoIndice = -1;
  let ordenValido = true;
  for (const { categoriaId } of seleccionadas) {
    const indice = DISTRIBUCION_SIMULACRO_INTEGRAL.findIndex(item => item.codigo === categoriaId);
    if (indice < ultimoIndice || indice < 0) ordenValido = false;
    if (indice >= 0) ultimoIndice = indice;
  }
  const requeridas = DISTRIBUCION_SIMULACRO_INTEGRAL.reduce((total, item) => total + item.cantidad, 0);
  const faltantes = categorias.reduce((total, item) => total + item.faltante, 0);
  const excedentes = categorias.reduce((total, item) => total + item.excedente, 0);
  const publicable = seleccionadas.length === requeridas && faltantes === 0 && excedentes === 0 &&
    duplicadas.length === 0 && ordenValido;
  return { categorias, seleccionadas: seleccionadas.length, requeridas, faltantes, excedentes,
    duplicadas, ordenValido, publicable, avancePorcentaje: Math.round(seleccionadas.length * 100 / requeridas) };
}

export function validarDistribucionCompletaSimulacro(
  seleccionadas: ReadonlyArray<{ categoriaId: string; preguntaId: string }>,
): void {
  if (seleccionadas.length !== CANTIDAD_PREGUNTAS_SIMULACRO_INTEGRAL) {
    throw new ErrorBancoPreguntas('conflicto', 'El simulacro integral debe contener exactamente 100 preguntas.');
  }
  if (new Set(seleccionadas.map(pregunta => pregunta.preguntaId)).size !== seleccionadas.length) {
    throw new ErrorBancoPreguntas('validacion', 'No se puede repetir una pregunta en el simulacro integral.');
  }
  let indice = 0;
  for (const categoria of DISTRIBUCION_SIMULACRO_INTEGRAL) {
    for (let posicion = 0; posicion < categoria.cantidad; posicion += 1) {
      if (seleccionadas[indice]?.categoriaId !== categoria.codigo) {
        throw new ErrorBancoPreguntas('conflicto', `La distribución u orden del simulacro no coincide con la categoría ${categoria.nombre}.`);
      }
      indice += 1;
    }
  }
}

export function validarCuotasAcademicasIntegrales(
  cuotas: ReadonlyArray<{ cursoId: string; cantidad: number }>,
  seleccionadas: ReadonlyArray<{ cursoId: string; preguntaId: string }>,
): void {
  const cursos = DISTRIBUCION_SIMULACRO_INTEGRAL.filter(categoria => categoria.codigo !== 'actualidad');
  if (cuotas.length !== cursos.length || new Set(cuotas.map(cuota => cuota.cursoId)).size !== cuotas.length ||
      cuotas.some((cuota, indice) => cuota.cursoId !== cursos[indice].codigo ||
        cuota.cantidad !== cursos[indice].cantidad)) {
    throw new ErrorBancoPreguntas('validacion', 'La configuración debe respetar las cuotas y el orden confirmados de los 17 cursos oficiales.');
  }
  if (seleccionadas.length !== CANTIDAD_PREGUNTAS_ACADEMICAS_INTEGRALES ||
      new Set(seleccionadas.map(pregunta => pregunta.preguntaId)).size !== seleccionadas.length ||
      seleccionadas.some((pregunta, indice) => {
        const categoria = cursos.find(curso => curso.codigo === pregunta.cursoId);
        const previa = seleccionadas.slice(0, indice).filter(item => item.cursoId === pregunta.cursoId).length;
        return !categoria || previa >= categoria.cantidad;
      }) || cursos.some(curso => seleccionadas.filter(pregunta => pregunta.cursoId === curso.codigo).length !== curso.cantidad)) {
    throw new ErrorBancoPreguntas('conflicto', 'El simulacro debe contener 95 preguntas académicas con la distribución confirmada.');
  }
}
