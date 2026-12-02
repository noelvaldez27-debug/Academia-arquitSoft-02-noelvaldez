import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import PDFDocument from 'pdfkit';
import { proponerPreguntasDesdeTextoLocal } from '../aplicacion/procesar-entrega-preguntas.use-case';
import { ExtractorDocxAdapter } from './extractor-docx.adapter';
import { ExtractorPdfAdapter } from './extractor-pdf.adapter';

const documentoEstructurado = `Corpus escolar completamente ficticio — Matemática
1. ¿Cuánto es 3 + 4?
A) 5
B) 6
C) 7
D) 8
E) 9
Clave: C`;

function crearPdfSintetico(texto: string): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const documento = new PDFDocument({ margin: 40 });
    const partes: Buffer[] = [];
    documento.on('data', parte => partes.push(Buffer.from(parte)));
    documento.on('end', () => resolve(Buffer.concat(partes)));
    documento.on('error', reject);
    documento.fontSize(11).text(texto);
    documento.end();
  });
}

function crearPdfVisualSintetico(): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const documento = new PDFDocument({ margin: 40 });
    const partes: Buffer[] = [];
    documento.on('data', parte => partes.push(Buffer.from(parte)));
    documento.on('end', () => resolve(Buffer.concat(partes)));
    documento.on('error', reject);
    documento.fontSize(11).text('1. Pregunta sintética: calcula x + 1 cuando x = 2.');
    documento.text('Magnitud | Valor');
    documento.text('Longitud | 4 cm');
    documento.image(Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/wioAAAAASUVORK5CYII=', 'base64'), 40, 110, { width: 24 });
    documento.text('A) 2\nB) 3\nC) 4\nD) 5\nE) 6\nClave: B', 40, 150);
    documento.end();
  });
}

function crearPdfAmbiguoSintetico(): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const documento = new PDFDocument({ margin: 40 });
    const partes: Buffer[] = [];
    documento.on('data', parte => partes.push(Buffer.from(parte)));
    documento.on('end', () => resolve(Buffer.concat(partes)));
    documento.on('error', reject);
    documento.fontSize(10).text('1. Pregunta sintética uno');
    documento.text('A) uno\nB) dos\nC) tres\nD) cuatro\nE) cinco');
    documento.text('2. Pregunta sintética dos');
    documento.text('A) seis\nB) siete\nC) ocho\nD) nueve\nE) diez');
    documento.image(Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/wioAAAAASUVORK5CYII=', 'base64'), 40, 230, { width: 24 });
    documento.end();
  });
}

describe('AC10 · corpus confidencial sintético y extracción local', () => {
  test('el PDF estructurado produce una propuesta pendiente y nunca asigna la clave fuente', async () => {
    const pdf = await crearPdfSintetico(documentoEstructurado);
    const extraido = await new ExtractorPdfAdapter().extraer(pdf);
    const propuestas = proponerPreguntasDesdeTextoLocal(extraido, () => 'pregunta-sintetica-01');

    expect(extraido).toContain('¿Cuánto es 3 + 4?');
    expect(propuestas).toHaveLength(1);
    expect(propuestas[0]).toMatchObject({
      id: 'pregunta-sintetica-01', estado: 'PENDIENTE_VALIDACION',
      contenido: { enunciado: '¿Cuánto es 3 + 4?', alternativas: { A: '5', B: '6', C: '7', D: '8', E: '9' }, correcta: null },
    });
    expect(JSON.stringify(propuestas)).not.toMatch(/Clave: C|correcta[^,}]*C/);
  });

  test('el material ambiguo conserva solo las alternativas presentes y queda pendiente de revisión', () => {
    const propuestas = proponerPreguntasDesdeTextoLocal(`1. Pregunta sintética ambigua\nA) uno\nB) dos\nC) tres\nD) cuatro\nClave: B`,
      () => 'pregunta-sintetica-02');

    expect(propuestas).toHaveLength(1);
    expect(propuestas[0]).toMatchObject({ id: 'pregunta-sintetica-02', estado: 'PENDIENTE_VALIDACION',
      contenido: { correcta: null, alternativas: { A: 'uno', B: 'dos', C: 'tres', D: 'cuatro' } } });
    expect(propuestas[0].contenido.alternativas).not.toHaveProperty('E');
  });

  test('el corpus DOCX sintético conserva fórmula, tabla e imagen en la propuesta revisable', async () => {
    const docx = readFileSync(join(__dirname, 'fixtures', 'ac10-sintetico-visual.docx'));
    const extraido = await new ExtractorDocxAdapter().extraerParaPreguntas(docx);
    const propuestas = proponerPreguntasDesdeTextoLocal(extraido, () => 'pregunta-docx-sintetica');
    expect(propuestas).toHaveLength(1);
    expect(JSON.stringify(propuestas[0])).toContain('x + 1');
    expect(propuestas[0].contenido).toMatchObject({ correcta: null,
      visuales: { enunciado: expect.arrayContaining([
        expect.objectContaining({ tipo: 'imagen', mime: 'image/png' }),
        expect.objectContaining({ tipo: 'tabla', filas: [['Magnitud', 'Valor'], ['Longitud', '4 cm']] }),
      ]) } });
    expect(propuestas[0].estado).toBe('PENDIENTE_VALIDACION');
    expect(JSON.stringify(propuestas[0])).not.toContain('Clave: B');
  });

  test('el corpus PDF sintético asocia imagen solo a la pregunta única de la página y conserva tabla/fórmula textual', async () => {
    const pdf = await crearPdfVisualSintetico();
    const extraido = await new ExtractorPdfAdapter().extraerParaPreguntas(pdf);
    const propuestas = proponerPreguntasDesdeTextoLocal(extraido, () => 'pregunta-pdf-visual-sintetica');
    expect(extraido).toContain('Magnitud | Valor');
    expect(extraido).toContain('x + 1');
    expect(propuestas).toHaveLength(1);
    expect(propuestas[0]).toMatchObject({ estado: 'PENDIENTE_VALIDACION',
      contenido: { correcta: null, visuales: { enunciado: [expect.objectContaining({ tipo: 'imagen', mime: 'image/png' })] } } });
    expect(JSON.stringify(propuestas[0])).not.toContain('Clave: B');
  });

  test('el corpus PDF no adivina a cuál de dos preguntas de la página pertenece la imagen', async () => {
    const pdf = await crearPdfAmbiguoSintetico();
    const extraido = await new ExtractorPdfAdapter().extraerParaPreguntas(pdf);
    const propuestas = proponerPreguntasDesdeTextoLocal(extraido, () => 'pregunta-pdf-ambigua');
    expect(propuestas).toHaveLength(2);
    expect(propuestas.every(propuesta => !propuesta.contenido.visuales)).toBe(true);
    expect(propuestas.at(-1)?.contenido.avisosExtraccion).toEqual([
      expect.stringContaining('asociación a una pregunta no es inequívoca'),
    ]);
  });
});
