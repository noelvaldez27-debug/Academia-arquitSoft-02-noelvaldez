import { PostgresCiclosAcademicos } from './postgres-ciclos-academicos';

test('CA-U23 agrega el ciclo por membresía única, sede y carrera sin multiplicar auditorías', async () => {
  const detalle = {
    id: '11111111-1111-4111-8111-111111111111', nombre: 'Ciclo sintético',
    iniciaEl: '2026-01-01', terminaEl: '2026-06-30', cerradoEn: null,
    matricula: { total: 3, activos: 1, archivados: 1 },
    porSede: [{ sedeId: '2', sedeNombre: 'Hana', total: 2, activos: 1, archivados: 0 }],
    porCarrera: [{ carrera: 'MEDICINA', total: 2, activos: 1, archivados: 0 }],
  };
  const query = jest.fn().mockResolvedValue({ rows: [detalle] });
  const repo = new PostgresCiclosAcademicos({ query } as never);

  await expect(repo.consultar(detalle.id, '2')).resolves.toEqual(detalle);
  expect(query.mock.calls[0][1]).toEqual([detalle.id, '2']);
  expect(query.mock.calls[0][0]).toContain('GROUP BY sede_id, sede_nombre');
  expect(query.mock.calls[0][0]).toContain('GROUP BY carrera');
  expect(query.mock.calls[0][0]).toContain("ap.operacion = 'ARCHIVADO'");
  expect(query.mock.calls[0][0]).toContain('ap.creada_en <= pc.desvinculado_en');
  expect(query.mock.calls[0][0]).not.toContain('JOIN auditoria_postulantes');
});

test('CA-U23 devuelve null cuando el ciclo solicitado no existe', async () => {
  const repo = new PostgresCiclosAcademicos({ query: jest.fn().mockResolvedValue({ rows: [] }) } as never);
  await expect(repo.consultar('11111111-1111-4111-8111-111111111111')).resolves.toBeNull();
});

test('CA-VS02 protege intentos activos de un postulante del ciclo aunque el simulacro no esté vinculado', async () => {
  const query = jest.fn()
    .mockResolvedValueOnce({ rows: [{ cerradoEn: null }] })
    .mockResolvedValueOnce({ rows: [{ id: 'a' }] })
    .mockResolvedValueOnce({ rows: [{ id: 'p1' }] });
  const bd = { query };
  const cerrar = new PostgresCiclosAcademicos(bd);
  const activos = jest.fn().mockResolvedValue(true);
  await expect(cerrar.cerrar('c1', 'a', async () => false, activos)).rejects.toMatchObject({ name: 'ErrorConflicto' });
  expect(activos).toHaveBeenCalledWith(bd, ['p1']);
  expect(query).toHaveBeenCalledTimes(3);
});

test('CA-VS02 ni un cierre idempotente devuelve datos a un administrador revocado', async () => {
  const query = jest.fn()
    .mockResolvedValueOnce({ rows: [{ cerradoEn: new Date(0) }] })
    .mockResolvedValueOnce({ rows: [] });
  const cerrar = new PostgresCiclosAcademicos({ query });
  await expect(cerrar.cerrar('c1', 'a', async () => false, async () => false))
    .rejects.toMatchObject({ name: 'ErrorAccesoDenegado' });
  expect(query).toHaveBeenCalledTimes(2);
});
