import { ErrorConflicto, TipoAsignacionDocente, Usuario } from '../dominio';
import { PostgresDocenteRepository } from './postgres-docente-repository';

function preparar() {
  const query = jest.fn();
  const cliente = { query, release: jest.fn() };
  const bd = { query, connect: jest.fn().mockResolvedValue(cliente) };
  return { repo: new PostgresDocenteRepository(bd as never), query, cliente };
}

test('CA-U26 obtiene curso único y sedes vigentes del docente', async () => {
  const { repo, query } = preparar();
  query.mockResolvedValueOnce({ rows: [{ docenteId: '701', cursoPrincipalId: 'algebra', activo: true, sedesActivas: ['3'] }] });
  await expect(repo.consultarAlcance('701')).resolves.toEqual({
    docenteId: '701', cursoPrincipalId: 'algebra', activo: true, sedesActivas: ['3'],
  });
  expect(query.mock.calls[0][0]).toContain('ds.desvinculado_en IS NULL');
  expect(query.mock.calls[0][1]).toEqual([701]);
});

test('CA-U26 enumera docentes activos en orden estable por ID sin DISTINCT', async () => {
  const { repo, query } = preparar();
  query.mockResolvedValueOnce({ rows: [{ id: '701' }] });
  await expect(repo.listarIdsPorCurso('algebra')).resolves.toEqual(['701']);
  expect(query.mock.calls[0][0]).not.toMatch(/SELECT\s+DISTINCT/i);
  expect(query.mock.calls[0][0]).toMatch(/ORDER BY u\.id/);
});

test('CA-U31 lista tipo de asignación junto con cada sede activa', async () => {
  const { repo, query } = preparar();
  query.mockResolvedValueOnce({ rows: [{ id: '3', nombre: 'Urin', tipoAsignacion: 'SEMINARIO_REFUERZO' }] });
  await expect(repo.listarSedesActivas('701')).resolves.toEqual([
    { id: '3', nombre: 'Urin', tipoAsignacion: 'SEMINARIO_REFUERZO' },
  ]);
  expect(query.mock.calls[0][0]).toContain('ds.tipo_asignacion AS "tipoAsignacion"');
});

test('CA-U32 trata el mismo tipo como idempotente y rechaza el cambio implícito', async () => {
  const { repo, query } = preparar();
  query.mockResolvedValueOnce({}) // BEGIN
    .mockResolvedValueOnce({ rowCount: 1, rows: [{ id: 701 }] })
    .mockResolvedValueOnce({ rows: [{ id: '10', sede_id: 3, tipo_asignacion: 'TITULAR_TEORIA' }] })
    .mockResolvedValueOnce({ rows: [], rowCount: 0 })
    .mockResolvedValueOnce({}); // COMMIT
  await expect(repo.vincularSede('701', '3', TipoAsignacionDocente.TitularTeoria, '900')).resolves.toBe('YA_VINCULADO');
  expect(query.mock.calls[3][0]).toContain('ON CONFLICT (docente_id, sede_id)');

  const segundo = preparar();
  segundo.query.mockResolvedValueOnce({})
    .mockResolvedValueOnce({ rowCount: 1, rows: [{ id: 701 }] })
    .mockResolvedValueOnce({ rows: [{ id: '10', sede_id: 3, tipo_asignacion: 'TITULAR_TEORIA' }] })
    .mockResolvedValueOnce({}); // ROLLBACK
  await expect(segundo.repo.vincularSede('701', '3', TipoAsignacionDocente.SeminarioRefuerzo, '900'))
    .rejects.toBeInstanceOf(ErrorConflicto);
  expect(segundo.query).toHaveBeenCalledTimes(4);
  expect(segundo.query.mock.calls[3][0]).toBe('ROLLBACK');
});

