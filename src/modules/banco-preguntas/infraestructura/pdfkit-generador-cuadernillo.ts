import PDFDocument from 'pdfkit';
import { Cuadernillo, GeneradorCuadernillo } from '../dominio/cuadernillo';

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
        if (pregunta.tema) documento.font('Helvetica-Oblique').fontSize(9).text(`Tema: ${pregunta.tema}`);
        documento.moveDown(0.25);
        for (const letra of ['A', 'B', 'C', 'D', 'E'] as const) {
          const alternativa = pregunta.alternativas[letra];
          documento.font('Helvetica').fontSize(10).text(`${letra}) ${alternativa}`, { indent: 14 });
        }
        documento.moveDown(0.8);
      }
    }
    documento.end();
    return terminado;
  }
}
