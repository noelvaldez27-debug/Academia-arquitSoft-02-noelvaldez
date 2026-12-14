import { ConfirmChannel, ConsumeMessage } from 'amqplib';
import { Pool } from 'pg';
import { ProcesarEntregaPreguntasUseCase } from '../aplicacion/procesar-entrega-preguntas.use-case';
import { COLA_ENTREGAS_PREGUNTAS } from './rabbitmq-entrega-preguntas.adapter';
import { EntregaPreguntasWorker } from './entrega-preguntas.worker';
import { COLA_EXTRACCION_MATERIALES } from './postgres-material-extraccion.repository';
import { COLA_SELECCION_SIMULACRO, PostgresSeleccionSimulacroRepository } from './postgres-seleccion-simulacro.repository';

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

function prepararExtraccion(){
  const cliente={query:jest.fn().mockResolvedValue({}),release:jest.fn()};
  const pool={connect:jest.fn().mockResolvedValue(cliente)} as unknown as Pool;
  const repositorio={reprogramar:jest.fn().mockResolvedValue(undefined),fallar:jest.fn().mockResolvedValue(undefined)};
  const procesar={ejecutar:jest.fn().mockResolvedValue(undefined),...repositorio};
  const worker=new EntregaPreguntasWorker(pool,{} as never,{} as never,undefined,undefined,{} as never,procesar as never);
  const canal={ack:jest.fn(),nack:jest.fn(),sendToQueue:jest.fn() } as unknown as ConfirmChannel;
  const mensaje={content:Buffer.from(JSON.stringify({materialId:id})),properties:{headers:{}}} as ConsumeMessage;
  return {worker,procesar,repositorio,canal,mensaje,cliente};
}
const tokenExtraccion='11111111-1111-4111-8111-111111111111';

test('RF58 reclama la extracción por ID bajo bloqueo y confirma solo después del procesamiento',async()=>{
  const {worker,procesar,canal,mensaje,cliente}=prepararExtraccion();
  await (worker as unknown as {consumirMaterial(c:ConfirmChannel,m:ConsumeMessage):Promise<void>}).consumirMaterial(canal,mensaje);
  expect(procesar.ejecutar).toHaveBeenCalledTimes(1);expect(procesar.ejecutar).toHaveBeenCalledWith(id);
  expect(cliente.query.mock.calls[0][0]).toContain('pg_advisory_lock');expect(cliente.query.mock.calls[1][0]).toContain('pg_advisory_unlock');
  expect(canal.ack).toHaveBeenCalledWith(mensaje);
});

test('RF58 devuelve el estado a pendiente y publica reintento durable sin registrar contenido',async()=>{
  const {worker,procesar,repositorio,canal,mensaje}=prepararExtraccion();procesar.ejecutar.mockRejectedValue(Object.assign(new Error('dato privado sintético'),{tokenExtraccion}));
  (canal.sendToQueue as jest.Mock).mockImplementation((cola,cuerpo,opciones,confirmar)=>{
    expect(cola).toBe(COLA_EXTRACCION_MATERIALES+'.reintentos');expect(cuerpo).toBe(mensaje.content);
    expect(opciones).toMatchObject({persistent:true,headers:{intento:1}});confirmar(null);
  });
  await (worker as unknown as {consumirMaterial(c:ConfirmChannel,m:ConsumeMessage):Promise<void>}).consumirMaterial(canal,mensaje);
  expect(repositorio.reprogramar).toHaveBeenCalledWith(id,tokenExtraccion);expect(canal.ack).toHaveBeenCalledWith(mensaje);
});

test('RF58 marca ERROR con mensaje seguro y envía a fallos al agotar reintentos',async()=>{
  const {worker,procesar,repositorio,canal,mensaje}=prepararExtraccion();mensaje.properties.headers={intento:3};
  procesar.ejecutar.mockRejectedValue(Object.assign(new Error('ruta y contenido confidencial sintético'),{tokenExtraccion}));
  await (worker as unknown as {consumirMaterial(c:ConfirmChannel,m:ConsumeMessage):Promise<void>}).consumirMaterial(canal,mensaje);
  expect(repositorio.fallar).toHaveBeenCalledWith(id,tokenExtraccion);expect(canal.nack).toHaveBeenCalledWith(mensaje,false,false);
  expect(canal.sendToQueue).not.toHaveBeenCalled();
});

test('CA-BP37 delega el bloqueo al repositorio, confirma la entrega y reintenta fallos sin exponer detalles', async () => {
  const pool = { connect: jest.fn() } as unknown as Pool;
  const seleccion = { procesar: jest.fn().mockResolvedValue(undefined), fallar: jest.fn().mockResolvedValue(undefined) };
  const worker = new EntregaPreguntasWorker(pool, {} as never, {} as never, undefined, undefined, undefined, undefined,
    seleccion as unknown as PostgresSeleccionSimulacroRepository);
  const canal = { ack: jest.fn(), nack: jest.fn(), sendToQueue: jest.fn() } as unknown as ConfirmChannel;
  const mensaje = { content: Buffer.from(JSON.stringify({ solicitudId: id })), properties: { headers: {} } } as ConsumeMessage;
  const consumir = (worker as unknown as { consumirSeleccionSimulacro(c: ConfirmChannel,m: ConsumeMessage): Promise<void> }).consumirSeleccionSimulacro.bind(worker);
  await consumir(canal, mensaje);
  await consumir(canal, mensaje);
  expect(seleccion.procesar).toHaveBeenCalledTimes(2); // El repositorio confirma no-op para COMPLETADA.
  expect(canal.ack).toHaveBeenCalledTimes(2);

  seleccion.procesar.mockRejectedValue(new Error('detalle interno sintético'));
  (canal.sendToQueue as jest.Mock).mockImplementation((cola, cuerpo, opciones, confirmar) => {
    expect(cola).toBe(COLA_SELECCION_SIMULACRO + '.reintentos');
    expect(cuerpo).toBe(mensaje.content);
    expect(opciones).toMatchObject({ persistent: true, headers: { intento: 1 } });
    confirmar(null);
  });
  await consumir(canal, mensaje);
  expect(canal.ack).toHaveBeenLastCalledWith(mensaje);
  expect(canal.nack).not.toHaveBeenCalled();

  mensaje.properties.headers = { intento: 3 };
  await consumir(canal, mensaje);
  expect(seleccion.fallar).toHaveBeenCalledWith(id);
  expect(canal.nack).toHaveBeenLastCalledWith(mensaje, false, false);
  expect(pool.connect).not.toHaveBeenCalled(); // El lock por solicitud lo mantiene el repositorio; el worker no debe agotar el pool con un segundo cliente.
  expect(COLA_SELECCION_SIMULACRO).toBe('banco-preguntas.seleccion-simulacro-integral');
});
