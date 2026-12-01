import {
  CandidataSeleccion, CursoSimulacroBanco, VersionPregunta, crearVersionPregunta,
  reemplazarPreguntaSeleccionada, seleccionarPreguntasCurso, validarPublicacionBanco,
  validarVersionPregunta,
} from './version-pregunta';

const contenido = (enunciado: string, correcta: 'A' | 'B' | 'C' | 'D' | 'E' = 'A') => ({
  enunciado,
  alternativas: { A: 'a', B: 'b', C: 'c', D: 'd', E: 'e' },
  correcta,
});

function pregunta(id: string, opciones: Partial<CandidataSeleccion> = {}): CandidataSeleccion {
  return {
    ...contenido(`Contenido sintético ${id}`), preguntaId: id, numeroVersion: 1,
    sedeId: '1', cursoId: 'algebra', estado: 'VALIDADA', autorDocenteId: 'docente-sintetico',
    validadaPor: 'docente-sintetico', validadaEn: new Date('2026-01-01T00:00:00Z'), habilitada: true,
    ...opciones,
  };
}

function curso(opciones: Partial<CursoSimulacroBanco> = {}): CursoSimulacroBanco {
  return {
    simulacroId: 'simulacro-sintetico', sedeId: '1', cursoId: 'algebra', cantidad: 2,
    publicado: false, seleccion: [], ...opciones,
  };
}

test('crear versión preserva identidad y ámbito y exige nueva validación docente', () => {
  const actual: VersionPregunta = pregunta('p1');
  const nueva = crearVersionPregunta(actual, contenido('Contenido corregido sintético'), ' docente-sintetico ');
  expect(nueva).toMatchObject({
    preguntaId: 'p1', numeroVersion: 2, sedeId: '1', cursoId: 'algebra',
    estado: 'PENDIENTE_VALIDACION', autorDocenteId: 'docente-sintetico', validadaPor: null, validadaEn: null,
  });
  expect(nueva.enunciado).toBe('Contenido corregido sintético');
});

test('no modifica una pregunta legada no clasificada ni crea versión sin cambio de contenido', () => {
  const legado = pregunta('legada', { sedeId: null, estado: 'LEGADO_NO_CLASIFICADO' });
  expect(() => crearVersionPregunta(legado, contenido('nuevo'), 'docente-sintetico'))
    .toThrow('La pregunta histórica requiere clasificación autorizada antes de editarse.');
  expect(() => crearVersionPregunta(pregunta('p1'), contenido('Contenido sintético p1'), 'docente-sintetico'))
    .toThrow('La nueva versión debe contener un cambio.');
});

test('solo el docente autor valida su versión pendiente', () => {
  const pendiente = crearVersionPregunta(pregunta('p1'), contenido('Nueva versión sintética'), 'docente-sintetico');
  expect(() => validarVersionPregunta(pendiente, 'otro-docente', new Date()))
    .toThrow('Solo el docente responsable puede validar su versión pendiente.');
  expect(validarVersionPregunta(pendiente, 'docente-sintetico', new Date('2026-02-01T00:00:00Z')))
    .toMatchObject({ estado: 'VALIDADA', validadaPor: 'docente-sintetico' });
});

test('acepta preguntas sobrantes validadas y selecciona exactamente el cupo en orden explícito', () => {
  const seleccion = seleccionarPreguntasCurso(curso(), ['p2', 'p1'], [pregunta('p1'), pregunta('p2'), pregunta('sobrante')]);
  expect(seleccion).toEqual([
    { preguntaId: 'p2', numeroVersion: 1, orden: 1 },
    { preguntaId: 'p1', numeroVersion: 1, orden: 2 },
  ]);
  expect(() => seleccionarPreguntasCurso(curso(), ['p1'], [pregunta('p1'), pregunta('sobrante')]))
    .toThrow('La selección debe completar exactamente la cantidad configurada.');
});

test.each([
  ['duplicada', ['p1', 'p1'], [pregunta('p1')], 'No se puede repetir una pregunta en el mismo simulacro.'],
  ['no validada', ['p1', 'p2'], [pregunta('p1'), pregunta('p2', { estado: 'PENDIENTE_VALIDACION' })], 'Solo se seleccionan preguntas habilitadas y validadas del mismo curso y sede.'],
  ['otra sede', ['p1', 'p2'], [pregunta('p1'), pregunta('p2', { sedeId: '2' })], 'Solo se seleccionan preguntas habilitadas y validadas del mismo curso y sede.'],
  ['otro curso', ['p1', 'p2'], [pregunta('p1'), pregunta('p2', { cursoId: 'fisica' })], 'Solo se seleccionan preguntas habilitadas y validadas del mismo curso y sede.'],
])('rechaza selección %s', (_nombre, ids, preguntas, mensaje) => {
  expect(() => seleccionarPreguntasCurso(curso(), ids as string[], preguntas as CandidataSeleccion[])).toThrow(mensaje as string);
});

test('reemplaza antes de publicar solo con candidata validada de mismo curso y sede y conserva orden', () => {
  const base = curso({ seleccion: [
    { preguntaId: 'p1', numeroVersion: 1, orden: 1 },
    { preguntaId: 'p2', numeroVersion: 1, orden: 2 },
  ] });
  expect(reemplazarPreguntaSeleccionada(base, 'p1', pregunta('p3', { numeroVersion: 2 }))).toEqual([
    { preguntaId: 'p3', numeroVersion: 2, orden: 1 },
    { preguntaId: 'p2', numeroVersion: 1, orden: 2 },
  ]);
  expect(() => reemplazarPreguntaSeleccionada({ ...base, publicado: true }, 'p1', pregunta('p3')))
    .toThrow('El simulacro publicado no admite cambios.');
  expect(() => reemplazarPreguntaSeleccionada(base, 'p1', pregunta('p1', { numeroVersion: 2 })))
    .toThrow('El reemplazo debe ser una pregunta diferente.');
});

test('publicación requiere todos los registros entregados validados y la cantidad exacta por curso', () => {
  const configuracion = curso({ seleccion: [
    { preguntaId: 'p1', numeroVersion: 1, orden: 1 },
    { preguntaId: 'p2', numeroVersion: 1, orden: 2 },
  ] });
  const elegibles = [pregunta('p1'), pregunta('p2'), pregunta('sobrante')];
  expect(() => validarPublicacionBanco([configuracion], elegibles, [
    { entregaId: 'e1', estado: 'VALIDADA' }, { entregaId: 'e2', estado: 'PENDIENTE_REVISION' },
  ])).toThrow('Todas las preguntas entregadas deben validarse antes de publicar.');
  expect(() => validarPublicacionBanco([{ ...configuracion, cantidad: 3 }], elegibles, []))
    .toThrow('La selección debe completar exactamente la cantidad configurada.');
  expect(() => validarPublicacionBanco([configuracion], elegibles, [
    { entregaId: 'e1', estado: 'VALIDADA' }, { entregaId: 'e2', estado: 'VALIDADA' },
  ])).not.toThrow();
});
