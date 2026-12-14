import { crearConsultaRequierePadron } from './consulta-requiere-padron';

test('el endpoint de recuperación solo reconoce simulacros publicados que requieren padrón', async () => {
  const query = jest.fn().mockResolvedValueOnce({ rows: [{ requiere_padron: true }] })
    .mockResolvedValueOnce({ rows: [{ requiere_padron: false }] }).mockResolvedValueOnce({ rows: [] });
  const consulta = crearConsultaRequierePadron({ query } as never);

  await expect(consulta('publicado-sin-padron')).resolves.toBe(true);
  await expect(consulta('borrador')).resolves.toBe(false);
  await expect(consulta('inexistente')).resolves.toBeNull();
  expect(query.mock.calls[0][0]).toContain('EXISTS');
  expect(query.mock.calls[0][0]).toContain('FROM versiones_simulacro');
  expect(query.mock.calls.map(([_, values]) => values)).toEqual([
    ['publicado-sin-padron'], ['borrador'], ['inexistente'],
  ]);
});
