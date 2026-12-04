import { EventEmitter } from 'node:events';
import type { ConfirmChannel, ConsumeMessage } from 'amqplib';
import type { Pool } from 'pg';
import * as rabbit from '../../../compartido/infraestructura/conexion-rabbitmq';
import { ProcesarEntregaAdministrativaPdfUseCase } from '../aplicacion/procesar-entrega-administrativa-pdf.use-case';
import { COLA_ENTREGAS_ADMINISTRATIVAS_PDF } from './rabbitmq-entrega-administrativa-pdf.adapter';
import { EntregaPreguntasWorker } from './entrega-preguntas.worker';

const id = '12345678-1234-1234-1234-123456789012';
function preparar(intento = 0, cuerpo = JSON.stringify({ entregaId: id })) {
  const mensaje = { content: Buffer.from(cuerpo), properties: { headers: { intento } } } as unknown as ConsumeMessage;
  const cliente = { query: jest.fn().mockResolvedValue({}), release: jest.fn() };
  const pool = { connect: jest.fn().mockResolvedValue(cliente) } as unknown as Pool;
  const ejecutar = jest.fn();
  const registrarFallo = jest.fn();
  const enviar = jest.fn((_queue, _body, _options, confirmar) => confirmar(null));
  const ack = jest.fn(); const nack = jest.fn();
  const canal = { sendToQueue: enviar, ack, nack } as unknown as ConfirmChannel;
  const procesar = { ejecutar, registrarFallo } as unknown as ProcesarEntregaAdministrativaPdfUseCase;
  const worker = new EntregaPreguntasWorker(pool, {} as never, {} as never, {} as never, procesar);
  return { mensaje, cliente, ejecutar, registrarFallo, enviar, ack, nack, worker, canal,
    consumir: () => worker['consumirEntregaAdministrativa'](canal, mensaje) };
}

test('serializa por UUID, procesa una vez y confirma después del procesamiento', async () => {
  const c = preparar();
  await c.consumir();
  expect(c.cliente.query).toHaveBeenNthCalledWith(1, expect.stringContaining('pg_advisory_lock('), [id]);
  expect(c.ejecutar).toHaveBeenCalledWith(id);
  expect(c.ack).toHaveBeenCalledWith(c.mensaje);
  expect(c.cliente.query).toHaveBeenLastCalledWith(expect.stringContaining('pg_advisory_unlock('), [id]);
});

test('reintenta antes de confirmar el mensaje original', async () => {
  const c = preparar();
  c.ejecutar.mockRejectedValue(new Error('fallo sintético'));
  c.enviar.mockImplementation((_queue, _body, _options, confirmar) => {
    expect(c.ack).not.toHaveBeenCalled();
    confirmar(null);
  });
  await c.consumir();
  expect(c.enviar).toHaveBeenCalledWith(COLA_ENTREGAS_ADMINISTRATIVAS_PDF + '.reintentos', c.mensaje.content,
    { persistent: true, headers: { intento: 1 } }, expect.any(Function));
  expect(c.ack).toHaveBeenCalledWith(c.mensaje);
  expect(c.registrarFallo).not.toHaveBeenCalled();
});

test('al agotar intentos registra ERROR seguro antes de enviar a fallos', async () => {
  const c = preparar(3);
  c.ejecutar.mockRejectedValue(new Error('detalle interno sintético'));
  c.registrarFallo.mockImplementation(() => expect(c.nack).not.toHaveBeenCalled());
  await c.consumir();
  expect(c.registrarFallo).toHaveBeenCalledWith(id);
  expect(c.nack).toHaveBeenCalledWith(c.mensaje, false, false);
  expect(c.ack).not.toHaveBeenCalled();
});

test('descarta payload sin UUID sin abrir conexiones PostgreSQL', async () => {
  const c = preparar(0, '{"entregaId":"no-valido"}');
  await c.consumir();
  expect(c.nack).toHaveBeenCalledWith(c.mensaje, false, false);
  expect(c.ejecutar).not.toHaveBeenCalled();
});

test('el worker existente declara y atiende la cola administrativa en el mismo proceso', async () => {
  const conexion = Object.assign(new EventEmitter(), { close: jest.fn().mockResolvedValue(undefined) });
  const consumidores = new Map<string, (mensaje: ConsumeMessage | null) => void>();
  const canal = Object.assign(new EventEmitter(), {
    assertQueue: jest.fn().mockResolvedValue(undefined), prefetch: jest.fn().mockResolvedValue(undefined),
    consume: jest.fn(async (cola: string, callback: (mensaje: ConsumeMessage | null) => void) => { consumidores.set(cola, callback); }),
  });
  const conectar = jest.spyOn(rabbit, 'crearConexionRabbitMQ').mockResolvedValue({
    on: conexion.on.bind(conexion), once: conexion.once.bind(conexion), createConfirmChannel: async () => canal, close: conexion.close,
  } as unknown as Awaited<ReturnType<typeof rabbit.crearConexionRabbitMQ>>);
  const publicarAdmin = jest.fn(async () => consumidores.get(COLA_ENTREGAS_ADMINISTRATIVAS_PDF)?.(null));
  const worker = new EntregaPreguntasWorker({} as Pool, { publicarPendiente: jest.fn() } as never, {} as never,
    { publicarPendiente: publicarAdmin } as never, {} as never);
  try {
    await worker['conectar']();
    expect(canal.assertQueue).toHaveBeenCalledWith(COLA_ENTREGAS_ADMINISTRATIVAS_PDF,
      expect.objectContaining({ durable: true, deadLetterRoutingKey: COLA_ENTREGAS_ADMINISTRATIVAS_PDF + '.fallos' }));
    expect(canal.assertQueue).toHaveBeenCalledWith(COLA_ENTREGAS_ADMINISTRATIVAS_PDF + '.reintentos',
      expect.objectContaining({ durable: true, deadLetterRoutingKey: COLA_ENTREGAS_ADMINISTRATIVAS_PDF }));
    expect(canal.prefetch).toHaveBeenCalledWith(1);
    expect(publicarAdmin).toHaveBeenCalled();
    expect(conexion.close).toHaveBeenCalledTimes(1);
  } finally { conectar.mockRestore(); }
});
