import { PDFParse } from 'pdf-parse';
import { ExtractorDeTextoPort } from '../aplicacion/extractor-de-texto.port';
import { marcadorExtraccion } from './marcador-extraccion';

export class ExtractorPdfAdapter implements ExtractorDeTextoPort {
  async extraer(contenido: Buffer): Promise<string> {
    const parser = new PDFParse({ data: new Uint8Array(contenido), isEvalSupported: false });
    try {
      const resultado = await parser.getText();
      return resultado.pages.map(pagina => pagina.text.trim()).filter(Boolean).join('\n\n');
    } finally {
      await parser.destroy();
    }
  }

  async extraerParaPreguntas(contenido: Buffer): Promise<string> {
    const parser = new PDFParse({ data: new Uint8Array(contenido), isEvalSupported: false });
    try {
      const texto = await parser.getText();
      const imagenes = await parser.getImage({ imageDataUrl: true, imageBuffer: false, imageThreshold: 0 });
      const imagenesPorPagina = new Map(imagenes.pages.map(pagina => [pagina.pageNumber, pagina.images]));
      return texto.pages.map(pagina => {
        const contenidoPagina = pagina.text.trim();
        const preguntas = [...contenidoPagina.matchAll(/^(?:pregunta\s*)?\d{1,3}\s*[.)-:]\s*.+$/gim)];
        const imagenesPagina = imagenesPorPagina.get(pagina.num) ?? [];
        if (!imagenesPagina.length) return contenidoPagina;
        if (preguntas.length !== 1) {
          return [contenidoPagina, marcadorExtraccion({ tipo: 'aviso',
            texto: `Hay ${imagenesPagina.length} imagen(es) en la página ${pagina.num}; la asociación a una pregunta no es inequívoca. Revisa el original y adjunta cada imagen durante la validación.` })].filter(Boolean).join('\n');
        }
        const visuales = imagenesPagina.flatMap(imagen => {
          const coincidencia = /^data:(image\/(?:png|jpeg));base64,([A-Za-z0-9+/=]+)$/i.exec(imagen.dataUrl);
          if (!coincidencia || coincidencia[2].length > 700_000) return [marcadorExtraccion({ tipo: 'aviso',
            texto: `Una imagen de la página ${pagina.num} excede el formato admitido; consulta el original y adjúntala corregida.` })];
          const visual = { tipo: 'imagen', seccion: 'enunciado', mime: coincidencia[1].toLowerCase(), datos: coincidencia[2],
            textoAlternativo: `Imagen incrustada en página ${pagina.num}; validar asociación durante la revisión.` };
          return [marcadorExtraccion(visual)];
        });
        // Coloca los visuales junto al encabezado de pregunta, antes de que el
        // parser suprima claves/soluciones al final de la página.
        const lineas = contenidoPagina.split('\n');
        const lineaPregunta = lineas.findIndex(linea => /^(?:pregunta\s*)?\d{1,3}\s*[.)-:]\s*.+$/i.test(linea.trim()));
        lineas.splice(lineaPregunta + 1, 0, ...visuales);
        return lineas.join('\n');
      }).filter(Boolean).join('\n\n');
    } finally {
      await parser.destroy();
    }
  }
}
