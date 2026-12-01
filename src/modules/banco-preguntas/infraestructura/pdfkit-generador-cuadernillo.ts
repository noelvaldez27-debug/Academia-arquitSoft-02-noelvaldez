import PDFDocument from 'pdfkit';
import { Cuadernillo, GeneradorCuadernillo } from '../dominio/cuadernillo';
import { ElementoVisualPregunta } from '../dominio/pregunta';
import { sanitizarImagen } from './sanitizar-imagen';

export class PdfKitGeneradorCuadernillo implements GeneradorCuadernillo {
  async generar(cuadernillo: Cuadernillo): Promise<Buffer> {
    const documento = new PDFDocument({ size: 'A4', margin: 48, info: { Title: `Cuadernillo - ${cuadernillo.nombre}` } });
    const partes: Buffer[] = [];
    const terminado = new Promise<Buffer>((resolve, reject) => {
      documento.on('data', parte => partes.push(Buffer.from(parte)));
      documento.on('end', () => resolve(Buffer.concat(partes)));
      documento.on('error', reject);
    });

    documento.font('Helvetica-Bold').fontSize(18).text('Cuadernillo de preguntas', { align: 'center' });
    documento.moveDown(0.4).font('Helvetica').fontSize(12).text(cuadernillo.nombre, { align: 'center' });
    documento.moveDown(1);
    let numero = 0;
    for (const curso of cuadernillo.cursos) {
      if (documento.y > documento.page.height - 90) documento.addPage();
      documento.font('Helvetica-Bold').fontSize(14).text(curso.nombre);
      documento.moveDown(0.5);
      for (const pregunta of curso.preguntas) {
        numero += 1;
        if (documento.y > documento.page.height - 120) documento.addPage();
        documento.font('Helvetica-Bold').fontSize(11).text(`${numero}. ${pregunta.enunciado}`, { continued: false });
        this.elementos(documento, pregunta.visuales?.enunciado ?? []);
        if (pregunta.tema) documento.font('Helvetica-Oblique').fontSize(9).text(`Tema: ${pregunta.tema}`);
        documento.moveDown(0.25);
        for (const letra of ['A', 'B', 'C', 'D', 'E'] as const) {
          const alternativa = pregunta.alternativas[letra];
          documento.font('Helvetica').fontSize(10).text(`${letra}) ${alternativa}`, { indent: 14 });
          this.elementos(documento, pregunta.visuales?.alternativas?.[letra] ?? [], 14);
        }
        documento.moveDown(0.8);
      }
    }
    documento.end();
    return terminado;
  }

  private elementos(documento: PDFKit.PDFDocument, elementos: ElementoVisualPregunta[], indent = 0): void {
    for (const elemento of elementos) {
      if (elemento.tipo === 'formula' || elemento.tipo === 'diagrama-textual') {
        documento.font('Helvetica-Oblique').fontSize(10).text(elemento.texto, { indent });
      } else if (elemento.tipo === 'tabla') {
        const ancho = documento.page.width - documento.page.margins.left - documento.page.margins.right - indent;
        const columnas = Math.max(...elemento.filas.map(fila => fila.length));
        const anchoCelda = ancho / columnas;
        elemento.filas.forEach(fila => {
          if (documento.y > documento.page.height - 60) documento.addPage();
          const inicioY = documento.y;
          const altura = Math.max(22, ...fila.map(celda => documento.heightOfString(celda, { width: anchoCelda - 8 }) + 8));
          fila.forEach((celda, indice) => {
            const x = documento.page.margins.left + indent + indice * anchoCelda;
            documento.rect(x, inicioY, anchoCelda, altura).stroke('#94a3b8');
            documento.font('Helvetica').fontSize(9).text(celda, x + 4, inicioY + 4, { width: anchoCelda - 8, height: altura - 8 });
          });
          documento.y = inicioY + altura;
        });
      } else if ('mime' in elemento) {
        const bytes = sanitizarImagen(elemento.mime, Buffer.from(elemento.datos, 'base64'));
        if (documento.y > documento.page.height - 180) documento.addPage();
        documento.image(bytes, { fit: [documento.page.width - 120 - indent, 220], align: 'center' });
        documento.font('Helvetica-Oblique').fontSize(8).text(elemento.textoAlternativo, { align: 'center' });
      }
      documento.moveDown(0.25);
    }
  }
}
