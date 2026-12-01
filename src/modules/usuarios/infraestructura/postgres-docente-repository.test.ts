import { PostgresDocenteRepository } from './postgres-docente-repository';
import { Usuario } from '../dominio/usuario';

test('CA-U26 devuelve curso principal y solo sedes activas por el ID entero docente', async () => {
  const query = jest.fn().mockResolvedValue({ rows: [{ docenteId: '701', cursoPrincipalId: 'algebra', activo: true, sedesActivas: ['3'] }] });
  await expect(new PostgresDocenteRepository({ query }).consultarAlcance('701')).resolves.toEqual({
    docenteId: '701', cursoPrincipalId: 'algebra', activo: true, sedesActivas: ['3'],
  });
  expect(query.mock.calls[0][0]).toContain('ds.docente_id = u.id');
  expect(query.mock.calls[0][0]).toContain('ds.desvinculado_en IS NULL');
  expect(query.mock.calls[0][0]).toContain('u.activo');
  expect(query.mock.calls[0][1]).toEqual([701]);
});

test('CA-U26 el listado por curso requiere docente activo y vínculo de sede vigente', async () => {
  const query = jest.fn().mockResolvedValue({ rows: [{ id: '701' }] });
  await expect(new PostgresDocenteRepository({ query }).listarIdsPorCurso('algebra')).resolves.toEqual(['701']);
  expect(query.mock.calls[0][0]).toContain("u.curso_principal_id = $1 AND u.activo");
  expect(query.mock.calls[0][0]).toContain('ds.desvinculado_en IS NULL');
  expect(query.mock.calls[0][0]).not.toMatch(/SELECT\s+DISTINCT/i);
  expect(query.mock.calls[0][0]).toMatch(/ORDER BY u\.id/);
});

test('CA-U26 vincula una sola vez y mantiene el ID sede como entero', async () => {
  const query = jest.fn().mockResolvedValue({ rows: [{ existeDocente: true, vinculado: false }] });
  await expect(new PostgresDocenteRepository({ query }).vincularSede('701', '3')).resolves.toBe('YA_VINCULADO');
  expect(query.mock.calls[0][0]).toContain('ON CONFLICT (docente_id, sede_id) WHERE desvinculado_en IS NULL DO NOTHING');
  expect(query.mock.calls[0][1]).toEqual([701, 3]);
});

test('CA-U26 cierra el vínculo activo sin borrar la fila histórica', async () => {
  const query = jest.fn().mockResolvedValue({ rowCount: 1, rows: [] });
  await expect(new PostgresDocenteRepository({ query }).desvincularSede('701', '3')).resolves.toBe(true);
  expect(query.mock.calls[0][0]).toContain('SET desvinculado_en = CURRENT_TIMESTAMP');
  expect(query.mock.calls[0][0]).toContain('ds.desvinculado_en IS NULL');
});

test('CA-U26 actualiza solo el curso principal de una cuenta docente', async () => {
  const query = jest.fn().mockResolvedValue({ rowCount: 1, rows: [] });
  await expect(new PostgresDocenteRepository({ query }).cambiarCursoPrincipal('701', 'fisica')).resolves.toBe(true);
  expect(query.mock.calls[0][0]).toContain("WHERE id = $1 AND rol = 'DOCENTE'");
  expect(query.mock.calls[0][1]).toEqual([701, 'fisica']);
});

test('CA-U30 crea la cuenta y todos sus vínculos iniciales en una sola sentencia', async () => {
  const query = jest.fn().mockResolvedValue({ rows: [{ id: '701' }] });
  const docente = Usuario.crearDocente({ nombre: 'Docente Sintético', dni: '70000001',
    correo: '70000001@sofia.edu', passwordHash: 'hash-ficticio', cursoPrincipalId: 'algebra' });
  await expect(new PostgresDocenteRepository({ query }).registrarNuevo(docente, ['2', '3'])).resolves.toMatchObject({ id: '701' });
  expect(query.mock.calls[0][0]).toContain('INSERT INTO usuarios');
  expect(query.mock.calls[0][0]).toContain('INSERT INTO docentes_sedes');
  expect(query.mock.calls[0][0]).toContain('ON CONFLICT DO NOTHING');
  expect(query.mock.calls[0][0]).toContain('unnest($7::integer[])');
  expect(query.mock.calls[0][1]).toEqual(['Docente Sintético', '70000001', '70000001@sofia.edu', 'hash-ficticio', true, 'algebra', [2, 3]]);
});

test('CA-U26 devuelve conflicto por DNI concurrente sin depender de una excepción SQL', async () => {
  const query = jest.fn().mockResolvedValue({ rows: [] });
  const docente = Usuario.crearDocente({ nombre: 'Docente Sintético', dni: '70000001',
    correo: '70000001@sofia.edu', passwordHash: 'hash-ficticio', cursoPrincipalId: 'algebra' });
  await expect(new PostgresDocenteRepository({ query }).registrarNuevo(docente, ['3']))
    .rejects.toMatchObject({ name: 'ErrorConflicto' });
  expect(query.mock.calls[0][0]).toContain('ON CONFLICT DO NOTHING');
});

test('CA-U30 agrega varias sedes a un docente existente en una sentencia idempotente', async () => {
  const query = jest.fn().mockResolvedValue({ rows: [{ existeDocente: true }] });
  await expect(new PostgresDocenteRepository({ query }).vincularSedes('701', ['2', '3'])).resolves.toBe(true);
  expect(query.mock.calls[0][0]).toContain('unnest($2::integer[])');
  expect(query.mock.calls[0][0]).toContain('ON CONFLICT (docente_id, sede_id) WHERE desvinculado_en IS NULL DO NOTHING');
  expect(query.mock.calls[0][1]).toEqual([701, [2, 3]]);
});

test('HU32 lista solo las sedes propias activas con identificador y nombre', async () => {
  const query = jest.fn().mockResolvedValue({ rows: [{ id: '3', nombre: 'Hana' }] });
  await expect(new PostgresDocenteRepository({ query }).listarSedesActivas('701')).resolves.toEqual([
    { id: '3', nombre: 'Hana' },
  ]);
  expect(query.mock.calls[0][0]).toContain('JOIN usuarios u ON u.id = ds.docente_id');
  expect(query.mock.calls[0][0]).toContain('ds.desvinculado_en IS NULL');
  expect(query.mock.calls[0][0]).toContain("u.rol = 'DOCENTE' AND u.activo");
  expect(query.mock.calls[0][1]).toEqual([701]);
});
