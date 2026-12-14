import { PostgresResultadoRepository } from './postgres-resultado-repository';

it('CA-PR09 persiste sede nula/verificada sin cambiar el ID del examen ni su puntaje', async () => {
  const query = jest.fn().mockResolvedValue({ rows: [] });
  const repo = new PostgresResultadoRepository({ query });
  await repo.guardarSiNoExiste({
    examenId: 'examen-sintetico', postulanteId: 'postulante-sintetico', simulacroId: 'simulacro-sintetico',
    sedeId: 'sede-sintetica', puntajeCentesimos: 50_000, correctas: 1, incorrectas: 0, omitidas: 1,
    porCurso: [], detalle: [],
  });
  expect(query.mock.calls[0][0]).toContain('sede_id');
  expect(query.mock.calls[0][1]).toEqual([
    'examen-sintetico', 'postulante-sintetico', 'simulacro-sintetico', 'sede-sintetica', 50_000, 1, 0, 1, '[]', '[]', false,
  ]);
});
