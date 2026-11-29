import type { Pool } from 'pg';
import { PostgresOpcionesEstudiantes } from './postgres-opciones-estudiantes';

describe('PostgresOpcionesEstudiantes', () => {
  it('obtiene opciones globales de los catálogos actuales', async () => {
    const query = jest.fn().mockResolvedValueOnce({ rows: [{ carrera: 'MEDICINA' }] })
      .mockResolvedValueOnce({ rows: [{ id: 'ciclo-1', nombre: 'Ciclo sintético' }] });
    await expect(new PostgresOpcionesEstudiantes({ query } as unknown as Pick<Pool, 'query'>).listar()).resolves.toEqual({
      carreras: ['MEDICINA'], ciclos: [{ id: 'ciclo-1', nombre: 'Ciclo sintético' }],
    });
    expect(query.mock.calls[0][1]).toEqual([]);
    expect(query.mock.calls[1][1]).toEqual([]);
    expect(query.mock.calls[1][0]).toContain('ORDER BY ca.nombre, ca.id::text');
  });

  it('limita ambas consultas a la sede asignada', async () => {
    const query = jest.fn().mockResolvedValue({ rows: [] });
    await new PostgresOpcionesEstudiantes({ query } as unknown as Pick<Pool, 'query'>).listar('2');
    expect(query).toHaveBeenCalledTimes(2);
    for (const [sql, valores] of query.mock.calls) {
      expect(sql).toContain('u.sede_id = $1');
      expect(valores).toEqual([2]);
    }
  });
});
