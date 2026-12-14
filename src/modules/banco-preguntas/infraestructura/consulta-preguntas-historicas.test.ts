import { crearConsultaNombresCursos, crearConsultaPreguntasHistoricas } from './postgres-version-simulacro';

test('CA-AE03 obtiene nombres de cursos en un lote para la recomendación', async () => {
  const rows = [{ id: 'c1', nombre: 'Álgebra' }];
  const query = jest.fn().mockResolvedValue({ rows });
  const consultar = crearConsultaNombresCursos({ query });
  expect(await consultar([])).toEqual([]);
  expect(await consultar(['c1', 'no-existe'])).toEqual(rows);
  expect(query).toHaveBeenCalledTimes(1);
  expect(query).toHaveBeenCalledWith(expect.stringContaining('ANY($1::text[])'), [['c1', 'no-existe']]);
});

test('CA-AE09 usa el snapshot congelado y solo entrega metadatos visibles, sin consultar claves', async () => {
  const pregunta = {
    id: 'p1', cursoId: 'c1', enunciado: 'Pregunta',
    alternativas: { A: 'Uno', B: 'Dos', C: 'Tres', D: 'Cuatro', E: 'Cinco' },
  };
  const query = jest.fn().mockResolvedValue({ rows: [
    { simulacroId: 's1', preguntaId: 'p1', cursoId: 'c1', enunciado: pregunta.enunciado,
      alternativas: pregunta.alternativas, tema: { id: 't1', nombre: 'Nombre historico' } },
    { simulacroId: 's2', preguntaId: 'p1', cursoId: 'c1', enunciado: pregunta.enunciado,
      alternativas: pregunta.alternativas, tema: null },
    { simulacroId: 's3', preguntaId: 'p1', cursoId: 'c1', enunciado: pregunta.enunciado,
      alternativas: pregunta.alternativas, tema: { id: 't1', nombre: 'Nombre historico' } },
  ] });
  const consultar = crearConsultaPreguntasHistoricas({ query });
  expect(await consultar([])).toEqual([]);
  const [primera, segunda, tercera] = await consultar(['s1', 's2', 's3']);
  expect(query).toHaveBeenCalledTimes(1);
  expect(primera).toMatchObject({ simulacroId: 's1', preguntaId: 'p1', cursoId: 'c1' });
  expect(primera).not.toHaveProperty('correcta');
  expect(primera).not.toHaveProperty('alternativas');
  expect(primera.tema).toEqual({ id: 't1', nombre: 'Nombre historico' });
  expect(segunda.tema).toBeNull();
  expect(primera.huellaInterna).not.toBe(segunda.huellaInterna);
  expect(primera.huellaInterna).toBe(tercera.huellaInterna);
  expect(query.mock.calls[0][0]).toContain("p.item->'alternativas'");
  expect(query.mock.calls[0][0]).not.toContain('correcta');
});
