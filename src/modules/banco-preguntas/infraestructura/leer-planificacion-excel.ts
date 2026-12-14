import ExcelJS from 'exceljs';
import { ErrorBancoPreguntas } from '../dominio/errores';
import { leerLibroExcel } from '../../../compartido/infraestructura/leer-libro-excel';
import type { DocumentoPlanificacionExcel, ErrorImportacionPlan, FilaImportacionPlan } from '../aplicacion/planificacion-academica.use-case';

const normalizar = (v: unknown) => String(v ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '')
  .trim().replace(/\s+/g, ' ').toLocaleLowerCase('es');

function textoCelda(valor: ExcelJS.CellValue): string {
  if (typeof valor === 'string' || typeof valor === 'number') return String(valor).trim();
  if (valor && typeof valor === 'object' && 'richText' in valor) return valor.richText.map(parte => parte.text).join('').trim();
  return '';
}
function tieneValorNoAdmitido(valor: ExcelJS.CellValue): boolean {
  return Boolean(valor && typeof valor === 'object' && !('richText' in valor));
}

export async function leerPlanificacionExcel(buffer: Buffer): Promise<DocumentoPlanificacionExcel> {
  if (!Buffer.isBuffer(buffer) || !buffer.length || buffer.length > 5 * 1024 * 1024) {
    throw new ErrorBancoPreguntas('validacion', 'El archivo está vacío o supera 5 MB.');
  }
  let libro: ExcelJS.Workbook;
  try {
    libro = await leerLibroExcel(buffer);
  } catch (error) {
    throw new ErrorBancoPreguntas('validacion', error instanceof Error ? error.message : 'El archivo Excel no es válido.');
  }
  if (libro.worksheets.length !== 1 || libro.worksheets[0]?.name !== 'Planificación') {
    throw new ErrorBancoPreguntas('validacion', 'El archivo debe tener una sola hoja llamada “Planificación”.');
  }
  const hoja = libro.worksheets[0];
  if ((hoja.model.merges ?? []).length) throw new ErrorBancoPreguntas('validacion', 'La hoja Planificación no debe contener celdas combinadas.');
  if (hoja.rowCount > 19 || hoja.columnCount > 61) throw new ErrorBancoPreguntas('validacion', 'La plantilla admite hasta 18 filas y 60 semanas.');

  const encabezado = hoja.getRow(1);
  const ultimaColumna = encabezado.cellCount;
  if (normalizar(textoCelda(encabezado.getCell(1).value)) !== 'curso') {
    throw new ErrorBancoPreguntas('validacion', 'La primera columna debe llamarse Curso.');
  }
  const semanas: number[] = [];
  for (let col = 2; col <= ultimaColumna; col++) {
    const valor = textoCelda(encabezado.getCell(col).value);
    const coincide = /^semana\s+(\d+)$/i.exec(valor);
    const numero = coincide ? Number(coincide[1]) : NaN;
    if (!Number.isSafeInteger(numero) || numero !== col - 1) {
      throw new ErrorBancoPreguntas('validacion', 'Las columnas deben llamarse Semana 1, Semana 2 y continuar en orden, sin duplicados ni columnas extra.');
    }
    semanas.push(numero);
  }
  if (!semanas.length) throw new ErrorBancoPreguntas('validacion', 'La plantilla debe incluir al menos una columna Semana.');

  const filas: FilaImportacionPlan[] = [];
  const errores: ErrorImportacionPlan[] = [];
  const cursosVistos = new Set<string>();
  for (let numeroFila = 2; numeroFila <= hoja.rowCount; numeroFila++) {
    const row = hoja.getRow(numeroFila);
    const curso = textoCelda(row.getCell(1).value);
    const hayTemas = semanas.some(semana => textoCelda(row.getCell(semana + 1).value).split(/\r?\n/).some(t => t.trim()));
    if (!curso && !hayTemas) continue;
    if (!curso) {
      errores.push({ fila: numeroFila, celdaOrigen: `A${numeroFila}`, curso: '', mensaje: 'Falta el nombre del curso.' });
      continue;
    }
    const clave = normalizar(curso);
    const repetido = cursosVistos.has(clave);
    cursosVistos.add(clave);
    if (repetido) errores.push({ fila: numeroFila, celdaOrigen: `A${numeroFila}`, curso, mensaje: 'El curso aparece más de una vez.' });
    for (const semana of semanas) {
      const columna = semana + 1;
      const celda = row.getCell(columna);
      const valor = textoCelda(celda.value);
      if (tieneValorNoAdmitido(celda.value)) {
        errores.push({ fila: numeroFila, celdaOrigen: celda.address, curso, mensaje: 'La celda contiene un formato no admitido; escribe temas como texto plano, sin fórmulas ni vínculos.' });
        continue;
      }
      const temas = valor.split(/\r?\n/).map(t => t.trim()).filter(Boolean);
      temas.forEach((tema, indice) => filas.push({ fila: numeroFila,
        celdaOrigen: `${row.getCell(columna).address}${temas.length > 1 ? ` · línea ${indice + 1}` : ''}`,
        semana, curso, tema, ...(repetido ? { errorCurso: 'El curso aparece más de una vez.' } : {}) }));
    }
  }
  if (!filas.length && !errores.length) throw new ErrorBancoPreguntas('validacion', 'El archivo no contiene temas para importar.');
  return { semanas, filas, errores };
}

