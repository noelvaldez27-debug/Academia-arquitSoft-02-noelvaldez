import { crearConsultasCicloParaRendicion } from './consultas-ciclo-rendicion';

test('CA-RE07 deriva matrícula en el snapshot desde la membresía del ciclo y conserva condición explícita', async () => {
  const bd = {
    query: jest.fn().mockResolvedValue({ rows: [
      { postulanteId: '10', sedeId: '2', carrera: 'MEDICINA', condicion: 'MATRICULADO' },
      { postulanteId: '11', sedeId: '2', carrera: 'DERECHO', condicion: 'LIBRE' },
    ] }),
  };
  const consulta = crearConsultasCicloParaRendicion(bd);
  await expect(consulta.habilitados('ciclo-sintetico')).resolves.toEqual([
    { postulanteId: '10', sedeId: '2', carrera: 'MEDICINA', condicion: 'MATRICULADO' },
    { postulanteId: '11', sedeId: '2', carrera: 'DERECHO', condicion: 'LIBRE' },
  ]);
  expect(bd.query).toHaveBeenCalledWith(expect.stringContaining("COALESCE(u.condicion, 'MATRICULADO')"), ['ciclo-sintetico']);
  expect(bd.query.mock.calls[0][0]).toContain('pc.desvinculado_en IS NULL');
});
