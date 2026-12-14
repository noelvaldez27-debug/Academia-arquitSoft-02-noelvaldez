import { spawn } from 'node:child_process';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createCanvas, loadImage } from '@napi-rs/canvas';
import type { OcrMaterialPort } from '../aplicacion/ocr-material.port';

const MAX_PIXELES_POR_PAGINA = 12_000_000;

/** Invoca Tesseract localmente. Nunca transmite el documento fuera del worker. */
export class TesseractOcrAdapter implements OcrMaterialPort {
  constructor(private readonly timeoutMs = 20_000, private readonly maxBytes = 2_000_000) {}

  async reconocer(imagenPng: Buffer): Promise<string> {
    if (!imagenPng.length || imagenPng.length > this.maxBytes) {
      throw new Error('La página supera el límite permitido para OCR.');
    }
    const firmaPng = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
    const esPng=imagenPng.subarray(0,8).equals(firmaPng);
    const esJpeg=imagenPng[0]===0xff&&imagenPng[1]===0xd8&&imagenPng[2]===0xff;
    if (!esPng&&!esJpeg) throw new Error('La imagen no es un PNG o JPEG válido para OCR.');
    const imagen = await loadImage(imagenPng);
    if (imagen.width * imagen.height > MAX_PIXELES_POR_PAGINA) {
      throw new Error('Las dimensiones de la página superan el límite permitido para OCR.');
    }
    const canvas = createCanvas(imagen.width, imagen.height);
    const contexto = canvas.getContext('2d');
    contexto.fillStyle = '#fff';
    contexto.fillRect(0, 0, imagen.width, imagen.height);
    contexto.drawImage(imagen, 0, 0);
    const pngOpaco = canvas.toBuffer('image/png');
    if (pngOpaco.length > this.maxBytes) throw new Error('La página rasterizada supera el límite permitido para OCR.');
    const carpeta = await mkdtemp(path.join(tmpdir(), 'evalua-ocr-'));
    try {
      const separacion = this.detectarSeparacionDeColumnas(contexto, imagen.width, imagen.height);
      if (separacion !== null) {
        // Los escaneos suelen tener una línea de encuadernación y ruido en el canal;
        // el pequeño solape evita cortar texto cercano a esa línea.
        const margen = Math.max(8, Math.floor(imagen.width * 0.01));
        const finIzquierda = Math.min(imagen.width, separacion + margen);
        const inicioDerecha = Math.max(0, separacion - margen);
        const izquierda = createCanvas(finIzquierda, imagen.height);
        const derecha = createCanvas(imagen.width - inicioDerecha, imagen.height);
        izquierda.getContext('2d').drawImage(canvas, 0, 0, finIzquierda, imagen.height, 0, 0, finIzquierda, imagen.height);
        derecha.getContext('2d').drawImage(canvas, inicioDerecha, 0, imagen.width - inicioDerecha, imagen.height,
          0, 0, imagen.width - inicioDerecha, imagen.height);
        const pngIzquierda = izquierda.toBuffer('image/png');
        const pngDerecha = derecha.toBuffer('image/png');
        if (pngIzquierda.length <= this.maxBytes && pngDerecha.length <= this.maxBytes) {
          const archivoIzquierda = path.join(carpeta, 'columna-izquierda.png');
          const archivoDerecha = path.join(carpeta, 'columna-derecha.png');
          await writeFile(archivoIzquierda, pngIzquierda, { flag: 'wx' });
          await writeFile(archivoDerecha, pngDerecha, { flag: 'wx' });
          const textoIzquierda = await this.ejecutarTesseract(archivoIzquierda, 6);
          const textoDerecha = await this.ejecutarTesseract(archivoDerecha, 6);
          if (textoIzquierda || textoDerecha) return [textoIzquierda, textoDerecha].filter(Boolean).join('\n');
        }
      }
      const archivo = path.join(carpeta, 'pagina.png');
      await writeFile(archivo, pngOpaco, { flag: 'wx' });
      return await this.ejecutarTesseract(archivo, 3);
    } finally { await rm(carpeta, { recursive: true, force: true }); }
  }

  /** Detecta tanto el canal como la línea de encuadernación común en escaneos de dos columnas. */
  private detectarSeparacionDeColumnas(contexto: ReturnType<ReturnType<typeof createCanvas>['getContext']>, ancho: number, alto: number): number | null {
    if (ancho < 500 || alto < 400) return null;
    const pixeles = contexto.getImageData(0, 0, ancho, alto).data;
    const cuenta = new Uint16Array(ancho);
    let muestras = 0;
    for (let y = 0; y < alto; y += 4) {
      muestras += 1;
      for (let x = 0; x < ancho; x += 2) {
        const i = (y * ancho + x) * 4;
        if (pixeles[i] < 190 && pixeles[i + 1] < 190 && pixeles[i + 2] < 190) cuenta[x] += 1;
      }
    }
    const centro = Math.floor(ancho / 2);
    const inicioCentro = Math.floor(ancho * 0.40);
    const finCentro = Math.ceil(ancho * 0.60);
    let linea = -1;
    for (let x = inicioCentro; x <= finCentro; x += 2) if (cuenta[x] > (linea < 0 ? 0 : cuenta[linea])) linea = x;
    // Una regla casi continua en el centro distingue las dos páginas/columnas aunque
    // el ruido del escaneo interrumpa el espacio en blanco a ambos lados.
    if (linea >= 0 && cuenta[linea] >= Math.ceil(muestras * 0.55)) return linea;

    const inicio = Math.floor(ancho * 0.34);
    const fin = Math.ceil(ancho * 0.66);
    // El umbral anterior (1 píxel por columna) y un canal de 4.5% no detectaban
    // los PDFs escaneados: motas y la encuadernación fragmentan el gutter real.
    const maxTinta = Math.max(5, Math.floor(alto / 400));
    let mejorInicio = -1;
    let mejorFin = -1;
    for (let x = inicio, run = -1; x <= fin; x += 2) {
      if (x < fin && cuenta[x] <= maxTinta) {
        if (run < 0) run = x;
      } else if (run >= 0) {
        if (x - run > mejorFin - mejorInicio) { mejorInicio = run; mejorFin = x; }
        run = -1;
      }
    }
    if (mejorInicio < 0 || mejorFin - mejorInicio < ancho * 0.025) return null;
    const divisor = Math.floor((mejorInicio + mejorFin) / 2);
    const tinta = (desde: number, hasta: number) => cuenta.slice(desde, hasta).reduce((a, b) => a + b, 0);
    return tinta(0, divisor) > alto / 3 && tinta(divisor, ancho) > alto / 3 ? divisor : null;
  }

  private ejecutarTesseract(archivo: string, modo: 3 | 6): Promise<string> {
    return new Promise((resolve, reject) => {
      const proceso = spawn('tesseract', [archivo, 'stdout', '-l', 'spa', '--psm', String(modo)], {
        stdio: ['ignore', 'pipe', 'ignore'], env: { ...process.env, OMP_THREAD_LIMIT: '1', OMP_NUM_THREADS: '1' }, windowsHide: true,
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
      proceso.once('close', codigo => {
        if (codigo !== 0) {
          terminar(new Error(`Tesseract finalizó con código ${codigo ?? 'desconocido'}.`));
        } else terminar(undefined, Buffer.concat(salida).toString('utf8'));
      });
    });
  }
}
