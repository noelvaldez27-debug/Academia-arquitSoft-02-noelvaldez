import mammoth from 'mammoth';
import { ExtractorDeTextoPort } from '../aplicacion/extractor-de-texto.port';
import { marcadorExtraccion } from './marcador-extraccion';

export class ExtractorDocxAdapter implements ExtractorDeTextoPort {
  async extraer(buffer: Buffer): Promise<string> {
    return (await mammoth.extractRawText({ buffer })).value.trim();
  }

  async extraerParaPreguntas(buffer: Buffer): Promise<string> {
    let bytesVisibles=0;
    const html = (await mammoth.convertToHtml({ buffer }, {
      externalFileAccess: false,
      convertImage: mammoth.images.imgElement(async imagen => {
        const base64=await imagen.read('base64');const bytes=Buffer.byteLength(base64,'base64');
        if(bytesVisibles+bytes>4_000_000)return {src:'data:application/x-evalua-image-limit;base64,'};
        bytesVisibles+=bytes;return {src:`data:${imagen.contentType};base64,${base64}`};
      }),
    })).value;
    if(Buffer.byteLength(html,'utf8')>10_000_000)throw new Error('La extracción DOCX supera el límite de memoria de salida.');
    let estructura = html.replace(/<img\b([^>]*)>/gi, (_tag, atributos: string) => {
        const fuente = /\bsrc=["']([^"']+)["']/i.exec(atributos)?.[1] ?? '';
        const mime = /^data:(image\/(?:png|jpeg));base64,/i.exec(fuente)?.[1]?.toLowerCase();
        const datos = /^data:image\/(?:png|jpeg);base64,([A-Za-z0-9+/=]+)$/i.exec(fuente)?.[1];
        if (!mime || !datos || datos.length > 700_000) {
          return `\n${marcadorExtraccion({ tipo: 'aviso', texto: 'Una imagen del original no se pudo adjuntar automáticamente; revisa el archivo y adjúntala durante la validación.' })}\n`;
        }
        const alt = /\balt=["']([^"']*)["']/i.exec(atributos)?.[1] ?? '';
        const textoAlternativo = alt.trim().slice(0, 240) || 'Imagen incrustada; describir durante revisión.';
        return `\n${marcadorExtraccion({ tipo: 'imagen', mime, datos, textoAlternativo })}\n`;
      });

    estructura = estructura.replace(/<table\b[^>]*>([\s\S]*?)<\/table>/gi, (_tabla, cuerpo: string) => {
      const filas = [...cuerpo.matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/gi)].map(([, fila]) =>
        [...fila.matchAll(/<t[dh]\b[^>]*>([\s\S]*?)<\/t[dh]>/gi)].map(([, celda]) => limpiarHtml(celda)));
      if (!filas.length || filas.every(fila => fila.length === 0)) return '\n';
      if (filas.length > 30 || filas.some(fila => fila.length > 12 || fila.some(celda => celda.length > 1000))) {
        return `\n${marcadorExtraccion({ tipo: 'aviso', texto: 'Una tabla del original requiere revisión manual; ábrela desde el documento conservado.' })}\n`;
      }
      return `\n${marcadorExtraccion({ tipo: 'tabla', filas })}\n`;
    });
    const texto = limpiarHtml(estructura).replace(/\n{3,}/g, '\n\n').trim();
    return texto;
  }
}

function limpiarHtml(html: string): string {
  return html.replace(/<br\s*\/?\s*>|<\/(?:p|div|h[1-6]|li|tr|table)>/gi, '\n')
    .replace(/<\/(?:td|th)>/gi, ' | ').replace(/<[^>]+>/g, '')
    .replace(/&nbsp;|&#160;/gi, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'")
    .replace(/[ \t]+\n/g, '\n').trim();
}
