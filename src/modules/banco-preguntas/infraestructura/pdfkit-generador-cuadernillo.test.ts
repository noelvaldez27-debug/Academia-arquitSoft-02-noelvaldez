import { Cuadernillo } from '../dominio/cuadernillo';
import { PdfKitGeneradorCuadernillo } from './pdfkit-generador-cuadernillo';

test('CA-BP12 genera PDF legible con cursos y alternativas sin incluir claves', async () => {
  const datos = {
    simulacroId: 'simulacro-sintetico', nombre: 'Verano sintético', sedeId: '4', publicado: false,
    cursos: [{ id: 'algebra', nombre: 'Álgebra', preguntas: [{ enunciado: '¿Cuánto es 2 + 2?',
      alternativas: { A: '3', B: '4', C: '5', D: '6', E: '7' },
      visuales: { enunciado: [{ tipo: 'formula', texto: 'x² + y² = z²' },
        { tipo: 'tabla', filas: [['Dato', 'Valor'], ['x', '2']] },
        { tipo: 'imagen', mime: 'image/png', datos: 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/wioAAAAASUVORK5CYII=',
          textoAlternativo: 'Diagrama sintético' }] } }] }],
  } as Cuadernillo;
  // Simula un objeto legado que traiga un campo extra: el adaptador solo proyecta los campos permitidos.
  (datos.cursos[0].preguntas[0] as unknown as Record<string, unknown>).correcta = 'E-CLAVE-PRIVADA';
  const pdf = await new PdfKitGeneradorCuadernillo().generar(datos);
  expect(pdf.subarray(0, 5).toString()).toBe('%PDF-');
  expect(pdf.toString('latin1')).toContain('startxref');
  expect(pdf.length).toBeGreaterThan(500);
  expect(pdf.toString('latin1')).not.toContain('E-CLAVE-PRIVADA');
  expect(pdf.toString('latin1')).toContain('/Subtype /Image');
});

test('CA-BP12 rechaza una imagen cuya firma binaria no coincide con el tipo', async () => {
  const datos = { simulacroId: 'simulacro-sintetico', nombre: 'Verano sintético', sedeId: '4', publicado: false,
    cursos: [{ id: 'algebra', nombre: 'Álgebra', preguntas: [{ enunciado: 'Pregunta sintética',
      alternativas: { A: '1', B: '2', C: '3', D: '4', E: '5' }, visuales: { enunciado: [
        { tipo: 'imagen' as const, mime: 'image/png' as const, datos: 'aGVsbG8=', textoAlternativo: 'Imagen inválida' },
      ] } }] }] } as Cuadernillo;
  await expect(new PdfKitGeneradorCuadernillo().generar(datos)).rejects.toThrow('no coincide con el MIME');
});
