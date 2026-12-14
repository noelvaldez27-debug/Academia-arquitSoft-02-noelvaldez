import { ResultadoAcademico } from '../dominio/estadisticas';
import { ConsultarHistorialUseCase } from './consultar-historial.use-case';

test('CA-AE01 el historial vacio no consulta cierres', async () => {
  const intentos = jest.fn();
  const casos = new ConsultarHistorialUseCase(async () => [], intentos);
  expect(await casos.ejecutar('p1')).toEqual({ historial: [], porCurso: [], resultados: [] });
  expect(intentos).not.toHaveBeenCalled();
});

test('CA-AE01 y CA-AE02 conserva las notas y pondera preguntas de cada curso en orden cronologico', async () => {
  const a: ResultadoAcademico = {
    examenId: 'e1', simulacroId: 's1', postulanteId: 'p1', puntajeCentesimos: 0,
    correctas: 0, incorrectas: 1, omitidas: 1,
    porCurso: [{ cursoId: 'algebra', correctas: 0, incorrectas: 1, omitidas: 1 }],
  };
  const b: ResultadoAcademico = {
    examenId: 'e2', simulacroId: 's2', postulanteId: 'p1', puntajeCentesimos: 100000,
    correctas: 4, incorrectas: 0, omitidas: 0,
    porCurso: [
      { cursoId: 'algebra', correctas: 3, incorrectas: 0, omitidas: 0 },
      { cursoId: 'fisica', correctas: 1, incorrectas: 0, omitidas: 0 },
      { cursoId: 'sin-evaluar', correctas: 0, incorrectas: 0, omitidas: 0 },
    ],
  };
  const nombres = jest.fn(async (ids: string[]) => ids.map(id => ({ id, nombre: 'Nombre legible ' + id })));
  const casos = new ConsultarHistorialUseCase(async (_, cursor) => !cursor ? [a, b] : [],
    async () => [a, b].map((fila, i) => ({
      id: fila.examenId, postulanteId: 'p1', simulacroId: fila.simulacroId, sedeId: null,
      cierre: new Date(i === 0 ? '2026-11-02' : '2026-11-01'),
    })), nombres);
  const { historial, porCurso } = await casos.ejecutar('p1');
  expect(historial.map(fila => fila.puntaje)).toEqual([1000, 0]);
  expect(historial.map(fila => fila.simulacroNombre)).toEqual(['Nombre legible s2', 'Nombre legible s1']);
  expect(nombres).toHaveBeenCalledWith(['s2', 's1']);
  expect(porCurso).toEqual([
    { cursoId: 'algebra', correctas: 3, incorrectas: 1, omitidas: 1, total: 5, desempeno: 60 },
    { cursoId: 'fisica', correctas: 1, incorrectas: 0, omitidas: 0, total: 1, desempeno: 100 },
  ]);
});

test('marca la nota de demostración y la excluye de rendimiento acumulado y recomendaciones', async () => {
  const demo: ResultadoAcademico = {
    examenId: 'demo-examen', simulacroId: 'demo-simulacro', postulanteId: 'p1', puntajeCentesimos: 22000,
    correctas: 22, incorrectas: 78, omitidas: 0, esDemostracion: true,
    porCurso: [{ cursoId: 'algebra', correctas: 5, incorrectas: 0, omitidas: 0 }],
  };
  const historial = new ConsultarHistorialUseCase(async (_postulanteId, cursor) => cursor ? [] : [demo], async () => [{
    id: demo.examenId, postulanteId: 'p1', simulacroId: demo.simulacroId, sedeId: '3', cierre: new Date('2026-12-12T12:00:00Z'),
  }], async ids => ids.map(id => ({ id, nombre: 'DEMOSTRACIÓN · Simulacro Integral DEMO 01' })));
  await expect(historial.ejecutar('p1')).resolves.toMatchObject({
    historial: [{ simulacroId: 'demo-simulacro', puntaje: 220, esDemostracion: true }],
    porCurso: [], resultados: [],
  });
});

test('solo incluye el resultado demo solicitado en el contexto explícito y mantiene limpio el historial ordinario', async () => {
  const filas: ResultadoAcademico[] = [
    { examenId: 'real', simulacroId: 'real-s', postulanteId: 'p1', puntajeCentesimos: 50000,
      correctas: 50, incorrectas: 50, omitidas: 0, porCurso: [{ cursoId: 'algebra', correctas: 5, incorrectas: 1, omitidas: 0 }] },
    { examenId: 'demo-1', simulacroId: 'demo-s1', postulanteId: 'p1', puntajeCentesimos: 22000,
      correctas: 22, incorrectas: 78, omitidas: 0, esDemostracion: true,
      porCurso: [{ cursoId: 'algebra', correctas: 2, incorrectas: 4, omitidas: 0 }] },
    { examenId: 'demo-2', simulacroId: 'demo-s2', postulanteId: 'p1', puntajeCentesimos: 99000,
      correctas: 99, incorrectas: 1, omitidas: 0, esDemostracion: true,
      porCurso: [{ cursoId: 'fisica', correctas: 6, incorrectas: 0, omitidas: 0 }] },
  ];
  const casos = new ConsultarHistorialUseCase(async (_postulanteId, cursor) => cursor ? [] : filas,
    async ids => filas.filter(fila => ids.includes(fila.examenId)).map(fila => ({ id: fila.examenId,
      postulanteId: 'p1', simulacroId: fila.simulacroId, sedeId: 'central', cierre: new Date(0) })));
  await expect(casos.ejecutar('p1')).resolves.toMatchObject({
    porCurso: [{ cursoId: 'algebra', correctas: 5, incorrectas: 1 }], resultados: [{ examenId: 'real' }],
  });
  await expect(casos.ejecutar('p1', { simulacroId: 'demo-s1', incluirDemostracion: true })).resolves.toMatchObject({
    historial: [{ simulacroId: 'demo-s1', puntaje: 220, esDemostracion: true }],
    porCurso: [{ cursoId: 'algebra', correctas: 2, incorrectas: 4 }], resultados: [{ examenId: 'demo-1' }],
  });
});
