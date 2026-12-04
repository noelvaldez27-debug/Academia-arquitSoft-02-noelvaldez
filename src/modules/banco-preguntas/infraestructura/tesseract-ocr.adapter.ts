import { spawn } from 'node:child_process';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createCanvas, loadImage } from '@napi-rs/canvas';

/** Invoca Tesseract localmente. Nunca transmite el documento fuera del worker. */
export class TesseractOcrAdapter {
  constructor(private readonly timeoutMs = 20_000, private readonly maxBytes = 1_500_000) {}

  async reconocer(imagenPng: Buffer): Promise<string> {
    if (!imagenPng.length || imagenPng.length > this.maxBytes) {
      throw new Error('La página supera el límite permitido para OCR.');
    }
    const firmaPng = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
    if (!imagenPng.subarray(0, 8).equals(firmaPng)) throw new Error('La página rasterizada no es un PNG válido para OCR.');
    const imagen = await loadImage(imagenPng);
    const canvas = createCanvas(imagen.width, imagen.height);
    const contexto = canvas.getContext('2d');
    contexto.fillStyle = '#fff';
    contexto.fillRect(0, 0, imagen.width, imagen.height);
    contexto.drawImage(imagen, 0, 0);
    const pngOpaco = canvas.toBuffer('image/png');
    if (pngOpaco.length > this.maxBytes) throw new Error('La página rasterizada supera el límite permitido para OCR.');
    const carpeta = await mkdtemp(path.join(tmpdir(), 'evalua-ocr-'));
    const archivo = path.join(carpeta, 'pagina.png');
    try {
      await writeFile(archivo, pngOpaco, { flag: 'wx' });
      return await new Promise((resolve, reject) => {
      const proceso = spawn('tesseract', [archivo, 'stdout', '-l', 'spa', '--psm', '3'], {
        stdio: ['pipe', 'pipe', 'ignore'], env: { ...process.env, OMP_THREAD_LIMIT: '1', OMP_NUM_THREADS: '1' },
        windowsHide: true,
      });
      const salida: Buffer[] = [];
      let bytes = 0;
      let finalizado = false;
      const terminar = (error?: Error, texto = '') => {
        if (finalizado) return;
        finalizado = true; clearTimeout(temporizador);
        if (error) reject(error); else resolve(texto.trim());
      };
      const temporizador = setTimeout(() => { proceso.kill('SIGKILL'); terminar(new Error('El OCR excedió el tiempo permitido.')); }, this.timeoutMs);
      proceso.stdout.on('data', (parte: Buffer) => {
        bytes += parte.length;
        if (bytes > 1_000_000) { proceso.kill('SIGKILL'); terminar(new Error('La salida OCR excedió el límite permitido.')); }
        else salida.push(Buffer.from(parte));
      });
      proceso.once('error', () => terminar(new Error('Tesseract no está disponible en el worker.')));
      proceso.once('close', codigo => codigo === 0
        ? terminar(undefined, Buffer.concat(salida).toString('utf8'))
        : terminar(new Error('Tesseract no pudo reconocer la página.')));
      });
    } finally { await rm(carpeta, { recursive: true, force: true }); }
  }
}
