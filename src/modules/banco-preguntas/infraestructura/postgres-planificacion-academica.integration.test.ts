import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { Client, type Pool } from 'pg';
import { PostgresPlanificacionAcademica } from './postgres-planificacion-academica';

const url=process.env.USUARIOS_TEST_DATABASE_URL;
const segura=(()=>{try{const u=new URL(url??'');return u.pathname.replace(/^\//,'')==='evalua_net_test'&&['localhost','127.0.0.1','::1'].includes(u.hostname);}catch{return false;}})();
const habilitada=url&&segura?it:it.skip;
const ciclo='11111111-1111-4111-8111-111111111111';
const p3='30000000-0000-4000-8000-000000000003',p4='40000000-0000-4000-8000-000000000004';

async function esquema(db:Client,nombre:string){
  await db.query(`CREATE SCHEMA "${nombre}"`);await db.query(`SET search_path TO "${nombre}"`);
  await db.query(`CREATE TABLE sedes(id integer PRIMARY KEY,nombre text); CREATE TABLE usuarios(id integer PRIMARY KEY,nombre text);
    CREATE TABLE ciclos_academicos(id uuid PRIMARY KEY,nombre text,inicia_el date,termina_el date,cerrado_en timestamptz);
    CREATE TABLE cursos_banco(id text PRIMARY KEY,nombre text);
    CREATE TABLE catalogo_oficial_cursos_banco(curso_id text PRIMARY KEY REFERENCES cursos_banco(id),nombre text,orden smallint);
    CREATE TABLE configuraciones_simulacro(id text PRIMARY KEY,sede_id integer,inicio_programado timestamptz);
    INSERT INTO sedes VALUES(3,'Hana sintética'),(4,'Urin sintética'); INSERT INTO usuarios VALUES(10,'Admin sintético');
    INSERT INTO ciclos_academicos VALUES('${ciclo}','Ciclo sintético','2026-12-07','2026-12-26',NULL);
    INSERT INTO cursos_banco VALUES('algebra','Álgebra'); INSERT INTO catalogo_oficial_cursos_banco VALUES('algebra','Álgebra',1);`);
  await db.query(await readFile(path.resolve(process.cwd(),'migraciones/040_planificacion_academica_semanal.sql'),'utf8'));
}

habilitada('CA-BP15 integra la planificación común, preserva historial y separa límites por sede en PostgreSQL aislado',async()=>{
  const db=new Client({connectionString:url});const schema='plan_comun_'+randomUUID().replace(/-/g,'');const schemaConflicto='plan_conflicto_'+randomUUID().replace(/-/g,'');
  const migracion=await readFile(path.resolve(process.cwd(),'migraciones/041_planificacion_academica_comun.sql'),'utf8');await db.connect();
  try{
    await esquema(db,schema);
    await db.query(`INSERT INTO planificacion_semanal(id,sede_id,ciclo_id,semana,fecha_limite,actualizado_por) VALUES
      ('${p3}',3,'${ciclo}',1,'2026-12-11 20:00+00',10),('${p4}',4,'${ciclo}',1,'2026-12-10 20:00+00',10);
      INSERT INTO temas_planificados(id,planificacion_id,tema_logico_id,version,curso_id,nombre,vigente,modificado_por) VALUES
      ('30000000-0000-4000-8000-000000000013','${p3}','30000000-0000-4000-8000-000000000023',1,'algebra','Funciones base',false,10),
      ('30000000-0000-4000-8000-000000000014','${p3}','30000000-0000-4000-8000-000000000023',2,'algebra','Funciones',true,10),
      ('40000000-0000-4000-8000-000000000015','${p4}','40000000-0000-4000-8000-000000000025',1,'algebra','Funciones',true,10);`);
    await db.query('BEGIN');await db.query(migracion);await db.query('COMMIT');
    await expect(db.query('SELECT count(*)::int total FROM planificacion_sede_origen_legacy')).resolves.toMatchObject({rows:[{total:2}]});
    await expect(db.query('SELECT count(*)::int total FROM tema_planificado_sede_origen_legacy')).resolves.toMatchObject({rows:[{total:3}]});
    await expect(db.query('SELECT sede_id,fecha_limite FROM limites_entrega_planificacion_sede ORDER BY sede_id')).resolves.toMatchObject({rows:[
      {sede_id:3,fecha_limite:expect.any(Date)},{sede_id:4,fecha_limite:expect.any(Date)},
    ]});
    await expect(db.query('SELECT count(*)::int total FROM planificacion_semanal')).resolves.toMatchObject({rows:[{total:1}]});
    await expect(db.query('SELECT count(*)::int total FROM temas_planificados')).resolves.toMatchObject({rows:[{total:3}]});
    await expect(db.query('SELECT count(*)::int total FROM temas_planificados WHERE vigente')).resolves.toMatchObject({rows:[{total:2}]});

    const pool={query:db.query.bind(db),connect:async()=>({query:db.query.bind(db),release:()=>undefined})} as unknown as Pool;
    const repo=new PostgresPlanificacionAcademica(pool,randomUUID);
    const base=await repo.listar(ciclo,'3',1,'algebra') as {tema:string;sedeId:string;fechaLimite:Date}[];
    expect(base.filter(x=>x.tema==='Funciones')).toHaveLength(1);
    expect((await repo.listar(ciclo,'3',1,'algebra')).length).toBe((await repo.listar(ciclo,'4',1,'algebra')).length);
    const hana=await repo.listar(ciclo,'3',1,'algebra') as {fechaLimite:Date}[];const urin=await repo.listar(ciclo,'4',1,'algebra') as {fechaLimite:Date}[];
    expect(hana[0].fechaLimite).not.toEqual(urin[0].fechaLimite);
    const tema=await repo.crearTema('10',ciclo,1,'algebra','Polinomios','2026-12-07','2026-12-12');
    await repo.editarTema('10',tema.id,'Polinomios y factorización');
    const historial=await repo.historialTema(tema.id) as {version:number;responsable:string}[];
    expect(historial).toHaveLength(2);expect(historial.every(h=>h.responsable==='Admin sintético')).toBe(true);
    await expect(repo.crearTema('10',ciclo,1,'algebra','Polinomios y factorización','2026-12-07','2026-12-12')).rejects.toThrow('ya existe');
    const before=await repo.listar(ciclo,'3',1,'algebra') as {tema:string;actualizadoEn:Date}[];
    await repo.guardarLimite('10','3',ciclo,1,new Date('2026-12-11T22:00:00Z'),'2026-12-07','2026-12-12');
    const after=await repo.listar(ciclo,'3',1,'algebra') as {tema:string;actualizadoEn:Date}[];
    expect(after.map(x=>[x.tema,x.actualizadoEn])).toEqual(before.map(x=>[x.tema,x.actualizadoEn]));

    await esquema(db,schemaConflicto);
    await db.query(`INSERT INTO planificacion_semanal(id,sede_id,ciclo_id,semana,actualizado_por) VALUES
      ('${p3}',3,'${ciclo}',1,10),('${p4}',4,'${ciclo}',1,10);
      INSERT INTO temas_planificados(id,planificacion_id,tema_logico_id,version,curso_id,nombre,modificado_por) VALUES
      ('30000000-0000-4000-8000-000000000013','${p3}','30000000-0000-4000-8000-000000000023',1,'algebra','Funciones',10),
      ('40000000-0000-4000-8000-000000000015','${p4}','40000000-0000-4000-8000-000000000025',1,'algebra','Ecuaciones',10);`);
    await db.query('BEGIN');await expect(db.query(migracion)).rejects.toThrow('conflicto de temarios existentes');await db.query('ROLLBACK');
    await expect(db.query('SELECT count(*)::int total FROM planificacion_semanal')).resolves.toMatchObject({rows:[{total:2}]});
    await expect(db.query("SELECT column_name FROM information_schema.columns WHERE table_schema=current_schema() AND table_name='planificacion_semanal' AND column_name='sede_id'")).resolves.toMatchObject({rows:[{column_name:'sede_id'}]});
  }finally{await db.query(`DROP SCHEMA IF EXISTS "${schemaConflicto}" CASCADE`);await db.query(`DROP SCHEMA IF EXISTS "${schema}" CASCADE`);await db.end();}
});
