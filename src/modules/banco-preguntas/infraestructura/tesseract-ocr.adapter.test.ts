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

test('invoca Tesseract local en español con segmentación automática y un hilo', async () => {
  const proceso = new EventEmitter() as EventEmitter & { stdout: PassThrough; kill: jest.Mock };
  proceso.stdout = new PassThrough(); proceso.kill = jest.fn();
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
