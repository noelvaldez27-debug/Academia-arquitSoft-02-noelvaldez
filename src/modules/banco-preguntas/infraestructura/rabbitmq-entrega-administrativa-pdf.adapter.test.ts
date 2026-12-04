import type { ConfirmChannel } from 'amqplib';
import type { Pool } from 'pg';
import { COLA_ENTREGAS_ADMINISTRATIVAS_PDF, RabbitmqEntregaAdministrativaPdfAdapter } from './rabbitmq-entrega-administrativa-pdf.adapter';

test('CA-BP13 publica únicamente el ID y marca el outbox tras la confirmación del broker', async () => {
  const cliente = { query: jest.fn().mockResolvedValueOnce({}).mockResolvedValueOnce({ rows: [{ entrega_id: '12345678-1234-1234-1234-123456789012', intentos: 0 }] })
    .mockResolvedValueOnce({}), release: jest.fn() };
  const pool = { connect: jest.fn().mockResolvedValue(cliente) } as unknown as Pool;
  const sendToQueue = jest.fn((_queue, _body, _options, confirm) => confirm(null));
  const adapter = new RabbitmqEntregaAdministrativaPdfAdapter(pool);
  await adapter.publicarPendiente({ sendToQueue } as unknown as ConfirmChannel);
  const [, body, options] = sendToQueue.mock.calls[0];
  expect(sendToQueue.mock.calls[0][0]).toBe(COLA_ENTREGAS_ADMINISTRATIVAS_PDF);
  expect(JSON.parse((body as Buffer).toString())).toEqual({ entregaId: '12345678-1234-1234-1234-123456789012' });
  expect(options).toMatchObject({ persistent: true, contentType: 'application/json' });
  expect(cliente.query.mock.calls[2][0]).toContain('UPDATE envios_entregas_administrativas_pdf');
  expect(cliente.query.mock.calls[3][0]).toBe('COMMIT');
});

test('conserva el outbox pendiente si RabbitMQ no confirma el mensaje', async () => {
  const cliente = { query: jest.fn().mockResolvedValueOnce({}).mockResolvedValueOnce({ rows: [{ entrega_id: '12345678-1234-1234-1234-123456789012', intentos: 0 }] })
    .mockResolvedValueOnce({}), release: jest.fn() };
  const pool = { connect: jest.fn().mockResolvedValue(cliente) } as unknown as Pool;
  const sendToQueue = jest.fn((_queue, _body, _options, confirm) => confirm(new Error('broker sintético')));
  const adapter = new RabbitmqEntregaAdministrativaPdfAdapter(pool);
  await expect(adapter.publicarPendiente({ sendToQueue } as unknown as ConfirmChannel)).rejects.toThrow('broker sintético');
  expect(cliente.query.mock.calls.at(-1)?.[0]).toBe('ROLLBACK');
  expect(cliente.query.mock.calls.some(([sql]) => String(sql).includes('UPDATE envios_entregas_administrativas_pdf'))).toBe(false);
});
