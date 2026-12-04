import { PostgresExamenRepository } from './postgres-examen-repository';

it('usa una lectura sin bloqueo para GET y conserva FOR UPDATE para operaciones coordinadas', async () => {
  const query = jest.fn().mockResolvedValue({ rows: [] });
  const repo = new PostgresExamenRepository({ query });

  await repo.buscarParaLectura('examen-sintetico');
  expect(query.mock.calls[0][0]).not.toMatch(/FOR\s+UPDATE/i);
  expect(query.mock.calls[0][1]).toEqual(['examen-sintetico']);

  await repo.buscar('examen-sintetico');
  expect(query.mock.calls[1][0]).toMatch(/FOR\s+UPDATE/i);
  expect(query.mock.calls[1][1]).toEqual(['examen-sintetico']);
});
