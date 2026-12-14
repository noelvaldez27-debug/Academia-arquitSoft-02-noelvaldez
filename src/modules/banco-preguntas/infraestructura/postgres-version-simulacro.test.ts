import { PostgresVersionSimulacro } from './postgres-version-simulacro';
import { DISTRIBUCION_SIMULACRO_INTEGRAL } from '../dominio/distribucion-simulacro-integral';

it('CA-PR01 lee exclusivamente la versión congelada y conserva el orden y curso', async () => {
  const query = jest.fn().mockResolvedValueOnce({ rows: [] }).mockResolvedValueOnce({ rows: [{
    preguntas: [
      { id: 'p2', cursoId: 'c1', correcta: 'E', enunciado: 'Dos' },
      { id: 'p1', cursoId: 'c2', correcta: 'A', enunciado: 'Uno' },
    ],
  }] });
  const versiones = new PostgresVersionSimulacro({ query });
  await expect(versiones.claveCongelada('s')).resolves.toBeNull();
  await expect(versiones.claveCongelada('s')).resolves.toEqual([
    { preguntaId: 'p2', cursoId: 'c1', correcta: 'E' },
    { preguntaId: 'p1', cursoId: 'c2', correcta: 'A' },
  ]);
  expect(query).toHaveBeenCalledTimes(2);
  expect(query).toHaveBeenCalledWith(expect.stringContaining('FROM versiones_simulacro'), ['s']);
});

it('el snapshot puede transportar Actualidad como categoría independiente sin catálogo de cursos', async () => {
  const query = jest.fn().mockResolvedValueOnce({ rows: [{ preguntas: [
    { id:'actualidad-sintetica', cursoId:'actualidad', categoriaId:'actualidad', correcta:'D' },
  ] }] });
  const versiones = new PostgresVersionSimulacro({ query });
  await expect(versiones.claveCongelada('simulacro-integral')).resolves.toEqual([
    { preguntaId:'actualidad-sintetica', cursoId:'actualidad', correcta:'D' },
  ]);
});

it('serializa la congelación del simulacro con la selección de preguntas', async () => {
  const query = jest.fn()
    .mockResolvedValueOnce({ rows: [{ id: 's' }] })
    .mockResolvedValueOnce({ rows: [] })
    .mockResolvedValueOnce({ rows: [{
      id: 's', nombre: 'Simulacro sintético', duracionMinutos: 30,
      preguntas: [{ id: 'p', cursoId: 'algebra', enunciado: 'Pregunta sintética', alternativas: { A: 'a', B: 'b', C: 'c', D: 'd', E: 'e' },
        visuales: { enunciado: [{ tipo: 'formula', texto: 'x+1' }] }, correcta: 'A' }],
    }] });
  const consulta = new PostgresVersionSimulacro({ query });
  await expect(consulta.congelar('s')).resolves.toMatchObject({
    id: 's', nombre: 'Simulacro sintético', preguntas: [{ id: 'p', cursoId: 'algebra', visuales: { enunciado: [{ tipo: 'formula', texto: 'x+1' }] } }],
  });
  expect(query.mock.calls[0][0]).toContain('FOR UPDATE');
  expect(query.mock.calls[0][1]).toEqual(['s']);
  expect(query.mock.calls[2][0]).toContain("v.estado='VALIDADA'");
  expect(query.mock.calls[2][0]).toContain('seleccion_preguntas_simulacro');
  expect(query.mock.calls[2][0]).toContain("'visuales',v.contenido->'visuales'");
});

it('lee la fecha y marca DEMO del snapshot inmutable para proyectar el PDF y el solucionario', async () => {
  const preguntas = DISTRIBUCION_SIMULACRO_INTEGRAL.flatMap(categoria =>
    Array.from({ length: categoria.cantidad }, (_, indice) => ({
      id: `${categoria.codigo}-${indice + 1}`, cursoId: categoria.codigo, enunciado: `Pregunta ${categoria.codigo} ${indice + 1}`,
      alternativas: { A: 'a', B: 'b', C: 'c', D: 'd', E: 'e' }, correcta: 'C',
    })));
  const query = jest.fn().mockResolvedValue({ rows: [{ id: 'demo', nombre: 'Demo aislado', sedeId: '1',
    inicioProgramado: new Date('2026-12-13T15:00:00.000Z'), esDemostracion: true, preguntas }] });
  const salida = await new PostgresVersionSimulacro({ query }).solucionarioCongelado('demo');
  expect(query).toHaveBeenCalledWith(expect.stringContaining('es_demostracion AS "esDemostracion"'), ['demo']);
  expect(salida).toMatchObject({ simulacroId: 'demo', fechaSimulacro: new Date('2026-12-13T15:00:00.000Z'), esDemostracion: true });
  expect(salida?.preguntas).toHaveLength(100);
});
