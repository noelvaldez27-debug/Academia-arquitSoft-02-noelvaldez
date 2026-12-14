import ExcelJS from 'exceljs';
import { GeneradorPadronExcel } from './generador-padron-excel';

describe('GeneradorPadronExcel', () => {
  it('genera una hoja de estudiantes con cabeceras exactas y DNI textual', async () => {
    const bytes = await new GeneradorPadronExcel().estudiantes([{ dni: '00123456', nombre: 'Estudiante Sintético', carrera: 'MEDICINA', sede: 'Central', cicloAcademico: 'Ciclo de prueba', estado: 'ACTIVO' }]);
    const libro = new ExcelJS.Workbook(); await libro.xlsx.load(bytes as unknown as Parameters<typeof libro.xlsx.load>[0]);
    expect(libro.worksheets).toHaveLength(1);
    const hoja = libro.worksheets[0];
    expect(hoja.getRow(1).values).toEqual([undefined, 'N.º', 'DNI', 'NOMBRE', 'CARRERA', 'SEDE', 'CICLO ACADÉMICO', 'ESTADO']);
    expect(hoja.getCell('B2').value).toBe('00123456');
    expect(hoja.getCell('B2').numFmt).toBe('@');
    expect(JSON.stringify(hoja.getSheetValues())).not.toMatch(/password|token|hash|credencial/i);
  });

  it('genera una hoja docente que conserva una fila por asignación recibida', async () => {
    const bytes = await new GeneradorPadronExcel().docentes([
      { dni: '00123456', nombre: 'Docente Sintético', curso: 'Álgebra', tipoAsignacion: 'TITULAR_TEORIA', sede: 'Central', estado: 'ACTIVO' },
      { dni: '00123456', nombre: 'Docente Sintético', curso: 'Álgebra', tipoAsignacion: 'SEMINARIO_REFUERZO', sede: 'Hana', estado: 'ACTIVO' },
    ]);
    const libro = new ExcelJS.Workbook(); await libro.xlsx.load(bytes as unknown as Parameters<typeof libro.xlsx.load>[0]);
    expect(libro.worksheets).toHaveLength(1);
    const hoja = libro.worksheets[0];
    expect(hoja.getRow(1).values).toEqual([undefined, 'N.º', 'DNI', 'NOMBRE', 'CURSO', 'TIPO DE ASIGNACIÓN', 'SEDE', 'ESTADO']);
    expect(hoja.rowCount).toBe(3);
    expect(hoja.getCell('F3').value).toBe('Hana');
  });
});
