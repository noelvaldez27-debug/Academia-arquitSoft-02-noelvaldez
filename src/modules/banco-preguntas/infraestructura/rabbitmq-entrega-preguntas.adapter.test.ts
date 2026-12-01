import { ConfirmChannel } from 'amqplib';
import { Pool } from 'pg';
import { COLA_ENTREGAS_PREGUNTAS, RabbitmqEntregaPreguntasAdapter } from './rabbitmq-entrega-preguntas.adapter';

function preparar() {
  const bd = { query: jest.fn(), release: jest.fn() };
  bd.query.mockResolvedValue({}).mockResolvedValueOnce({}).mockResolvedValueOnce({ rows: [{ entrega_id: 'entrega-sintetica' }] });
  const adapter = new RabbitmqEntregaPreguntasAdapter({ connect: async () => bd } as unknown as Pool);
  const enviar = jest.fn();
  return { bd, adapter, enviar, canal: { sendToQueue: enviar } as unknown as ConfirmChannel };
}

test('CA-BP11 publica solo el identificador opaco en un mensaje durable tras confirmar Rabbit', async () => {
  const { bd, adapter, enviar, canal } = preparar();
  enviar.mockImplementation((cola, cuerpo, opciones, confirmar) => {
    expect(cola).toBe(COLA_ENTREGAS_PREGUNTAS);
    expect(JSON.parse(cuerpo.toString())).toEqual({ entregaId: 'entrega-sintetica' });
    expect(cuerpo.toString()).not.toContain('correcta');
    expect(opciones.persistent).toBe(true);
    expect(bd.query).toHaveBeenCalledTimes(2);
    confirmar(null);
  });
  await adapter.publicarPendiente(canal);
  expect(bd.query.mock.calls[2][0]).toContain('SET publicado = true');
  expect(bd.query.mock.calls[2][0]).toContain('intentos = intentos + 1');
  expect(bd.query).toHaveBeenLastCalledWith('COMMIT');
});

test('CA-BP11 conserva outbox pendiente si falla la confirmación del broker', async () => {
  const { bd, adapter, enviar, canal } = preparar();
  enviar.mockImplementation((_cola, _cuerpo, _opciones, confirmar) => confirmar(new Error('broker sintético')));
  await expect(adapter.publicarPendiente(canal)).rejects.toThrow('broker sintético');
  expect(bd.query).toHaveBeenLastCalledWith('ROLLBACK');
  expect(bd.release).toHaveBeenCalledTimes(1);
});
