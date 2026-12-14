import ExcelJS from 'exceljs';
import { ErrorValidacion } from '../dominio/errores';
import type { FilaCrudaDocenteExcel, LectorDocentesExcel, ResultadoLecturaDocentesExcel } from '../aplicacion/carga-docentes-excel.port';
import { leerLibroExcel } from '../../../compartido/infraestructura/leer-libro-excel';

const cabeceras = ['DNI', 'NOMBRE', 'CURSO', 'TIPO', 'SEDE'] as const;
const normalizar = (valor: unknown) => String(valor ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().replace(/\s+/g, ' ').toLocaleUpperCase('es');

export const leerExcelDocentes: LectorDocentesExcel = async (archivo, opciones): Promise<ResultadoLecturaDocentesExcel> => {
  const maxBytes = opciones?.maxBytes ?? 10 * 1024 * 1024;
  if (!Buffer.isBuffer(archivo) || archivo.length < 4) throw new ErrorValidacion('El archivo Excel está vacío o no es válido.');
  if (archivo.length > maxBytes) throw new ErrorValidacion('El archivo Excel supera el límite permitido.');
  let libro: ExcelJS.Workbook;
  try { libro = await leerLibroExcel(archivo); } catch (error) { throw new ErrorValidacion(error instanceof Error ? error.message : 'El archivo Excel no es válido.'); }
  if (libro.worksheets.length !== 1) throw new ErrorValidacion('La plantilla de docentes debe contener una sola hoja.');
  const hoja = libro.worksheets[0];
  const filaCabecera = hoja.getRow(1).values as unknown[];
  const indices = new Map<string, number>();
  for (let i = 1; i < filaCabecera.length; i++) {
    const valor = normalizar(filaCabecera[i]);
    if (!valor) continue;
    if ((cabeceras as readonly string[]).includes(valor)) {
      if (indices.has(valor)) throw new ErrorValidacion(`La columna ${valor} está duplicada.`);
      indices.set(valor, i);
    }
  }
  for (const campo of opciones?.sedeObligatoria ? cabeceras : cabeceras.slice(0, 4)) {
    if (!indices.has(campo)) throw new ErrorValidacion(`Falta la columna obligatoria ${campo}.`);
  }
  if (hoja.rowCount > (opciones?.maxFilas ?? 5000) + 1) throw new ErrorValidacion('El archivo supera el máximo de filas permitido.');
  const filas: FilaCrudaDocenteExcel[] = [];
  const errores: ResultadoLecturaDocentesExcel['errores'] = [];
  for (let numeroFila = 2; numeroFila <= hoja.rowCount; numeroFila++) {
    const row = hoja.getRow(numeroFila);
    const leer = (campo: string) => row.getCell(indices.get(campo) ?? 0).value;
    const valores = ['DNI', 'NOMBRE', 'CURSO', 'TIPO', ...(indices.has('SEDE') ? ['SEDE'] : [])].map(leer);
    if (valores.every(v => String(v ?? '').trim() === '')) continue;
    const dniValor = leer('DNI');
    const dni = typeof dniValor === 'number' && Number.isSafeInteger(dniValor) ? String(dniValor) : String(dniValor ?? '').trim();
    const nombre = String(leer('NOMBRE') ?? '').trim().replace(/\s+/g, ' ');
    const curso = String(leer('CURSO') ?? '').trim().replace(/\s+/g, ' ');
    const tipo = normalizar(leer('TIPO'));
    const sede = indices.has('SEDE') ? String(leer('SEDE') ?? '').trim().replace(/\s+/g, ' ') : undefined;
    if (!/^\d{8}$/.test(dni) || !nombre || nombre.length > 255 || !curso || !tipo || (opciones?.sedeObligatoria && !sede)) {
      errores.push({ numeroFila, detalle: 'Revisa DNI, nombre, curso, tipo y sede requeridos.' });
      continue;
    }
    filas.push({ numeroFila, dni, nombre, curso, tipo, ...(sede ? { sede } : {}) });
  }
  return { filas, errores };
};
