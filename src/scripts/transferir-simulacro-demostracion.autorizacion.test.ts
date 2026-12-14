import { Pool } from 'pg';
import { transferirDemo01OperativaAutorizada } from './transferir-simulacro-demostracion';

it('CA-TD-SEG bloquea la transferencia operativa salvo origen, destino y confirmación exactos', async () => {
  const origen = { query: jest.fn().mockResolvedValue({ rows: [{ nombre: 'evalua_transfer_demo_test_copy' }] }) } as unknown as Pool;
  const destino = { query: jest.fn().mockResolvedValue({ rows: [{ nombre: 'evalua_net' }] }) } as unknown as Pool;
  await expect(transferirDemo01OperativaAutorizada(origen, destino, 'CONFIRMO-TRANSFERENCIA-DEMO-01'))
    .rejects.toThrow('fuente DEMO exacta');
  expect(origen.query).toHaveBeenCalledTimes(1);
  expect(destino.query).toHaveBeenCalledTimes(1);

  (origen.query as jest.Mock).mockResolvedValueOnce({ rows: [{ nombre: 'evalua_net_banco54_demo_20261212' }] });
  await expect(transferirDemo01OperativaAutorizada(origen, destino, undefined))
    .rejects.toThrow('fuente DEMO exacta');
  expect(destino.query).toHaveBeenCalledTimes(2);
});
