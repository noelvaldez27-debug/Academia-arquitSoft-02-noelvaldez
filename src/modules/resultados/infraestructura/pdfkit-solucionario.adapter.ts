import PDFDocument from 'pdfkit';
import type { GenerarSolucionarioPdfPort } from '../aplicacion/generar-solucionario-pdf.port';
import type { SolucionarioCongelado } from '../aplicacion/consultar-solucionario.use-case';

const letras = ['A', 'B', 'C', 'D', 'E'] as const;

/** PDF institucional generado únicamente desde la proyección congelada/autorizada de Banco. */
export class PdfKitSolucionarioAdapter implements GenerarSolucionarioPdfPort {
  generar(datos: SolucionarioCongelado): NodeJS.ReadableStream {
    const doc = new PDFDocument({ size: 'A4', margin: 48, bufferPages: true, compress: false,
      info: { Title: `Solucionario - ${datos.nombre}`, Author: 'Academia Preuniversitaria Sofía' } });
    const fecha = datos.fechaSimulacro ? new Date(datos.fechaSimulacro) : null;
    doc.font('Helvetica-Bold').fontSize(20).fillColor('#0f172a').text('Academia Preuniversitaria Sofía', { align: 'center' });
    doc.moveDown(0.4).fontSize(16).text('Solucionario del simulacro', { align: 'center' });
    doc.moveDown(0.35).font('Helvetica').fontSize(12).text(datos.nombre, { align: 'center' });
    doc.fontSize(10).text(fecha && Number.isFinite(fecha.getTime())
      ? `Fecha programada: ${new Intl.DateTimeFormat('es-PE', { dateStyle: 'long', timeZone: 'America/Lima' }).format(fecha)}`
      : 'Fecha programada: no registrada', { align: 'center' });
    if (datos.esDemostracion) {
      doc.moveDown(0.3).font('Helvetica-Bold').fillColor('#92400e').text('DEMOSTRACIÓN · No corresponde a una evaluación real', { align: 'center' });
    }
    doc.fillColor('#0f172a').moveDown(0.8);

    for (const pregunta of datos.preguntas) {
      this.espacio(doc, 110);
      doc.font('Helvetica-Bold').fontSize(11).fillColor('#0f172a')
        .text(`${pregunta.numero}. ${pregunta.categoria}`, { continued: false });
      doc.font('Helvetica').fontSize(10).text(pregunta.enunciado, { paragraphGap: 3 });
      this.visuales(doc, pregunta.visuales, 'enunciado');
      for (const letra of letras) {
        const correcta = letra === pregunta.correcta;
        doc.font(correcta ? 'Helvetica-Bold' : 'Helvetica').fontSize(9.5)
          .fillColor(correcta ? '#047857' : '#0f172a')
          .text(`${letra}) ${pregunta.alternativas[letra]}${correcta ? '  ✓ Correcta' : ''}`, { indent: 12 });
        this.visuales(doc, pregunta.visuales, letra);
      }
      if (pregunta.sustento) doc.font('Helvetica-Oblique').fontSize(9).fillColor('#334155').text(`Sustento: ${pregunta.sustento}`);
      doc.fillColor('#0f172a').moveDown(0.55);
    }

    doc.addPage().font('Helvetica-Bold').fontSize(16).text('Resumen de claves', { align: 'center' }).moveDown(0.7);
    doc.font('Helvetica').fontSize(10);
    for (let inicio = 0; inicio < datos.preguntas.length; inicio += 10) {
      const fila = datos.preguntas.slice(inicio, inicio + 10).map(p => `${p.numero}-${p.correcta}`).join('     ');
      doc.text(fila, { align: 'center' });
    }

    const rango = doc.bufferedPageRange();
    for (let i = rango.start; i < rango.start + rango.count; i++) {
      doc.switchToPage(i);
      // Mantener el pie dentro del límite inferior de contenido; dibujarlo en el margen
      // físico debajo de maxY hace que PDFKit agregue una página para cada pie.
      doc.font('Helvetica').fontSize(8).fillColor('#64748b')
        .text(`EVALUA-NET · ${datos.esDemostracion ? 'Demostración · ' : ''}Página ${i + 1} de ${rango.count}`,
          48, doc.page.height - doc.page.margins.bottom - 14, { width: doc.page.width - 96, align: 'center' });
    }
    doc.end();
    return doc;
  }

  private espacio(doc: PDFKit.PDFDocument, alto: number): void {
    if (doc.y > doc.page.height - doc.page.margins.bottom - alto) doc.addPage();
  }

  private visuales(doc: PDFKit.PDFDocument, visuales: unknown, ubicacion: 'enunciado' | typeof letras[number]): void {
    if (!visuales || typeof visuales !== 'object') return;
    const lista = ubicacion === 'enunciado'
      ? (visuales as { enunciado?: unknown[] }).enunciado
      : (visuales as { alternativas?: Partial<Record<typeof letras[number], unknown[]>> }).alternativas?.[ubicacion];
    if (!Array.isArray(lista)) return;
    for (const valor of lista) {
      if (!valor || typeof valor !== 'object') continue;
      const elemento = valor as Record<string, unknown>;
      if ((elemento.tipo === 'formula' || elemento.tipo === 'diagrama-textual') && typeof elemento.texto === 'string') {
        doc.font('Helvetica-Oblique').fontSize(9).fillColor('#334155').text(elemento.texto, { indent: 14 });
      } else if (elemento.tipo === 'tabla' && Array.isArray(elemento.filas)) {
        for (const fila of elemento.filas) if (Array.isArray(fila)) doc.font('Helvetica').fontSize(8).text(fila.map(String).join('  |  '), { indent: 14 });
      } else if ((elemento.tipo === 'imagen' || elemento.tipo === 'diagrama') &&
          (elemento.mime === 'image/png' || elemento.mime === 'image/jpeg') && typeof elemento.datos === 'string') {
        try {
          const bytes = Buffer.from(elemento.datos, 'base64');
          const valido = elemento.mime === 'image/png'
            ? bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))
            : bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
          if (!valido || bytes.length > 5 * 1024 * 1024) continue;
          this.espacio(doc, 150);
          doc.image(bytes, { fit: [doc.page.width - 120, 120], align: 'center' });
          if (typeof elemento.textoAlternativo === 'string') doc.font('Helvetica-Oblique').fontSize(8).text(elemento.textoAlternativo, { align: 'center' });
        } catch { /* Los recursos visuales inválidos no rompen el documento; el texto congelado se conserva. */ }
      }
    }
  }
}
