import { PostgresImportacionExamenRepository } from './postgres-importacion-examen.repository';

test('conserva el ID de entrega requerido para consultar el original de una importación', async () => {
  const fila = {
    id: '10ab1358-6dd5-4a61-af99-de1b24bf1984',
    entregaId: 'e3f2b4ba-102b-42fe-9237-a6958fa61a13',
    simulacroId: 'simulacro-uns-ch-2027-i',
    sedeId: '3',
    sha256: '353b3e9aec08f4e7aaff46d318eff01e5ebea133c2990f263fe5e5ef30c758d2',
    versionExtractor: 'pdf-spatial-2',
    estadoImportacion: 'RECIBIDA',
    estadoProcesamiento: 'PENDIENTE_REVISION',
    canceladaPor: null,
    canceladaEn: null,
    propuestaId: null,
  };
  const bd = { query: jest.fn().mockResolvedValue({ rows: [fila] }) };
  const repo = new PostgresImportacionExamenRepository(bd as never, () => 'id-sintetico');

  const resultado = await repo.consultar(fila.id, ['3']);

  expect(resultado).toMatchObject({
    id: fila.id,
    entregaId: fila.entregaId,
    simulacroId: fila.simulacroId,
    sedeId: fila.sedeId,
  });
  expect(bd.query).toHaveBeenCalledWith(expect.stringContaining('i.entrega_id AS "entregaId"'), [fila.id, [3]]);
});
