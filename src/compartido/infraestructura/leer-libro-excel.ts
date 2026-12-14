import ExcelJS from 'exceljs';
import * as XLSX from 'xlsx';

export type FormatoExcel = 'xlsx' | 'xls';

const FIRMA_OLE = Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]);

/** Identifica el formato por su contenido, nunca por el MIME informado por el cliente. */
export function detectarFormatoExcel(buffer: Buffer): FormatoExcel | null {
  if (buffer.length >= 4 && buffer[0] === 0x50 && buffer[1] === 0x4b) return 'xlsx';
  if (buffer.length >= FIRMA_OLE.length && buffer.subarray(0, FIRMA_OLE.length).equals(FIRMA_OLE)) return 'xls';
  return null;
}

/** Parsea ambos formatos con SheetJS y copia valores al modelo común usado por los validadores. */
export async function leerLibroExcel(buffer: Buffer): Promise<ExcelJS.Workbook> {
  const formato = detectarFormatoExcel(buffer);
  if (!formato) throw new Error('El archivo debe ser un libro .xlsx o .xls válido.');
  try {
    const origen = XLSX.read(buffer, { type: 'buffer', cellFormula: true, cellDates: false, bookVBA: false });
    if (!origen.SheetNames.length) throw new Error('El libro no contiene hojas.');
    const libro = new ExcelJS.Workbook();
    for (const nombre of origen.SheetNames) {
      const hojaOrigen = origen.Sheets[nombre];
      const hojaDestino = libro.addWorksheet(nombre);
      const referencia = hojaOrigen['!ref'];
      if (!referencia) continue;
      const rango = XLSX.utils.decode_range(referencia);
      if (rango.e.r >= 10_000 || rango.e.c >= 16_384) throw new Error('El rango de celdas es demasiado grande.');
      hojaDestino.getRow(rango.e.r + 1);
      let celdas = 0;
      for (const direccion of Object.keys(hojaOrigen)) {
        if (direccion.startsWith('!')) continue;
        const posicion = XLSX.utils.decode_cell(direccion);
        if (++celdas > 1_000_000) throw new Error('El libro contiene demasiadas celdas.');
        const fuente = hojaOrigen[direccion];
        const celda = hojaDestino.getCell(posicion.r + 1, posicion.c + 1);
        if (fuente.f) celda.value = { formula: fuente.f, result: fuente.v };
        else if (fuente.t === 'e') celda.value = { error: String(fuente.w ?? fuente.v ?? '#VALUE!') as ExcelJS.CellErrorValue['error'] };
        else celda.value = fuente.v ?? null;
      }
      for (const combinado of hojaOrigen['!merges'] ?? []) {
        hojaDestino.mergeCells(XLSX.utils.encode_range(combinado));
      }
    }
    return libro;
  } catch {
    throw new Error(formato === 'xls'
      ? 'No se pudo leer el archivo .xls. Comprueba que no esté dañado o protegido con contraseña.'
      : 'No se pudo leer el archivo .xlsx. Comprueba que no esté dañado o protegido con contraseña.');
  }
}
