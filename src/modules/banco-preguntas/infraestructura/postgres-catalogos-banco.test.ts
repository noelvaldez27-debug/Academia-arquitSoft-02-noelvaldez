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
