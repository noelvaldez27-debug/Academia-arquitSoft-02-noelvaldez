import ExcelJS from 'exceljs';
import * as XLSX from 'xlsx';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { leerPlanificacionExcel, crearPlantillaPlanificacion } from './leer-planificacion-excel';

const cursos = ['Zoología', 'Álgebra', 'Aritmética', 'Geometría', 'Trigonometría', 'Física', 'Química', 'Biología', 'Anatomía', 'Lenguaje', 'Literatura', 'Historia', 'Geografía', 'Economía', 'Filosofía', 'Psicología', 'Educación Cívica']
  .map((nombre, i) => ({ id: `curso-${i + 1}`, nombre }));
const bufferLibro = async (libro: ExcelJS.Workbook) => Buffer.from(await libro.xlsx.writeBuffer());

describe('planificación semanal matricial en Excel', () => {
  it('acepta XLSX generado con openpyxl y XLS BIFF legado', async () => {
    const openpyxl = await readFile(path.resolve(process.cwd(), 'pruebas/fixtures/excel/openpyxl-planificacion.xlsx'));
    await expect(leerPlanificacionExcel(openpyxl)).resolves.toMatchObject({
      filas: [expect.objectContaining({ curso: 'Álgebra', tema: 'Números reales', semana: 1 })],
    });
    const libro = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(libro, XLSX.utils.aoa_to_sheet([['Curso', 'Semana 1'], ['Álgebra', 'Números reales']]), 'Planificación');
    const xls = XLSX.write(libro, { type: 'buffer', bookType: 'biff8' }) as Buffer;
    await expect(leerPlanificacionExcel(xls)).resolves.toMatchObject({
      filas: [expect.objectContaining({ curso: 'Álgebra', tema: 'Números reales', semana: 1 })],
    });
  });

  it('genera plantilla con una hoja, 17 cursos ordenados y semanas dinámicas; puede volver a leerse', async () => {
    const bytes = await crearPlantillaPlanificacion(cursos, 11);
    const libro = new ExcelJS.Workbook(); await libro.xlsx.load(bytes as unknown as Parameters<typeof libro.xlsx.load>[0]);
    expect(libro.worksheets.map(h => h.name)).toEqual(['Planificación']);
    const hoja = libro.getWorksheet('Planificación')!;
    expect(hoja.rowCount).toBe(18);
    expect(hoja.columnCount).toBe(12);
    expect(hoja.getRow(1).values).toEqual([, 'Curso', ...Array.from({ length: 11 }, (_, i) => `Semana ${i + 1}`)]);
    expect(hoja.getCell('A2').text).toBe('Álgebra');
    expect(hoja.getCell('B2').value).toBe('');
    expect(hoja.views[0]).toMatchObject({ state: 'frozen', xSplit: 1, ySplit: 1 });
    hoja.getCell('B2').value = 'Funciones';
    const plantillaCompletada = Buffer.from(await libro.xlsx.writeBuffer());
    await expect(leerPlanificacionExcel(plantillaCompletada)).resolves.toMatchObject({
      semanas: Array.from({ length: 11 }, (_, i) => i + 1),
      filas: [expect.objectContaining({ fila: 2, celdaOrigen: 'B2', curso: 'Álgebra', tema: 'Funciones' })], errores: [],
    });
  });

  it('lee un libro matricial compatible externo y separa solo por saltos de línea conservando celda y fila', async () => {
    const libro = new ExcelJS.Workbook(); const hoja = libro.addWorksheet('Planificación');
    hoja.addRow(['Curso', 'Semana 1', 'Semana 2']);
    hoja.addRow(['Álgebra', 'Funciones, límites\nDerivadas; integrales', '']);
    const r = await leerPlanificacionExcel(await bufferLibro(libro));
    expect(r.semanas).toEqual([1, 2]);
    expect(r.filas).toEqual([
      { fila: 2, celdaOrigen: 'B2 · línea 1', semana: 1, curso: 'Álgebra', tema: 'Funciones, límites' },
      { fila: 2, celdaOrigen: 'B2 · línea 2', semana: 1, curso: 'Álgebra', tema: 'Derivadas; integrales' },
    ]);
    expect(r.errores).toEqual([]);
  });

  it('lee una fixture XLSX OOXML sintética independiente del generador ExcelJS', async () => {
    const externo = await readFile(path.join(__dirname, 'fixtures', 'planificacion-externa-sintetica.xlsx'));
    await expect(leerPlanificacionExcel(externo)).resolves.toMatchObject({
      semanas: [1, 2], filas: [
        expect.objectContaining({ fila: 2, celdaOrigen: 'B2 · línea 1', tema: 'Funciones, límites' }),
        expect.objectContaining({ fila: 2, celdaOrigen: 'B2 · línea 2', tema: 'Derivadas; integrales' }),
      ], errores: [],
    });
  });

  it('informa cursos duplicados, temas sin curso y no convierte celdas vacías en eliminaciones', async () => {
    const libro = new ExcelJS.Workbook(); const hoja = libro.addWorksheet('Planificación');
    hoja.addRow(['Curso', 'Semana 1']);
    hoja.addRow(['Álgebra', '']);
    hoja.addRow(['Álgebra', 'Funciones']);
    hoja.addRow(['', 'Tema sin curso']);
    const r = await leerPlanificacionExcel(await bufferLibro(libro));
    expect(r.filas).toEqual([{ fila: 3, celdaOrigen: 'B3', semana: 1, curso: 'Álgebra', tema: 'Funciones', errorCurso: 'El curso aparece más de una vez.' }]);
    expect(r.errores).toEqual([
      { fila: 3, celdaOrigen: 'A3', curso: 'Álgebra', mensaje: 'El curso aparece más de una vez.' },
      { fila: 4, celdaOrigen: 'A4', curso: '', mensaje: 'Falta el nombre del curso.' },
    ]);
  });

  it('rechaza hojas, encabezados, semanas duplicadas, combinaciones y archivos que no sean XLSX válidos', async () => {
    const hojaIncorrecta = new ExcelJS.Workbook(); hojaIncorrecta.addWorksheet('Datos').addRow(['Curso', 'Semana 1']);
    await expect(leerPlanificacionExcel(await bufferLibro(hojaIncorrecta))).rejects.toThrow('una sola hoja llamada');
    const encabezado = new ExcelJS.Workbook(); encabezado.addWorksheet('Planificación').addRow(['Curso', 'Semana 1', 'Semana 1']);
    await expect(leerPlanificacionExcel(await bufferLibro(encabezado))).rejects.toThrow('sin duplicados');
    const combinadas = new ExcelJS.Workbook(); const h = combinadas.addWorksheet('Planificación'); h.addRow(['Curso', 'Semana 1']); h.mergeCells('A2:B2');
    await expect(leerPlanificacionExcel(await bufferLibro(combinadas))).rejects.toThrow('celdas combinadas');
    await expect(leerPlanificacionExcel(Buffer.from('sintético inválido'))).rejects.toThrow('.xlsx o .xls válido');
  });

  it('marca fórmulas como error en vez de tratarlas como una celda vacía', async () => {
    const libro = new ExcelJS.Workbook(); const hoja = libro.addWorksheet('Planificación');
    hoja.addRow(['Curso', 'Semana 1']); hoja.addRow(['Álgebra', '']); hoja.getCell('B2').value = { formula: '"Tema"', result: 'Tema' };
    await expect(leerPlanificacionExcel(await bufferLibro(libro))).resolves.toMatchObject({
      filas: [], errores: [expect.objectContaining({ fila: 2, celdaOrigen: 'B2', mensaje: expect.stringContaining('texto plano') })],
    });
  });

  it('genera distinto número de semanas y rechaza catálogos incompletos', async () => {
    const bytes = await crearPlantillaPlanificacion(cursos, 3);
    const libro = new ExcelJS.Workbook(); await libro.xlsx.load(bytes as unknown as Parameters<typeof libro.xlsx.load>[0]);
    expect(libro.getWorksheet('Planificación')?.columnCount).toBe(4);
    await expect(crearPlantillaPlanificacion(cursos.slice(0, 16), 3)).rejects.toThrow('17 cursos únicos');
  });
});
