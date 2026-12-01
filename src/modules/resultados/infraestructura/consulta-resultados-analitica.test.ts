import { PostgresResultadoRepository } from './postgres-resultado-repository';

test('CA-PR09/CA-AE05 pagina resultados por simulacro y sede sin clasificar historia desconocida', async () => {
  const resultado = { examenId: 'e2', simulacroId: 's1', sedeId: 'sede-sintetica' };
  const query = jest.fn().mockResolvedValue({ rows: [resultado] });
  const repositorio = new PostgresResultadoRepository({ query });
  expect(await repositorio.listarParaAnalitica(undefined, 'e1', 'sede-sintetica')).toEqual([resultado]);
  expect(await repositorio.listarParaAnalitica('s1', 'e1', 'sede-sintetica')).toEqual([resultado]);
  expect(query).toHaveBeenNthCalledWith(1,
    expect.stringContaining('sede_id = $2'), ['e1', 'sede-sintetica']);
  expect(query).toHaveBeenNthCalledWith(2,
    expect.stringContaining('simulacro_id = $1 AND examen_id > $2'), ['s1', 'e1', 'sede-sintetica']);
});
