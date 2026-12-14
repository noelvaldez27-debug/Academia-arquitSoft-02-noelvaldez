import { randomUUID } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { Client } from 'pg';
import { PostgresCargaDocentesExcel } from './postgres-carga-docentes-excel';

const url=process.env.USUARIOS_TEST_DATABASE_URL;
const permitida=(()=>{try{return new URL(url??'').pathname.replace(/^\//,'')==='evalua_net_test';}catch{return false;}})();
const prueba=permitida?it:it.skip;
prueba('CA-U35 persiste vista previa, confirmación idempotente y outbox en esquema aislado',async()=>{
  const c=new Client({connectionString:url});const schema='carga_docentes_excel_'+randomUUID().replace(/-/g,'');await c.connect();
  try{await c.query(`CREATE SCHEMA ${schema}`);await c.query(`SET search_path TO ${schema}`);await c.query(`CREATE TABLE usuarios(id integer PRIMARY KEY);CREATE TABLE sedes(id integer PRIMARY KEY);INSERT INTO usuarios VALUES(8);INSERT INTO sedes VALUES(2);`);
    const ruta=[resolve(process.cwd(),'migraciones/042_cargas_masivas_docentes_excel.sql'),resolve(process.cwd(),'../migraciones/042_cargas_masivas_docentes_excel.sql')].find(existsSync);if(!ruta)throw new Error('No se encontró la migración 042.');await c.query(readFileSync(ruta,'utf8'));
    const pool={query:c.query.bind(c),connect:async()=>({query:c.query.bind(c),release:()=>undefined})};const repo=new PostgresCargaDocentesExcel(pool as never);const id=randomUUID();
    await repo.crear(id,'8','2',new Date(Date.now()+60000),[{numeroFila:2,nombre:'Docente Sintético',dni:'90000001',cursoPrincipalId:'algebra',cursoNombre:'Álgebra',tipoAsignacion:'TITULAR_TEORIA',sedeId:'2',sedeNombre:'Hana',categoriaPrevia:'NUEVO',estado:'PREPARADA'}]);
    expect(await repo.filas(id,1,10)).toMatchObject({total:1,datos:[{numeroFila:2,dni:'90000001'}]});
    expect((await repo.confirmar(id)).estado).toBe('PENDIENTE');expect((await repo.confirmar(id)).estado).toBe('PENDIENTE');
    expect(await repo.listarEnviosPendientes()).toEqual([id]);expect(await repo.resumen(id)).toMatchObject({resumen:{NUEVO:1}});
  }finally{await c.query(`DROP SCHEMA IF EXISTS ${schema} CASCADE`);await c.end();}
});
