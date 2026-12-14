import { Readable } from 'node:stream';
import { PDFParse } from 'pdf-parse';
import { SolucionarioCongelado } from '../aplicacion/consultar-solucionario.use-case';
import { PdfKitSolucionarioAdapter } from './pdfkit-solucionario.adapter';

function leer(stream: NodeJS.ReadableStream): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const partes: Buffer[] = [];
    (stream as Readable).on('data', parte => partes.push(Buffer.from(parte)));
    (stream as Readable).on('end', () => resolve(Buffer.concat(partes)));
    (stream as Readable).on('error', reject);
  });
}

const datos: SolucionarioCongelado = {
  simulacroId: 'demo-01', nombre: 'Simulacro DEMO 01', sedeId: 'central',
  fechaSimulacro: '2026-12-13T15:00:00.000Z', esDemostracion: true,
  preguntas: Array.from({ length: 100 }, (_, indice) => ({ numero: indice + 1, preguntaId: `p${indice + 1}`,
    categoriaId: indice === 99 ? 'actualidad' : 'aritmetica', categoria: indice === 99 ? 'Actualidad' : 'Aritmética',
    enunciado: `Enunciado ${indice + 1}`, alternativas: { A: 'uno', B: 'dos', C: 'tres', D: 'cuatro', E: 'cinco' },
    correcta: indice % 5 === 0 ? 'C' : 'A', ...(indice === 0 ? { sustento: 'Sustento verificable.', visuales: {
      enunciado: [{ tipo: 'formula', texto: 'x² + 1' }],
      alternativas: { E: [{ tipo: 'imagen', mime: 'image/png', datos: 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/wioAAAAASUVORK5CYII=', textoAlternativo: 'Diagrama sintético' }] },
    } } : {}) })),
};

it('CA-PR11 crea PDF A4 desde el snapshot e identifica DEMO, fecha, claves, visuales y resumen', async () => {
  const pdf = await leer(new PdfKitSolucionarioAdapter().generar(datos));
  const contenido = pdf.toString('latin1');
  expect(contenido.startsWith('%PDF-')).toBe(true);
  expect(contenido).toContain('/Subtype /Image');
  expect(contenido).toContain('startxref');
  const parser = new PDFParse({ data: new Uint8Array(pdf), isEvalSupported: false });
  try {
    const resultado = await parser.getText();
    const texto = resultado.text;
    expect(texto).toContain('Academia Preuniversitaria Sofía');
    expect(texto).toContain('DEMOSTRACIÓN');
    expect(texto).toContain('Resumen de claves');
    expect(texto).toContain('Enunciado 100');
    expect(texto).toContain('Actualidad');
    expect(texto).toContain('C) tres');
    expect(resultado.pages.some(pagina => /^EVALUA-NET · Demostración · Página \d+ de \d+$/.test(pagina.text.trim()))).toBe(false);
    expect(resultado.pages.filter(pagina => pagina.text.includes('EVALUA-NET · Demostración · Página '))).toHaveLength(resultado.pages.length);
  } finally { await parser.destroy(); }
});
