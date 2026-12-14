import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { Client, type Pool } from 'pg';
import { PostgresEntregaAdministrativaPdfRepository } from './postgres-entrega-administrativa-pdf.repository';
import { PostgresImportacionExamenRepository } from './postgres-importacion-examen.repository';

const url=process.env.USUARIOS_TEST_DATABASE_URL;
const aislada=(()=>{try{const u=new URL(url??'');return u.pathname.slice(1)==='evalua_net_test'&&['localhost','127.0.0.1','::1'].includes(u.hostname)}catch{return false}})();
const prueba= url&&aislada?it:it.skip;

prueba('CA-BP28 reprocesa extracción no revisada, preserva historial/PDF/SHA y completa trazabilidad en PostgreSQL aislado',async()=>{
  const db=new Client({connectionString:url});const schema=`repro_examen_${randomUUID().replace(/-/g,'')}`;
  await db.connect();
  try{
    await db.query(`CREATE SCHEMA ${schema}`);await db.query(`SET search_path TO ${schema}`);
    await db.query(`CREATE TABLE usuarios(id integer PRIMARY KEY);
      CREATE TABLE importaciones_examen_integral_pdf(
        id uuid PRIMARY KEY,entrega_id uuid NOT NULL UNIQUE,simulacro_id text NOT NULL,sede_id integer NOT NULL,
        administrador_id integer NOT NULL,sha256 char(64) NOT NULL,version_extractor text NOT NULL,
        estado text NOT NULL);
      CREATE TABLE entregas_administrativas_pdf(
        id uuid PRIMARY KEY,sede_id integer NOT NULL,simulacro_id text NOT NULL,administrador_id integer NOT NULL,
        archivo varchar(512) NOT NULL,sha256 char(64) NOT NULL,clave_idempotencia varchar(100) NOT NULL,
        estado varchar(24) NOT NULL,motivo_error text,actualizada_en timestamptz NOT NULL DEFAULT now());
      CREATE TABLE propuestas_entregas_administrativas_pdf(
        id text PRIMARY KEY,entrega_id uuid NOT NULL,numero integer NOT NULL,pagina_inicio integer,curso_id text,
        contenido jsonb NOT NULL,estado text NOT NULL,clave_detectada char(1),clave_confirmacion_borrador char(1),
        revision_explicita_por integer,revision_explicita_en timestamptz,creada_en timestamptz DEFAULT now());
      CREATE TABLE preguntas_importadas_examen_integral(importacion_id uuid);
      CREATE TABLE envios_entregas_administrativas_pdf(entrega_id uuid PRIMARY KEY,publicado boolean NOT NULL,intentos integer NOT NULL DEFAULT 0,actualizado_en timestamptz NOT NULL DEFAULT now());
      INSERT INTO usuarios VALUES(11);
      INSERT INTO entregas_administrativas_pdf(id,sede_id,simulacro_id,administrador_id,archivo,sha256,clave_idempotencia,estado)
        VALUES('12345678-1234-1234-1234-123456789012',3,'sim-real',11,'entregas-administrativas/3/doc.pdf','${'a'.repeat(64)}','repro-064-01','PENDIENTE_REVISION');
      INSERT INTO importaciones_examen_integral_pdf(id,entrega_id,simulacro_id,sede_id,administrador_id,sha256,version_extractor,estado)
        VALUES('22345678-1234-1234-1234-123456789012','12345678-1234-1234-1234-123456789012','sim-real',3,11,'${'a'.repeat(64)}','pdf-spatial-2','PENDIENTE_REVISION');
      INSERT INTO propuestas_entregas_administrativas_pdf(id,entrega_id,numero,pagina_inicio,contenido,estado,clave_detectada)
        VALUES('vieja-1','12345678-1234-1234-1234-123456789012',1,1,'{"enunciado":"propuesta anterior"}','PENDIENTE_VALIDACION','C');
      INSERT INTO envios_entregas_administrativas_pdf(entrega_id,publicado,intentos)
        VALUES('12345678-1234-1234-1234-123456789012',true,2);`);
    await db.query(await readFile(path.resolve(process.cwd(),'migraciones','064_historial_reprocesamiento_examen_pdf.sql'),'utf8'));
    const pool={query:db.query.bind(db),connect:async()=>({query:db.query.bind(db),release:()=>undefined})} as unknown as Pool;
    const imports=new PostgresImportacionExamenRepository(pool,randomUUID);
    await expect(imports.reprocesar({importacionId:'22345678-1234-1234-1234-123456789012',sedeId:'2',actorId:'11',versionExtractor:'pdf-spatial-3'}))
      .rejects.toMatchObject({tipo:'no-encontrado'});
    await expect(imports.reprocesar({importacionId:'22345678-1234-1234-1234-123456789012',sedeId:'3',actorId:'11',versionExtractor:'pdf-spatial-3'}))
      .resolves.toEqual({generacion:2,estado:'RECIBIDA'});
    const pendientes=await db.query(`SELECT i.estado AS estado_importacion,i.version_extractor,d.estado AS estado_entrega,d.archivo,d.sha256,
      (SELECT count(*) FROM propuestas_entregas_administrativas_pdf p WHERE p.entrega_id=d.id)::int AS propuestas,
      (SELECT jsonb_array_length(h.propuestas_previas) FROM historial_reprocesamientos_importacion_examen h WHERE h.importacion_id=i.id AND h.generacion=2) AS respaldo,
      h.estado AS reproceso,out.publicado,out.intentos
      FROM importaciones_examen_integral_pdf i JOIN entregas_administrativas_pdf d ON d.id=i.entrega_id
      JOIN historial_reprocesamientos_importacion_examen h ON h.importacion_id=i.id AND h.generacion=2
      JOIN envios_entregas_administrativas_pdf out ON out.entrega_id=d.id`);
    expect(pendientes.rows[0]).toMatchObject({estado_importacion:'RECIBIDA',version_extractor:'pdf-spatial-3',estado_entrega:'RECIBIDA',
      archivo:'entregas-administrativas/3/doc.pdf',sha256:'a'.repeat(64),propuestas:0,respaldo:1,reproceso:'EN_COLA',publicado:false,intentos:2});
    const entregas=new PostgresEntregaAdministrativaPdfRepository(pool);
    await expect(entregas.iniciarProceso('12345678-1234-1234-1234-123456789012')).resolves.toMatchObject({sha256:'a'.repeat(64)});
    await entregas.guardarPropuestasExtraccion('12345678-1234-1234-1234-123456789012',[{
      id:'nueva-1',numero:1,numeroDocumento:1,claveDetectada:'B',paginaInicio:2,contenido:{enunciado:'propuesta nueva',alternativas:{A:'1'},correcta:null}}]);
    const final=await db.query(`SELECT h.estado,h.cantidad_propuestas_nuevas,i.procesado_exitosamente_en,i.version_extractor,
      p.clave_detectada,p.contenido->>'numeroDocumento' AS numero_documento,p.contenido->>'correcta' AS clave_confirmada
      FROM historial_reprocesamientos_importacion_examen h JOIN importaciones_examen_integral_pdf i ON i.id=h.importacion_id
      JOIN propuestas_entregas_administrativas_pdf p ON p.entrega_id=i.entrega_id WHERE h.generacion=2`);
    expect(final.rows[0]).toMatchObject({estado:'COMPLETADA',cantidad_propuestas_nuevas:1,version_extractor:'pdf-spatial-3',
      clave_detectada:'B',numero_documento:'1',clave_confirmada:null});
    expect(final.rows[0].procesado_exitosamente_en).toBeTruthy();
  }finally{await db.query(`DROP SCHEMA IF EXISTS ${schema} CASCADE`);await db.end();}
});
