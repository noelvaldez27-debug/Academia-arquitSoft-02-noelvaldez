import { PDFParse } from 'pdf-parse';
import { marcadorExtraccion } from './marcador-extraccion';
import { TesseractOcrAdapter } from './tesseract-ocr.adapter';

const MAX_PAGINAS = 300;
const MAX_BYTES_VISUALES = 4_000_000;
const MAX_TIEMPO_MS = 300_000;

/** Lee una página a la vez; páginas sin texto usan OCR local español con PSM automático multicolumna. */
export class ExtractorPdfAdministrativoAdapter {
  constructor(private readonly ocr: Pick<TesseractOcrAdapter, 'reconocer'>) {}

  async extraer(contenido: Buffer): Promise<string> {
    const parser = new PDFParse({ data: new Uint8Array(contenido), isEvalSupported: false });
    let bytesVisuales = 0;
    const inicio = Date.now();
    try {
      const info = await parser.getInfo();
      if (info.total < 1 || info.total > MAX_PAGINAS) throw new Error(`El PDF debe tener entre 1 y ${MAX_PAGINAS} páginas.`);
      const paginas: string[] = [];
      for (let numero = 1; numero <= info.total; numero += 1) {
        if (Date.now() - inicio > MAX_TIEMPO_MS) throw new Error('El procesamiento del PDF excedió cinco minutos.');
        const texto = (await parser.getText({ partial: [numero] })).pages[0]?.text.trim() ?? '';
        let reconocido = texto;
        if (texto.replace(/\s/g, '').length < 18) {
          const render = (await parser.getScreenshot({ partial: [numero], desiredWidth: 1000, imageBuffer: true })).pages[0];
          if (!render || render.data.length > 1_500_000) {
            reconocido = texto;
            paginas.push(marcadorExtraccion({ tipo: 'pagina', numero }), reconocido,
              marcadorExtraccion({ tipo: 'aviso', texto: `La página ${numero} no pudo rasterizarse dentro del límite; conserva el original para revisión.` }));
            continue;
          }
          reconocido = await this.ocr.reconocer(Buffer.from(render.data));
          if (reconocido) reconocido += `\n${marcadorExtraccion({ tipo: 'aviso', texto: `Texto OCR de la página ${numero}; verifica manualmente preguntas, alternativas y símbolos contra el original.` })}`;
        }
        const imagenes = await parser.getImage({ partial: [numero], imageDataUrl: true, imageBuffer: false, imageThreshold: 0 });
        const contenidoPagina = (imagenes.pages[0]?.images ?? []).flatMap(imagen => {
          const coincidencia = /^data:(image\/(?:png|jpeg));base64,([A-Za-z0-9+/=]+)$/i.exec(imagen.dataUrl);
          if (!coincidencia) return [];
          const bytes = Buffer.byteLength(coincidencia[2], 'base64');
          if (bytes > 500_000 || bytesVisuales + bytes > MAX_BYTES_VISUALES) return [marcadorExtraccion({ tipo: 'aviso',
            texto: `El contenido visual de la página ${numero} se conserva en el PDF original por superar el límite de extracción.` })];
          bytesVisuales += bytes;
          return [marcadorExtraccion({ tipo: 'imagen', seccion: 'enunciado', mime: coincidencia[1].toLowerCase(),
            datos: coincidencia[2], textoAlternativo: `Imagen original en página ${numero}; validar asociación durante la revisión.` })];
        });
        paginas.push(marcadorExtraccion({ tipo: 'pagina', numero }), reconocido,
          ...(contenidoPagina.length === 1 && reconocido.match(/^(?:pregunta\s*)?\d{1,3}\s*[.)-:].+$/gim)?.length === 1
            ? contenidoPagina
            : contenidoPagina.length ? [marcadorExtraccion({ tipo: 'aviso', texto:
              `Hay elementos gráficos en la página ${numero}; consulta el original y asócialos durante la revisión si no aparecen en la propuesta.` })] : []));
      }
      return paginas.filter(Boolean).join('\n');
    } finally { await parser.destroy(); }
  }
}