export async function crearPlantillaPlanificacion(cursos: { id: string; nombre: string }[], cantidadSemanas: number) {
  if (!Number.isSafeInteger(cantidadSemanas) || cantidadSemanas < 1 || cantidadSemanas > 60) {
    throw new ErrorBancoPreguntas('validacion', 'El ciclo debe tener entre 1 y 60 semanas completas.');
  }
  const catalogo = [...cursos].sort((a, b) => a.nombre.localeCompare(b.nombre, 'es', { sensitivity: 'base' }));
  if (catalogo.length !== 17 || new Set(catalogo.map(c => c.id)).size !== 17) {
    throw new ErrorBancoPreguntas('conflicto', 'El catálogo oficial debe contener 17 cursos únicos para crear la plantilla.');
  }
  const libro = new ExcelJS.Workbook();
  libro.creator = 'EVALUA-NET';
  const hoja = libro.addWorksheet('Planificación');
  hoja.views = [{ state: 'frozen', ySplit: 1, xSplit: 1, topLeftCell: 'B2', activeCell: 'B2' }];
  const encabezados = ['Curso', ...Array.from({ length: cantidadSemanas }, (_, i) => `Semana ${i + 1}`)];
  hoja.addRow(encabezados);
  hoja.getRow(1).height = 30;
  hoja.getRow(1).font = { bold: true, color: { argb: 'FFFFFFFF' } };
  hoja.getRow(1).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF16324F' } };
  hoja.getRow(1).alignment = { vertical: 'middle', horizontal: 'center', wrapText: true };
  hoja.columns = [{ width: 28 }, ...Array.from({ length: cantidadSemanas }, () => ({ width: 32 }))];
  const borde: Partial<ExcelJS.Borders> = { bottom: { style: 'thin', color: { argb: 'FFD5DEE8' } },
    left: { style: 'thin', color: { argb: 'FFD5DEE8' } }, right: { style: 'thin', color: { argb: 'FFD5DEE8' } } };
  for (const curso of catalogo) {
    const row = hoja.addRow([curso.nombre, ...Array.from({ length: cantidadSemanas }, () => '')]);
    row.height = 32;
    row.alignment = { vertical: 'top', wrapText: true };
    row.eachCell({ includeEmpty: true }, cell => { cell.border = borde; });
    row.getCell(1).font = { bold: true };
  }
  return Buffer.from(await libro.xlsx.writeBuffer());
}
