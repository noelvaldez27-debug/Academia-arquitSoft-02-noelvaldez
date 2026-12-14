import ExcelJS from 'exceljs';
import * as XLSX from 'xlsx';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { ErrorValidacion } from '../dominio/errores';
import { leerExcelDocentes } from './leer-excel-docentes';

async function libro(headers:string[],values:unknown[]){const wb=new ExcelJS.Workbook();const ws=wb.addWorksheet('Docentes');ws.addRow(headers);ws.addRow(values);return Buffer.from(await wb.xlsx.writeBuffer());}
describe('leerExcelDocentes',()=>{
  it('lee un XLSX generado con openpyxl y un XLS BIFF legado',async()=>{
    const externo=await readFile(resolve(process.cwd(),'pruebas/fixtures/excel/openpyxl-docentes.xlsx'));
    await expect(leerExcelDocentes(externo)).resolves.toMatchObject({filas:[{dni:'90000002',nombre:'Docente Sintetico',curso:'Algebra'}]});
    const libro=XLSX.utils.book_new();XLSX.utils.book_append_sheet(libro,XLSX.utils.aoa_to_sheet([['DNI','NOMBRE','CURSO','TIPO'],['90000004','Docente XLS','Fisica','REFUERZO']]),'Docentes');
    const xls=XLSX.write(libro,{type:'buffer',bookType:'biff8'}) as Buffer;
    await expect(leerExcelDocentes(xls)).resolves.toMatchObject({filas:[{dni:'90000004',nombre:'Docente XLS',tipo:'REFUERZO'}]});
  });
  it('lee DNI numérico o textual, omite columnas no requeridas y normaliza campos',async()=>{
    const file=await libro(['N.º','DNI','NOMBRE','CURSO','TIPO'],[1,90000001,'  Docente   Sintético ','Álgebra','titular']);
    await expect(leerExcelDocentes(file)).resolves.toMatchObject({filas:[{numeroFila:2,dni:'90000001',nombre:'Docente Sintético',curso:'Álgebra',tipo:'TITULAR'}]});
  });
  it('requiere SEDE para AG y acepta que AS la omita',async()=>{
    const file=await libro(['DNI','NOMBRE','CURSO','TIPO'],['90000002','Docente Sintética','Física','REFUERZO']);
    await expect(leerExcelDocentes(file,{sedeObligatoria:true})).rejects.toThrow('Falta la columna obligatoria SEDE');
    await expect(leerExcelDocentes(file)).resolves.toMatchObject({filas:[{dni:'90000002'}]});
  });
  it('rechaza encabezados duplicados y no completa ceros en DNI numérico',async()=>{
    const duplicate=await libro(['DNI','DNI','NOMBRE','CURSO','TIPO'],['90000003','90000004','Docente','Álgebra','TITULAR']);
    await expect(leerExcelDocentes(duplicate)).rejects.toThrow(ErrorValidacion);
    const short=await libro(['DNI','NOMBRE','CURSO','TIPO'],[1234567,'Docente','Álgebra','TITULAR']);
    await expect(leerExcelDocentes(short)).resolves.toMatchObject({errores:[{numeroFila:2}]});
  });
});
