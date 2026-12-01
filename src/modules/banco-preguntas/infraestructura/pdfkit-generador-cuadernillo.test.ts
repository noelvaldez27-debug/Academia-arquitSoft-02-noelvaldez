import { Cuadernillo } from '../dominio/cuadernillo';
import { PdfKitGeneradorCuadernillo } from './pdfkit-generador-cuadernillo';

test('CA-BP12 genera PDF legible con cursos y alternativas sin incluir claves', async () => {
  const datos = {
    simulacroId: 'simulacro-sintetico', nombre: 'Verano sintético', sedeId: '4', publicado: false,
    cursos: [{ id: 'algebra', nombre: 'Álgebra', preguntas: [{ enunciado: '¿Cuánto es 2 + 2?',
      alternativas: { A: '3', B: '4', C: '5', D: '6', E: '7' } }] }],
  } as Cuadernillo;
  // Simula un objeto legado que traiga un campo extra: el adaptador solo proyecta los campos permitidos.
  (datos.cursos[0].preguntas[0] as unknown as Record<string, unknown>).correcta = 'E-CLAVE-PRIVADA';
  const pdf = await new PdfKitGeneradorCuadernillo().generar(datos);
  expect(pdf.subarray(0, 5).toString()).toBe('%PDF-');
  expect(pdf.toString('latin1')).toContain('startxref');
  expect(pdf.length).toBeGreaterThan(500);
  expect(pdf.toString('latin1')).not.toContain('E-CLAVE-PRIVADA');
});
