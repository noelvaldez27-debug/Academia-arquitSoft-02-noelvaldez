import PDFDocument from 'pdfkit';
import { proponerPreguntasDesdeTextoLocal } from '../aplicacion/procesar-entrega-preguntas.use-case';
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
});
