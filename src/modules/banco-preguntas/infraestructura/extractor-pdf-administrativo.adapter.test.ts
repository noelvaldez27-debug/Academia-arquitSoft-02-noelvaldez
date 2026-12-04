import PDFDocument from 'pdfkit';
import { ExtractorPdfAdministrativoAdapter } from './extractor-pdf-administrativo.adapter';
import { proponerPreguntasDesdeTextoLocal } from '../aplicacion/procesar-entrega-preguntas.use-case';

function pdf(texto: string, imagen?: Buffer): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const documento = new PDFDocument({ margin: 40 }); const partes: Buffer[] = [];
    documento.on('data', parte => partes.push(Buffer.from(parte)));
    documento.on('end', () => resolve(Buffer.concat(partes))); documento.on('error', reject);
    if (texto) documento.text(texto);
    if (imagen) { if (texto) documento.addPage(); documento.image(imagen, 40, 80, { width: 240 }); }
    documento.end();
  });
}

const imagenSintetica = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/wioAAAAASUVORK5CYII=', 'base64');
const pregunta = '1. ¿Cuánto es 2 + 2?\nA) 1\nB) 2\nC) 3\nD) 4\nE) 5';

test('extrae PDF digital por páginas y crea una propuesta con referencia de página y clave nula', async () => {
  const ocr = { reconocer: jest.fn() };
  const texto = await new ExtractorPdfAdministrativoAdapter(ocr).extraer(await pdf(pregunta));
  const propuestas = proponerPreguntasDesdeTextoLocal(texto, () => 'pregunta-pdf-digital-sintetica');
  expect(ocr.reconocer).not.toHaveBeenCalled();
  expect(propuestas).toHaveLength(1);
  expect(propuestas[0].contenido).toMatchObject({ paginaInicio: 1, correcta: null,
    alternativas: { A: '1', B: '2', C: '3', D: '4', E: '5' } });
});

test('detecta página sin texto, solicita OCR local secuencial y advierte revisión humana', async () => {
  const ocr = { reconocer: jest.fn().mockResolvedValue(pregunta) };
  const texto = await new ExtractorPdfAdministrativoAdapter(ocr).extraer(await pdf('', imagenSintetica));
  const propuestas = proponerPreguntasDesdeTextoLocal(texto, () => 'pregunta-pdf-escaneado-sintetico');
  expect(ocr.reconocer).toHaveBeenCalledTimes(1);
  expect(ocr.reconocer.mock.calls[0][0]).toBeInstanceOf(Buffer);
  expect(propuestas).toHaveLength(1);
  expect(propuestas[0].contenido).toMatchObject({ paginaInicio: 1, correcta: null,
    avisosExtraccion: [expect.stringContaining('OCR de la página 1')] });
});

test('conserva advertencia para alternativas faltantes y no inventa contenido', () => {
  const propuestas = proponerPreguntasDesdeTextoLocal('1. Pregunta sintética incompleta\nA) uno\nB) dos', () => 'incompleta');
  expect(propuestas[0].contenido.alternativas).toEqual({ A: 'uno', B: 'dos' });
  expect(propuestas[0].contenido.avisosExtraccion).toEqual([expect.stringContaining('C, D, E')]);
  expect(propuestas[0].contenido).toMatchObject({ correcta: null });
});

test('omite las secciones sintéticas de claves y soluciones sin propagarlas a las propuestas', () => {
  const texto = `1. Pregunta ficticia
A) uno
B) dos
C) tres
D) cuatro
E) cinco
Clave correcta: C
Solución: explicación ficticia confidencial
2. Segunda pregunta ficticia
A) seis
B) siete
C) ocho
D) nueve
E) diez`;
  const propuestas = proponerPreguntasDesdeTextoLocal(texto, () => 'pregunta-segura');
  expect(propuestas).toHaveLength(2);
  expect(JSON.stringify(propuestas)).not.toContain('Clave correcta');
  expect(JSON.stringify(propuestas)).not.toContain('explicación ficticia');
  expect(propuestas.every(p => p.contenido.correcta === null)).toBe(true);
});
