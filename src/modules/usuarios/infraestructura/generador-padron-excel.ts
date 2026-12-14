import ExcelJS from 'exceljs';
import type { GeneradorPadronExcelPort, FilaExportacionDocente, FilaExportacionEstudiante } from '../aplicacion/exportar-padron-usuarios.port';

const mimeXlsx = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

export class GeneradorPadronExcel implements GeneradorPadronExcelPort {
  public async estudiantes(filas: FilaExportacionEstudiante[]): Promise<Buffer> {
    return this.generar('Estudiantes', ['N.º', 'DNI', 'NOMBRE', 'CARRERA', 'SEDE', 'CICLO ACADÉMICO', 'ESTADO'], filas.map((f, i) => [i + 1, f.dni, f.nombre, f.carrera, f.sede, f.cicloAcademico, f.estado]));
  }

  public async docentes(filas: FilaExportacionDocente[]): Promise<Buffer> {
    return this.generar('Docentes', ['N.º', 'DNI', 'NOMBRE', 'CURSO', 'TIPO DE ASIGNACIÓN', 'SEDE', 'ESTADO'], filas.map((f, i) => [i + 1, f.dni, f.nombre, f.curso, f.tipoAsignacion, f.sede, f.estado]));
  }

  private async generar(nombre: string, encabezados: string[], filas: (string | number)[][]): Promise<Buffer> {
    const libro = new ExcelJS.Workbook();
    const hoja = libro.addWorksheet(nombre);
    hoja.addRow(encabezados);
    for (const fila of filas) {
      const renglon = hoja.addRow(fila);
      // Mantiene ceros iniciales y hace que Excel interprete el DNI como texto.
      renglon.getCell(2).numFmt = '@';
    }
    hoja.views = [{ state: 'frozen', ySplit: 1 }];
    hoja.autoFilter = { from: 'A1', to: `${String.fromCharCode(64 + encabezados.length)}1` };
    hoja.columns = encabezados.map((header, indice) => ({ header, width: indice === 2 ? 32 : 22 }));
    return Buffer.from(await libro.xlsx.writeBuffer());
  }
}

export { mimeXlsx as tipoMimePadronExcel };
