import { ConfirmChannel, ConsumeMessage } from 'amqplib';
import { Pool } from 'pg';
import { ProcesarEntregaPreguntasUseCase } from '../aplicacion/procesar-entrega-preguntas.use-case';
import { COLA_ENTREGAS_PREGUNTAS } from './rabbitmq-entrega-preguntas.adapter';
import { EntregaPreguntasWorker } from './entrega-preguntas.worker';

const id = 'a3d43c18-958e-4b7a-9b73-ae6a7a0e5001';

function preparar() {
  const cliente = { query: jest.fn().mockResolvedValue({}), release: jest.fn() };
  const pool = { connect: jest.fn().mockResolvedValue(cliente) } as unknown as Pool;
  const publicador = {} as never;
  const procesar = { ejecutar: jest.fn().mockResolvedValue(undefined), registrarFallo: jest.fn().mockResolvedValue(undefined) };
  const worker = new EntregaPreguntasWorker(pool, publicador,
    procesar as unknown as ProcesarEntregaPreguntasUseCase);
  const canal = { ack: jest.fn(), nack: jest.fn(), sendToQueue: jest.fn() } as unknown as ConfirmChannel;
  const mensaje = { content: Buffer.from(JSON.stringify({ entregaId: id })), properties: { headers: {} } } as ConsumeMessage;
  return { worker, procesar, canal, mensaje, cliente };
}

test('CA-BP11 procesa el ID una vez y confirma el mensaje durable', async () => {
  const { worker, procesar, canal, mensaje, cliente } = preparar();
  await worker.consumir(canal, mensaje);
  expect(procesar.ejecutar).toHaveBeenCalledWith(id);
  expect(canal.ack).toHaveBeenCalledWith(mensaje);
  expect(cliente.query.mock.calls[0][0]).toContain('pg_advisory_lock');
  expect(cliente.query.mock.calls[1][0]).toContain('pg_advisory_unlock');
});

test('CA-BP11 reintenta sin registrar datos del archivo en Rabbit', async () => {
  const { worker, procesar, canal, mensaje } = preparar();
  procesar.ejecutar.mockRejectedValue(new Error('no registrar contenido confidencial'));
  (canal.sendToQueue as jest.Mock).mockImplementation((cola, cuerpo, opciones, confirmar) => {
    expect(cola).toBe(COLA_ENTREGAS_PREGUNTAS + '.reintentos');
    expect(cuerpo).toBe(mensaje.content);
    expect(opciones.headers).toEqual({ intento: 1 });
    confirmar(null);
  });
  await worker.consumir(canal, mensaje);
  expect(canal.ack).toHaveBeenCalledWith(mensaje);
  expect(canal.sendToQueue).toHaveBeenCalledTimes(1);
});

test('CA-BP11 registra error seguro al agotar intentos y rechaza payload inválido', async () => {
  const { worker, procesar, canal, mensaje } = preparar();
  mensaje.properties.headers = { intento: 3 };
  procesar.ejecutar.mockRejectedValue(new Error('detalle sensible sintético'));
  await worker.consumir(canal, mensaje);
  expect(procesar.registrarFallo).toHaveBeenCalledWith(id);
  expect(canal.nack).toHaveBeenCalledWith(mensaje, false, false);
  await worker.consumir(canal, { ...mensaje, content: Buffer.from('{') });
  expect(canal.nack).toHaveBeenLastCalledWith(expect.objectContaining({ content: Buffer.from('{') }), false, false);
});
