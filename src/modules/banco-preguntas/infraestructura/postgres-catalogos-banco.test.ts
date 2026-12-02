import type { Pool } from 'pg';
import { crearCatalogosBanco } from './postgres-catalogos-banco';

test('el listado de cursos consulta solo el catálogo oficial y respeta el orden canónico antes de paginar', async () => {
  const query = jest.fn().mockResolvedValue({ rows: [{ id: 'id-algebra', nombre: 'Álgebra' }] });
  const consultas = crearCatalogosBanco({ query } as unknown as Pick<Pool, 'query'>);
  await expect(consultas.cursos({ pagina: 1, limite: 10, q: '' }))
    .resolves.toEqual([{ id: 'id-algebra', nombre: 'Álgebra' }]);
  expect(query).toHaveBeenCalledWith(expect.stringContaining('catalogo_oficial_cursos_banco'), ['', 11, 0]);
  expect(query.mock.calls[0][0]).toContain('ORDER BY oficial.orden, c.id LIMIT $2 OFFSET $3');
});

test('RF39 la opción docente consulta solo nombre y cantidad de preguntas del curso permitido', async () => {
  const query = jest.fn().mockResolvedValue({ rows: [{
    id: 'simulacro-sintetico', nombre: 'Simulacro sintético', duracionMinutos: 45, cantidadPreguntas: 3,
  }] });
  const consultas = crearCatalogosBanco({ query } as unknown as Pick<Pool, 'query'>);
  await expect(consultas.simulacrosDocente('curso-algebra', { pagina: 2, limite: 10, q: 'sintético' })).resolves.toEqual([{
    id: 'simulacro-sintetico', nombre: 'Simulacro sintético', duracionMinutos: 45, cantidadPreguntas: 3,
  }]);
  expect(query.mock.calls[0][0]).toContain('p.curso_id = $1');
  expect(query.mock.calls[0][0]).toContain('count(p.id)::integer');
  expect(query.mock.calls[0][0]).toContain('ORDER BY c.nombre, c.id LIMIT $3 OFFSET $4');
  expect(query.mock.calls[0][0]).not.toContain('p.contenido');
  expect(query.mock.calls[0][1]).toEqual(['curso-algebra', 'sintético', 11, 10]);
});

test('RF39 lista opciones administrativas por nombre e IDs solo para referencia interna', async () => {
  const query = jest.fn().mockResolvedValue({ rows: [{
    id: 'simulacro-sintetico', nombre: 'Verano 2027', sedeId: '4', duracionMinutos: 45, cantidadPreguntas: 12,
    inicioProgramado: null, finProgramado: null,
  }] });
  const consultas = crearCatalogosBanco({ query } as unknown as Pick<Pool, 'query'>);
  await expect(consultas.simulacrosOpciones({ pagina: 1, limite: 20, q: '' }, '4')).resolves.toEqual([{
    id: 'simulacro-sintetico', nombre: 'Verano 2027', sedeId: '4', duracionMinutos: 45, cantidadPreguntas: 12,
    inicioProgramado: null, finProgramado: null,
  }]);
  expect(query.mock.calls[0][0]).toContain('ORDER BY nombre, id LIMIT $2 OFFSET $3');
  expect(query.mock.calls[0][0]).toContain('sede_id = $4');
  expect(query.mock.calls[0][0]).toContain('sede_id IS NOT NULL');
  expect(query.mock.calls[0][1]).toEqual(['', 21, 0, 4]);
});

test('HU32 expone solo tema y enunciado del curso docente, sin alternativas ni claves', async () => {
  const query = jest.fn()
    .mockResolvedValueOnce({ rows: [{ id: 'tema-sintetico', nombre: 'Álgebra' }] })
    .mockResolvedValueOnce({ rows: [{ id: 'pregunta-sintetica', enunciado: 'Ecuación ficticia', temaId: 'tema-sintetico' }] });
  const consultas = crearCatalogosBanco({ query } as unknown as Pick<Pool, 'query'>);
  await expect(consultas.temasDocente('algebra')).resolves.toEqual([{ id: 'tema-sintetico', nombre: 'Álgebra' }]);
  await expect(consultas.preguntasDocente('algebra')).resolves.toEqual([{
    id: 'pregunta-sintetica', enunciado: 'Ecuación ficticia', temaId: 'tema-sintetico',
  }]);
  expect(query.mock.calls[1][0]).toContain("contenido->>'enunciado'");
  expect(query.mock.calls[1][0]).not.toMatch(/correcta|alternativas/);
  expect(query.mock.calls.every(([, parametros]) => JSON.stringify(parametros) === '["algebra"]')).toBe(true);
});