test('CA-U30 persiste cuenta, tipos por sede y auditoría en una transacción', async () => {
  const { repo, query, cliente } = preparar();
  query.mockResolvedValueOnce({}) // BEGIN
    .mockResolvedValueOnce({ rows: [{ id: '701' }], rowCount: 1 })
    .mockResolvedValueOnce({}); // COMMIT
  const docente = Usuario.crearDocente({ nombre: 'Docente Sintético', dni: '70000001',
    correo: '70000001@example.test', passwordHash: 'hash-ficticio', cursoPrincipalId: 'algebra' });
  await expect(repo.registrarNuevo(docente, [
    { sedeId: '2', tipoAsignacion: TipoAsignacionDocente.TitularTeoria },
    { sedeId: '3', tipoAsignacion: TipoAsignacionDocente.SeminarioRefuerzo },
  ], '900')).resolves.toMatchObject({ id: '701' });
  expect(query.mock.calls[1][0]).toContain('INSERT INTO docentes_sedes (docente_id, sede_id, tipo_asignacion)');
  expect(query.mock.calls[1][0]).toContain('auditoria_asignaciones_docentes');
  expect(query.mock.calls[1][1]).toEqual(['Docente Sintético', '70000001', '70000001@example.test', 'hash-ficticio', true,
    'algebra', [2, 3], ['TITULAR_TEORIA', 'SEMINARIO_REFUERZO'], 900]);
  expect(cliente.release).toHaveBeenCalledTimes(1);
});

test('CA-U31 traduce una colisión titular concurrente a conflicto seguro y revierte', async () => {
  const { repo, query } = preparar();
  const conflictoSql = Object.assign(new Error('detail interno'), {
    code: '23505', constraint: 'docentes_titularidades_sede_pkey',
  });
  query.mockResolvedValueOnce({}).mockRejectedValueOnce(conflictoSql).mockResolvedValueOnce({});
  const docente = Usuario.crearDocente({ nombre: 'Docente Sintético', dni: '70000002',
    correo: '70000002@example.test', passwordHash: 'hash-ficticio', cursoPrincipalId: 'algebra' });
  await expect(repo.registrarNuevo(docente, [
    { sedeId: '3', tipoAsignacion: TipoAsignacionDocente.TitularTeoria },
  ], '900')).rejects.toMatchObject({ name: 'ErrorConflicto', message: expect.not.stringContaining('detail interno') });
  expect(query.mock.calls[2][0]).toBe('ROLLBACK');
});

test('CA-U31 clasifica una fila legada bajo bloqueo y registra actor/auditoría', async () => {
  const { repo, query } = preparar();
  query.mockResolvedValueOnce({})
    .mockResolvedValueOnce({ rows: [{ id: '11', tipo_asignacion: 'PENDIENTE_CLASIFICACION' }] })
    .mockResolvedValueOnce({ rowCount: 1 })
    .mockResolvedValueOnce({ rowCount: 1 })
    .mockResolvedValueOnce({});
  await expect(repo.clasificarAsignacion('701', '4', TipoAsignacionDocente.TitularTeoria, '900')).resolves.toBe(true);
  expect(query.mock.calls[1][0]).toContain('FOR UPDATE OF ds');
  expect(query.mock.calls[3][1][2]).toBe('LEGADO_CLASIFICADO');
  expect(query.mock.calls[3][1]).toEqual(['11', 900, 'LEGADO_CLASIFICADO', 'PENDIENTE_CLASIFICACION', 'TITULAR_TEORIA']);
});

test('CA-U26 el cambio de curso propaga el conflicto de unicidad sin filtrar detalles internos', async () => {
  const { repo, query } = preparar();
  query.mockRejectedValueOnce(Object.assign(new Error('constraint detail'), {
    code: '23505', constraint: 'docentes_titularidades_sede_pkey',
  }));
  await expect(repo.cambiarCursoPrincipal('701', 'fisica')).rejects.toMatchObject({
    name: 'ErrorConflicto', message: expect.not.stringContaining('constraint detail'),
  });
});
