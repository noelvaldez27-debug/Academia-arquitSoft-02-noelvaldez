import { Pool, PoolClient } from 'pg';
import { PostgresCuadernilloRepository } from './postgres-cuadernillo-repository';

function preparar() {
  const query = jest.fn();
  const cliente = { query, release: jest.fn() } as unknown as PoolClient;
  const bd = { connect: jest.fn().mockResolvedValue(cliente) } as unknown as Pool;
  return { repositorio: new PostgresCuadernilloRepository(bd), query };
}

test('CA-BP12 arma el cuadernillo previo a publicar con la selección vigente y sin consultar claves', async () => {
  const { repositorio, query } = preparar();
  query.mockResolvedValueOnce({}) // BEGIN
    .mockResolvedValueOnce({ rows: [{ id: 'simulacro-sintetico', nombre: 'Simulacro sintético', sedeId: '4', publicado: false, snapshot: null }] })
    .mockResolvedValueOnce({ rows: [{ cursoId: 'algebra', cursoNombre: 'Álgebra', enunciado: 'Ecuación sintética',
      alternativas: { A: '1', B: '2', C: '3', D: '4', E: '5' }, tema: null,
      visuales: { enunciado: [{ tipo: 'formula', texto: 'x+1' }] } }] })
    .mockResolvedValueOnce({ rows: [{ cursoId: 'actualidad', cursoNombre: 'Actualidad', enunciado: 'Noticia sintética',
      alternativas: { A: '1', B: '2', C: '3', D: '4', E: '5' }, tema: null, visuales: null }] })
    .mockResolvedValueOnce({}); // COMMIT
  await expect(repositorio.consultar('simulacro-sintetico', '4')).resolves.toMatchObject({
    sedeId: '4', publicado: false, cursos: [
      { id: 'algebra', nombre: 'Álgebra', preguntas: [{ enunciado: 'Ecuación sintética',
        visuales: { enunciado: [{ tipo: 'formula', texto: 'x+1' }] } }] },
      { id: 'actualidad', nombre: 'Actualidad', preguntas: [{ enunciado: 'Noticia sintética' }] },
    ],
  });
  expect(query.mock.calls[1][0]).toContain('c.sede_id = $2::integer');
  expect(query.mock.calls[2][0]).toContain("v.contenido->'alternativas'");
  expect(query.mock.calls[2][0]).toContain("v.contenido->'visuales'");
  expect(query.mock.calls[2][0]).not.toMatch(/correcta|clave/i);
  expect(query.mock.calls[2][0]).toContain('array_position($3::text[], s.curso_id)');
  expect(query.mock.calls[3][0]).toContain('seleccion_preguntas_actualidad_simulacro');
});

test('CA-BP12 toma el snapshot congelado tras la publicación y omite su campo correcta', async () => {
  const { repositorio, query } = preparar();
  query.mockResolvedValueOnce({}) // BEGIN
    .mockResolvedValueOnce({ rows: [{ id: 'simulacro-sintetico', nombre: 'Simulacro sintético', sedeId: '4', publicado: true,
      snapshot: [
        { id: 'pregunta-sintetica', cursoId: 'algebra', enunciado: 'Pregunta congelada',
          alternativas: { A: 'a', B: 'b', C: 'c', D: 'd', E: 'e' }, correcta: 'E' },
        { id: 'actualidad-sintetica', cursoId: 'actualidad', categoriaId: 'actualidad', enunciado: 'Actualidad congelada',
          alternativas: { A: 'a', B: 'b', C: 'c', D: 'd', E: 'e' }, correcta: 'B' },
      ] }] })
    .mockResolvedValueOnce({ rows: [{ id: 'algebra', nombre: 'Álgebra', orden: 1 }] })
    .mockResolvedValueOnce({}); // COMMIT
  const resultado = await repositorio.consultar('simulacro-sintetico');
  expect(resultado?.publicado).toBe(true);
  expect(resultado?.cursos[0].preguntas[0]).not.toHaveProperty('correcta');
  expect(resultado?.cursos[1]).toMatchObject({ id: 'actualidad', nombre: 'Actualidad' });
  expect(JSON.stringify(resultado)).not.toContain('correcta');
});

test('CA-RE10 conserva en el cuadernillo el orden RF50 del snapshot, no el orden del catálogo', async () => {
  const { repositorio, query } = preparar();
  const pregunta = (cursoId: string, enunciado: string) => ({ id: enunciado, cursoId, enunciado,
    alternativas: { A: 'a', B: 'b', C: 'c', D: 'd', E: 'e' }, correcta: 'A' });
  query.mockResolvedValueOnce({}) // BEGIN
    .mockResolvedValueOnce({ rows: [{ id: 'simulacro-sintetico', nombre: 'Simulacro sintético', sedeId: '4', publicado: true,
      snapshot: [pregunta('geografia', 'Pregunta 79'), pregunta('algebra', 'Pregunta 31'),
        pregunta('actualidad', 'Pregunta 96')] }] })
    .mockResolvedValueOnce({ rows: [{ id: 'algebra', nombre: 'Álgebra', orden: 1 },
      { id: 'geografia', nombre: 'Geografía', orden: 2 }] })
    .mockResolvedValueOnce({}); // COMMIT

  const resultado = await repositorio.consultar('simulacro-sintetico');

  expect(resultado?.cursos.map(curso => curso.id)).toEqual(['geografia', 'algebra', 'actualidad']);
  expect(resultado?.cursos.flatMap(curso => curso.preguntas.map(p => p.enunciado)))
    .toEqual(['Pregunta 79', 'Pregunta 31', 'Pregunta 96']);
  expect(JSON.stringify(resultado)).not.toContain('"correcta"');
});

test('el administrador de sede solo obtiene configuración de su sede; legados sin sede quedan excluidos', async () => {
  const { repositorio, query } = preparar();
  query.mockResolvedValueOnce({}) // BEGIN
    .mockResolvedValueOnce({ rows: [] })
    .mockResolvedValueOnce({}); // COMMIT
  await expect(repositorio.consultar('simulacro-sintetico', '9')).resolves.toBeNull();
  expect(query.mock.calls[1][0]).toContain('c.sede_id IS NOT NULL');
  expect(query.mock.calls[1][1]).toEqual(['simulacro-sintetico', '9']);
});
