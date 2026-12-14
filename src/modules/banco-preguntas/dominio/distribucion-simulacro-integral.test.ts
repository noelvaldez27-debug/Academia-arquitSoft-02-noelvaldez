import {
  CANTIDAD_PREGUNTAS_ACADEMICAS_INTEGRALES, CANTIDAD_PREGUNTAS_SIMULACRO_INTEGRAL,
  DISTRIBUCION_SIMULACRO_INTEGRAL, diagnosticarBorradorIntegral, validarCuotasAcademicasIntegrales, validarDistribucionCompletaSimulacro,
} from './distribucion-simulacro-integral';

const cursos = DISTRIBUCION_SIMULACRO_INTEGRAL.filter(categoria => categoria.codigo !== 'actualidad');
const cuotas = cursos.map(({ codigo, cantidad }) => ({ cursoId: codigo, cantidad }));
const seleccionadas = cursos.flatMap(curso => Array.from({ length: curso.cantidad }, (_, indice) => ({
  cursoId: curso.codigo, preguntaId: `${curso.codigo}-${indice + 1}`,
})));
const examenCompleto = DISTRIBUCION_SIMULACRO_INTEGRAL.flatMap(categoria => Array.from(
  { length: categoria.cantidad }, (_, indice) => ({
    categoriaId: categoria.codigo, preguntaId: `${categoria.codigo}-${indice + 1}`,
  }),
));

test('la distribución confirmada suma 100 y mantiene Actualidad separada del catálogo oficial', () => {
  expect(DISTRIBUCION_SIMULACRO_INTEGRAL).toHaveLength(18);
  expect(DISTRIBUCION_SIMULACRO_INTEGRAL.reduce((total, categoria) => total + categoria.cantidad, 0))
    .toBe(CANTIDAD_PREGUNTAS_SIMULACRO_INTEGRAL);
  expect(DISTRIBUCION_SIMULACRO_INTEGRAL[17]).toMatchObject({
    codigo: 'actualidad', cantidad: 5, desde: 96, hasta: 100,
  });
  expect(cursos).toHaveLength(17);
  expect(cursos[0]).toMatchObject({ codigo: 'razonamiento-verbal', desde: 1, hasta: 6 });
  expect(cursos[16]).toMatchObject({ codigo: 'civica', desde: 91, hasta: 95 });
  expect(seleccionadas).toHaveLength(CANTIDAD_PREGUNTAS_ACADEMICAS_INTEGRALES);
});

test('acepta exactamente las cuotas y 95 selecciones académicas confirmadas', () => {
  expect(() => validarCuotasAcademicasIntegrales(cuotas, seleccionadas)).not.toThrow();
});

test('acepta solo 100 preguntas únicas agrupadas en el orden y rangos confirmados', () => {
  expect(() => validarDistribucionCompletaSimulacro(examenCompleto)).not.toThrow();
  expect(() => validarDistribucionCompletaSimulacro(examenCompleto.slice(0, 95)))
    .toThrow('El simulacro integral debe contener exactamente 100 preguntas.');
  expect(() => validarDistribucionCompletaSimulacro([
    ...examenCompleto.slice(0, 99), examenCompleto[0],
  ])).toThrow('No se puede repetir una pregunta en el simulacro integral.');
});

test('rechaza categorías fuera de orden aunque el total sea 100', () => {
  const alterada = [...examenCompleto];
  [alterada[0], alterada[6]] = [alterada[6], alterada[0]];
  expect(() => validarDistribucionCompletaSimulacro(alterada)).toThrow('La distribución u orden');
});

test.each([
  ['cuota alterada', cuotas.map((cuota, indice) => indice === 0 ? { ...cuota, cantidad: 5 } : cuota), seleccionadas],
  ['curso fuera de orden', [...cuotas].reverse(), seleccionadas],
  ['pregunta académica faltante', cuotas, seleccionadas.slice(1)],
  ['categoría inventada', cuotas, [...seleccionadas.slice(1), { cursoId: 'actualidad', preguntaId: 'actualidad-1' }]],
  ['pregunta repetida', cuotas, [...seleccionadas.slice(0, -1), seleccionadas[0]]],
])('rechaza %s', (_caso, cuotasCaso, preguntasCaso) => {
  expect(() => validarCuotasAcademicasIntegrales(cuotasCaso, preguntasCaso)).toThrow();
});

test('CA-BP37 diagnostica cantidades, faltantes/excedentes, duplicados, orden y avance sobre 100', () => {
  const parcial = diagnosticarBorradorIntegral([
    { categoriaId: 'razonamiento-verbal', preguntaId: 'q1' },
    { categoriaId: 'actualidad', preguntaId: 'q2' },
    { categoriaId: 'actualidad', preguntaId: 'q3' },
  ]);
  expect(parcial.categorias[0]).toMatchObject({ requerida: 6, seleccionada: 1, faltante: 5, excedente: 0 });
  expect(parcial.categorias[17]).toMatchObject({ requerida: 5, seleccionada: 2, faltante: 3, excedente: 0 });
  expect(parcial).toMatchObject({ seleccionadas: 3, requeridas: 100, faltantes: 97, excedentes: 0, avancePorcentaje: 3, publicable: false });
  expect(diagnosticarBorradorIntegral([
    { categoriaId: 'actualidad', preguntaId: 'x' },
    { categoriaId: 'razonamiento-verbal', preguntaId: 'x' },
  ])).toMatchObject({ duplicadas: ['x'], ordenValido: false, publicable: false });
});
