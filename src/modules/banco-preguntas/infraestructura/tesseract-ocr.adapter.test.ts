import { TesseractOcrAdapter } from './tesseract-ocr.adapter';
import { spawn } from 'node:child_process';
import { EventEmitter } from 'node:events';
import { PassThrough } from 'node:stream';
import { createCanvas } from '@napi-rs/canvas';

jest.mock('node:child_process', () => ({ spawn: jest.fn() }));

test('rechaza imágenes vacías o mayores al límite antes de iniciar el motor local', async () => {
  const ocr = new TesseractOcrAdapter(100, 2);
  await expect(ocr.reconocer(Buffer.alloc(0))).rejects.toThrow('límite');
  await expect(ocr.reconocer(Buffer.alloc(3))).rejects.toThrow('límite');
});

test('rechaza dimensiones rasterizadas excesivas antes de crear el lienzo de OCR', async () => {
  const png = createCanvas(4001, 3000).toBuffer('image/png');
  await expect(new TesseractOcrAdapter().reconocer(png)).rejects.toThrow('dimensiones');
  expect(spawn).not.toHaveBeenCalled();
});

test('invoca Tesseract local en español con segmentación automática y un hilo', async () => {
  const proceso = new EventEmitter() as EventEmitter & { stdout: PassThrough; stderr: PassThrough; kill: jest.Mock };
  proceso.stdout = new PassThrough(); proceso.stderr = new PassThrough(); proceso.kill = jest.fn();
  jest.mocked(spawn).mockReturnValue(proceso as never);
  const canvas = createCanvas(30, 20);
  const png = canvas.toBuffer('image/png');
  const reconocer = new TesseractOcrAdapter().reconocer(png);
  while (!jest.mocked(spawn).mock.calls.length) await new Promise(resolve => setTimeout(resolve, 5));
  expect(spawn).toHaveBeenCalledWith('tesseract', [expect.stringMatching(/pagina\.png$/),'stdout','-l','spa','--psm','3'], expect.objectContaining({
    windowsHide: true, env: expect.objectContaining({ OMP_THREAD_LIMIT:'1', OMP_NUM_THREADS:'1' }),
  }));
  proceso.stdout.emit('data', Buffer.from('Pregunta OCR ficticia'));
  proceso.emit('close', 0);
  await expect(reconocer).resolves.toBe('Pregunta OCR ficticia');
});

test('acepta JPEG sintético de imagen subida y rasteriza a PNG antes de invocar Tesseract',async()=>{
  jest.mocked(spawn).mockClear();
  const proceso=new EventEmitter() as EventEmitter&{stdout:PassThrough;stderr:PassThrough;kill:jest.Mock};proceso.stdout=new PassThrough();proceso.stderr=new PassThrough();proceso.kill=jest.fn();
  jest.mocked(spawn).mockReturnValue(proceso as never);
  const jpeg=createCanvas(30,20).toBuffer('image/jpeg');const resultado=new TesseractOcrAdapter().reconocer(jpeg);
  while(!jest.mocked(spawn).mock.calls.length)await new Promise(resolve=>setTimeout(resolve,5));
  proceso.stdout.emit('data',Buffer.from('Texto JPG sintético'));proceso.emit('close',0);
  await expect(resultado).resolves.toBe('Texto JPG sintético');
});

test('reconoce en orden dos columnas separadas por un canal blanco y ejecuta cada recorte con PSM 6', async () => {
  jest.mocked(spawn).mockReset();
  const procesos: Array<EventEmitter & { stdout: PassThrough; stderr: PassThrough; kill: jest.Mock }> = [];
  jest.mocked(spawn).mockImplementation(() => {
    const proceso = new EventEmitter() as EventEmitter & { stdout: PassThrough; stderr: PassThrough; kill: jest.Mock };
    proceso.stdout = new PassThrough(); proceso.stderr = new PassThrough(); proceso.kill = jest.fn();
    procesos.push(proceso);
    return proceso as never;
  });
  const canvas = createCanvas(1200, 800);
  const contexto = canvas.getContext('2d');
  contexto.fillStyle = '#fff'; contexto.fillRect(0, 0, 1200, 800);
  contexto.fillStyle = '#111';
  for (let y = 30; y < 780; y += 20) {
    contexto.fillRect(50, y, 380, 5);
    contexto.fillRect(720, y, 380, 5);
  }
  const resultado = new TesseractOcrAdapter().reconocer(canvas.toBuffer('image/png'));
  while (procesos.length < 1) await new Promise(resolve => setTimeout(resolve, 5));
  expect(jest.mocked(spawn).mock.calls[0][1]).toEqual(expect.arrayContaining(['--psm', '6']));
  procesos[0].stdout.write('Pregunta columna izquierda'); procesos[0].emit('close', 0);
  while (procesos.length < 2) await new Promise(resolve => setTimeout(resolve, 5));
  expect(jest.mocked(spawn).mock.calls[1][1]).toEqual(expect.arrayContaining(['--psm', '6']));
  procesos[1].stdout.write('Pregunta columna derecha'); procesos[1].emit('close', 0);
  await expect(resultado).resolves.toBe('Pregunta columna izquierda\nPregunta columna derecha');
  expect(procesos).toHaveLength(2);
});

test('CA-BP28 reconoce el divisor de un escaneo de dos columnas con línea central y ruido', async () => {
  jest.mocked(spawn).mockReset();
  const procesos: Array<EventEmitter & { stdout: PassThrough; stderr: PassThrough; kill: jest.Mock }> = [];
  jest.mocked(spawn).mockImplementation(() => {
    const proceso = new EventEmitter() as EventEmitter & { stdout: PassThrough; stderr: PassThrough; kill: jest.Mock };
    proceso.stdout = new PassThrough(); proceso.stderr = new PassThrough(); proceso.kill = jest.fn();
    procesos.push(proceso); return proceso as never;
  });
  const canvas = createCanvas(1600, 1000); const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, 1600, 1000); ctx.fillStyle = '#222';
  for (let y = 60; y < 940; y += 22) { ctx.fillRect(120, y, 520, 5); ctx.fillRect(950, y, 520, 5); }
  // Simula la encuadernación y motas que rompían el detector anterior.
  ctx.fillRect(840, 20, 4, 960); ctx.fillStyle = '#999';
  for (let y = 80; y < 920; y += 91) ctx.fillRect(810 + (y % 21), y, 2, 2);
  const resultado = new TesseractOcrAdapter().reconocer(canvas.toBuffer('image/png'));
  while (procesos.length < 1) await new Promise(resolve => setTimeout(resolve, 5));
  procesos[0].stdout.end('Columna izquierda'); procesos[0].emit('close', 0);
  while (procesos.length < 2) await new Promise(resolve => setTimeout(resolve, 5));
  procesos[1].stdout.end('Columna derecha'); procesos[1].emit('close', 0);
  await expect(resultado).resolves.toBe('Columna izquierda\nColumna derecha');
  const argumentos = jest.mocked(spawn).mock.calls.map(llamada => llamada[1] as string[]);
  expect(argumentos).toHaveLength(2);
  expect(argumentos.every(args => args.includes('--psm') && args.includes('6'))).toBe(true);
});
