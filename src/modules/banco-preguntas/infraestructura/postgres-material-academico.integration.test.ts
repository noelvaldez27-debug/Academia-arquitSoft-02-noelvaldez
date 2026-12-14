import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { Client, Pool } from 'pg';
import { PostgresMaterialAcademicoRepository } from './postgres-material-academico.repository';
import { PostgresMaterialExtraccionRepository } from './postgres-material-extraccion.repository';

const url=process.env.USUARIOS_TEST_DATABASE_URL;
const segura=(()=>{try{const u=new URL(url??'');return u.pathname.replace(/^\//,'')==='evalua_net_test'&&['localhost','127.0.0.1','::1'].includes(u.hostname);}catch{return false;}})();
const habilitada=url&&segura?it:it.skip;
const ciclo='11111111-1111-4111-8111-111111111111',tema='22222222-2222-4222-8222-222222222222';

habilitada('CA-BP16/17/34c y RF58 valida versiones, leases, outbox, procedencia y referencias aplicando 043/044/045/046/049/052 en PostgreSQL aislado',async()=>{
  const db=new Client({connectionString:url});const schema=`materiales_${randomUUID().replace(/-/g,'')}`;
  const pool=new Pool({connectionString:url,options:`-c search_path=${schema}`,max:4});
  await db.connect();
  try{
    await db.query(`CREATE SCHEMA "${schema}"`);await db.query(`SET search_path TO "${schema}"`);
    await db.query(`CREATE TABLE sedes(id integer PRIMARY KEY,nombre text NOT NULL);
      CREATE TABLE usuarios(id integer PRIMARY KEY,nombre text NOT NULL);
      CREATE TABLE cursos_banco(id text PRIMARY KEY,nombre text NOT NULL);
      CREATE TABLE ciclos_academicos(id uuid PRIMARY KEY,nombre text NOT NULL,cerrado_en timestamptz);
      CREATE TABLE planificacion_semanal(id uuid PRIMARY KEY,ciclo_id uuid NOT NULL,semana smallint NOT NULL);
      CREATE TABLE temas_planificados(id uuid PRIMARY KEY,planificacion_id uuid NOT NULL,version smallint NOT NULL,curso_id text NOT NULL,nombre text NOT NULL,vigente boolean NOT NULL);
      INSERT INTO sedes VALUES(2,'Hana sintética'),(3,'Urin sintética');
      INSERT INTO usuarios VALUES(10,'Docente sintético'),(11,'Administradora sintética');
      INSERT INTO cursos_banco VALUES('algebra','Álgebra');
      INSERT INTO ciclos_academicos VALUES('${ciclo}','Ciclo sintético',NULL);
      INSERT INTO planificacion_semanal VALUES('33333333-3333-4333-8333-333333333333','${ciclo}',1);
      INSERT INTO temas_planificados VALUES('${tema}','33333333-3333-4333-8333-333333333333',1,'algebra','Funciones',true);`);
    const migration=await readFile(path.resolve(process.cwd(),'migraciones/043_materiales_academicos_semanales.sql'),'utf8');
    await db.query(migration);
    const migration044=await readFile(path.resolve(process.cwd(),'migraciones/044_limpieza_recuperable_materiales.sql'),'utf8');
    await db.query(migration044);
    const migration045=await readFile(path.resolve(process.cwd(),'migraciones/045_extraccion_materiales_academicos.sql'),'utf8');
    await db.query(migration045);
    const migration046=await readFile(path.resolve(process.cwd(),'migraciones/046_version_procesamiento_extraccion.sql'),'utf8');
    await db.query(migration046);
    // Base mínima de Banco necesaria para aplicar las migraciones reales de procedencia
    // (049) y promoción (052), de las que depende el indicador incorporada del detalle.
    await db.query(`CREATE TABLE preguntas_banco(id text PRIMARY KEY,curso_id text NOT NULL REFERENCES cursos_banco(id),
      contenido jsonb NOT NULL,habilitada boolean NOT NULL,sede_id integer NOT NULL,version_actual integer NOT NULL);
      CREATE TABLE versiones_pregunta_banco(pregunta_id text NOT NULL,numero_version integer NOT NULL,sede_id integer NOT NULL,
        contenido jsonb NOT NULL,estado text NOT NULL,validada_por text,validada_en timestamptz,
        PRIMARY KEY(pregunta_id,numero_version));
      CREATE TABLE versiones_simulacro(id text PRIMARY KEY);
      CREATE TABLE configuraciones_simulacro(id text PRIMARY KEY,sede_id integer NOT NULL REFERENCES sedes(id));
      CREATE TABLE examenes_rendicion(id text PRIMARY KEY,simulacro_id text NOT NULL);
      CREATE TABLE resultados_examen(examen_id text PRIMARY KEY,simulacro_id text NOT NULL);
      CREATE TABLE padrones_simulacro_rendicion(simulacro_id text PRIMARY KEY);
      CREATE TABLE seleccion_preguntas_simulacro(simulacro_id text NOT NULL,pregunta_id text NOT NULL,numero_version integer NOT NULL,
        sede_id integer NOT NULL,curso_id text NOT NULL,orden integer NOT NULL,
        PRIMARY KEY(simulacro_id,pregunta_id));`);
    await db.query(await readFile(path.resolve(process.cwd(),'migraciones/049_revision_seleccion_por_retiro_fuente.sql'),'utf8'));
    await db.query(await readFile(path.resolve(process.cwd(),'migraciones/052_incorporacion_candidatas_materiales.sql'),'utf8'));
    // La tabla de Actualidad ya existe antes de 058 en el esquema real; este test solo necesita
    // sus columnas usadas por los triggers de clasificación demo.
    await db.query(`CREATE TABLE preguntas_actualidad_banco(id text PRIMARY KEY,sede_id integer NOT NULL,estado text NOT NULL,publicada_en timestamptz);
      CREATE TABLE seleccion_preguntas_actualidad_simulacro(simulacro_id text NOT NULL,sede_id integer NOT NULL,pregunta_id text NOT NULL,orden integer NOT NULL);`);
    await db.query(await readFile(path.resolve(process.cwd(),'migraciones/057_identificacion_transferencias_demostracion.sql'),'utf8'));
    await db.query(await readFile(path.resolve(process.cwd(),'migraciones/058_aislamiento_contenido_demostracion.sql'),'utf8'));
    await pool.query('SELECT 1');
    const repo=new PostgresMaterialAcademicoRepository(pool,randomUUID);
    const archivo=(nombre:string,ruta:string,hash:string)=>({nombre,mime:'application/pdf',bytes:12,sha256:hash,ruta});
    const primera=await repo.crear('44444444-4444-4444-8444-444444444444','55555555-5555-4555-8555-555555555555',{
      actorId:'10',sedeId:'2',tipoAsignacion:'TITULAR_TEORIA',cursoId:'algebra',cicloId:ciclo,semana:1,temaId:tema,tardio:false,
      archivo:archivo('guia.pdf','materiales-academicos/2/primero','a'.repeat(64)),
    });
    expect(primera).toMatchObject({sedeId:'2',estado:'PUBLICADO',version:1});
    const extracciones=new PostgresMaterialExtraccionRepository(pool);
    expect((await db.query(`SELECT publicado FROM envios_extraccion_materiales WHERE material_id=$1::uuid`,[primera.id])).rows)
      .toEqual([{publicado:false}]);
    const enviada:Buffer[]=[];const canal={sendToQueue:(_cola:string,contenido:Buffer,_opciones:object,callback?:(error:Error|null)=>void)=>{enviada.push(contenido);callback?.(null);return true;}};
    await extracciones.publicarPendiente(canal);
    expect(enviada).toHaveLength(1);
    const [tomada,duplicada]=await Promise.all([extracciones.reclamar(primera.id),extracciones.reclamar(primera.id)]);
    expect(tomada).toMatchObject({id:primera.id,sedeId:'2',estado:'PUBLICADO',tokenExtraccion:expect.any(String)});
    expect(duplicada).toBeNull();
    await pool.query(`UPDATE materiales_academicos_semanales SET extraccion_bloqueada_hasta=now()-interval '1 second' WHERE id=$1::uuid`,[primera.id]);
    await extracciones.publicarPendiente(canal);
    expect(enviada).toHaveLength(2);
    const recuperada=await extracciones.reclamar(primera.id);
    expect(recuperada).toMatchObject({id:primera.id,estado:'PUBLICADO',tokenExtraccion:expect.any(String)});
    expect(recuperada!.tokenExtraccion).not.toBe(tomada!.tokenExtraccion);
    await extracciones.fallar(primera.id,tomada!.tokenExtraccion,'Error obsoleto sintético.');
    await extracciones.guardar(primera.id,tomada!.tokenExtraccion,[{id:'obsoleta',materialId:primera.id,numero:1,pagina:1,estado:'SIN_CLAVE',
      contenido:{enunciado:'Resultado viejo',alternativas:{},visuales:{}},claveDetectada:null,claveExplicita:false,observaciones:[]}],'CON_OBSERVACIONES','Resultado obsoleto.','pdf-spatial-2');
    expect((await pool.query(`SELECT estado_extraccion FROM materiales_academicos_semanales WHERE id=$1::uuid`,[primera.id])).rows[0].estado_extraccion).toBe('PROCESANDO');
    await extracciones.fallar(primera.id,recuperada!.tokenExtraccion,'Fallo sintético recuperable.');
    expect((await pool.query(`SELECT estado_extraccion,token_extraccion FROM materiales_academicos_semanales WHERE id=$1::uuid`,[primera.id])).rows[0])
      .toMatchObject({estado_extraccion:'ERROR',token_extraccion:null});
    expect(await extracciones.detalle(primera.id,{rol:'sede',sedeId:'3'})).toBeNull();
    expect(await extracciones.reintentar(primera.id,{rol:'sede',sedeId:'3'})).toBe(false);
    expect(await extracciones.reintentar(primera.id,{rol:'sede',sedeId:'2'})).toBe(true);
    await extracciones.publicarPendiente(canal);
    expect(JSON.parse(enviada.at(-1)!.toString())).toEqual({materialId:primera.id});
    const reintentada=await extracciones.reclamar(primera.id);expect(reintentada?.id).toBe(primera.id);
    const candidata={id:'candidata-sintetica',materialId:primera.id,numero:1,pagina:1,estado:'SIN_CLAVE' as const,
      contenido:{enunciado:'Pregunta sintética',alternativas:{A:'a',B:'b'},visuales:{}},claveDetectada:null,claveExplicita:false,observaciones:['Faltan alternativas.']};
    await extracciones.guardar(primera.id,reintentada!.tokenExtraccion,[candidata],'CON_OBSERVACIONES','Falta completar revisión sintética.','pdf-spatial-2');
    await extracciones.guardar(primera.id,tomada!.tokenExtraccion,[{...candidata,id:'obsoleta',contenido:{enunciado:'No sobrescribir',alternativas:{},visuales:{}}}],
      'CON_OBSERVACIONES','Resultado antiguo.','pdf-spatial-2');
    const detalle=await extracciones.detalle(primera.id,{rol:'general'});
    expect(detalle).toMatchObject({material:{estadoExtraccion:'CON_OBSERVACIONES',cantidadCandidatas:1,versionExtractor:'pdf-spatial-2'},candidatas:[{id:'candidata-sintetica',claveDetectada:null}]});
    expect(detalle?.material.procesadoExitosamenteEn).toBeTruthy();
    expect(detalle?.material).not.toHaveProperty('tokenExtraccion');
    const fechaPublicacion=(await pool.query(`SELECT creado_en FROM materiales_academicos_semanales WHERE id=$1::uuid`,[primera.id])).rows[0].creado_en;
    expect(await extracciones.reintentar(primera.id,{rol:'sede',sedeId:'2'})).toBe(true);
    expect(await extracciones.reintentar(primera.id,{rol:'sede',sedeId:'2'})).toBe(true);
    expect((await extracciones.detalle(primera.id,{rol:'general'}))?.candidatas).toHaveLength(1);
    expect((await pool.query(`SELECT count(*)::int AS total, bool_and(NOT publicado) AS pendiente FROM envios_extraccion_materiales WHERE material_id=$1::uuid`,[primera.id])).rows[0])
      .toEqual({total:1,pendiente:true});
    await extracciones.publicarPendiente(canal);
    const leaseReproceso=await extracciones.reclamar(primera.id);expect(leaseReproceso?.id).toBe(primera.id);
    expect(await extracciones.reintentar(primera.id,{rol:'general'})).toBe(false);
    const reprocesada={...candidata,id:'candidata-reprocesada',contenido:{...candidata.contenido,enunciado:'Pregunta sintética reprocesada'}};
    await extracciones.guardar(primera.id,leaseReproceso!.tokenExtraccion,[reprocesada],'CON_OBSERVACIONES','Revisar extracción reprocesada.','pdf-spatial-2');
    expect((await extracciones.detalle(primera.id,{rol:'general'}))?.candidatas).toMatchObject([{id:'candidata-reprocesada'}]);
    expect((await pool.query(`SELECT creado_en FROM materiales_academicos_semanales WHERE id=$1::uuid`,[primera.id])).rows[0].creado_en)
      .toEqual(fechaPublicacion);
    expect(await extracciones.reclamar(primera.id)).toBeNull();
    await db.query(`INSERT INTO referencias_archivos_materiales(material_id,tipo_referencia,referencia_id) VALUES($1::uuid,'SIMULACRO_HISTORICO','simulacro-sintetico')`,[primera.id]);
    const segunda=await repo.reemplazar('66666666-6666-4666-8666-666666666666',primera.id,{
      actorId:'10',sedeId:'2',tipoAsignacion:'TITULAR_TEORIA',cursoId:'algebra',cicloId:ciclo,semana:1,temaId:tema,tardio:false,
      archivo:archivo('guia-v2.pdf','materiales-academicos/2/segundo','b'.repeat(64)),
    });
    expect(segunda).toMatchObject({version:2,versionAnteriorId:primera.id,estado:'PUBLICADO'});
    expect(await extracciones.reclamar(primera.id)).toBeNull();
    expect((await db.query(`SELECT count(*)::int AS total FROM auditoria_materiales_academicos WHERE material_id=$1::uuid AND operacion='REEMPLAZADO'`,[primera.id])).rows[0].total).toBe(1);
    expect((await db.query(`SELECT count(*)::int AS total FROM auditoria_materiales_academicos WHERE material_id=$1::uuid AND operacion='PUBLICADO'`,[segunda.id])).rows[0].total).toBe(1);
    const reemplazoEncolado=await db.query(`SELECT archivo_ruta FROM limpieza_archivos_materiales_pendiente WHERE material_id=$1::uuid`,[primera.id]);
    expect(reemplazoEncolado.rows).toEqual([{archivo_ruta:'materiales-academicos/2/primero'}]);
    await expect(db.query(`INSERT INTO referencias_archivos_materiales(material_id,tipo_referencia,referencia_id) VALUES($1::uuid,'BORRADOR','tarde-sintetico')`,[primera.id])).rejects.toMatchObject({code:'23514'});
    const limpiezaReemplazo=await repo.reclamarLimpiezasPendientes(10);
    expect(limpiezaReemplazo).toHaveLength(1);
    expect(await repo.archivoCompartido(limpiezaReemplazo[0].archivoRuta,limpiezaReemplazo[0].materialId)).toBe(true);
    await repo.posponerLimpieza(limpiezaReemplazo[0].id);
    expect((await db.query(`SELECT archivo_liberado FROM materiales_academicos_semanales WHERE id=$1::uuid`,[primera.id])).rows[0].archivo_liberado).toBe(false);
    const historia=await repo.historial(primera.materialLogicoId);expect(historia).toHaveLength(2);
    const leaseOcultada=await extracciones.reclamar(segunda.id);expect(leaseOcultada?.id).toBe(segunda.id);
    await repo.cambiarEstado(segunda.id,'OCULTO','11');
    expect(await extracciones.reclamar(segunda.id)).toBeNull();
    await extracciones.guardar(segunda.id,leaseOcultada!.tokenExtraccion,[], 'PROCESADO',null,'pdf-spatial-2');
    expect((await extracciones.detalle(segunda.id,{rol:'general'}))?.material.estadoExtraccion).toBe('PENDIENTE');
    expect((await db.query(`SELECT count(*)::int AS total FROM limpieza_archivos_materiales_pendiente`)).rows[0].total).toBe(1);
    const fechaOriginal=(await repo.buscar(segunda.id))!.creadoEn;
    await repo.cambiarEstado(segunda.id,'PUBLICADO','11');
    await repo.cambiarEstado(segunda.id,'PUBLICADO','11');
    expect((await repo.buscar(segunda.id))!.creadoEn).toEqual(fechaOriginal);
    expect((await db.query(`SELECT count(*)::int AS total FROM auditoria_materiales_academicos WHERE material_id=$1::uuid AND operacion='PUBLICADO'`,[segunda.id])).rows[0].total).toBe(2);
    expect((await db.query(`SELECT count(*)::int AS total FROM auditoria_materiales_academicos WHERE material_id=$1::uuid AND operacion='OCULTO'`,[segunda.id])).rows[0].total).toBe(1);
    expect((await db.query(`SELECT count(*)::int AS total FROM auditoria_materiales_academicos WHERE material_id=$1::uuid AND operacion='REEMPLAZADO'`,[segunda.id])).rows[0].total).toBe(0);
    await repo.cambiarEstado(segunda.id,'RETIRADO','10');
    expect(await extracciones.reclamar(segunda.id)).toBeNull();
    const retiro=await repo.reclamarLimpiezasPendientes(10);
    const tareaRetiro=retiro.find(x=>x.materialId===segunda.id);
    expect(tareaRetiro).toBeDefined();
    expect(await repo.archivoCompartido(tareaRetiro!.archivoRuta,tareaRetiro!.materialId)).toBe(false);
    await repo.completarLimpieza(tareaRetiro!.id,tareaRetiro!.materialId,true);
    expect((await db.query(`SELECT archivo_liberado FROM materiales_academicos_semanales WHERE id=$1::uuid`,[segunda.id])).rows[0].archivo_liberado).toBe(true);
    expect(await repo.listar({actorId:'11',rol:'general',cicloId:ciclo,estado:'RETIRADO'})).toHaveLength(0);
    expect(await repo.existeDuplicado('10','2','a'.repeat(64))).toBe(false);
    const otra=await repo.crear('77777777-7777-4777-8777-777777777777','88888888-8888-4888-8888-888888888888',{
      actorId:'10',sedeId:'3',tipoAsignacion:'SEMINARIO_REFUERZO',cursoId:'algebra',cicloId:ciclo,semana:1,temaId:tema,tardio:false,
      archivo:archivo('guia.pdf','materiales-academicos/3/tercero','a'.repeat(64)),
    });
    expect(otra.sedeId).toBe('3');
    const cardinalidad=await db.query(`SELECT count(*)::int AS materiales,count(DISTINCT archivo_ruta)::int AS archivos FROM materiales_academicos_semanales`);
    expect(cardinalidad.rows[0]).toEqual({materiales:3,archivos:3});
    expect(await repo.existeDuplicado('10','3','a'.repeat(64))).toBe(true);
    expect(await repo.listar({actorId:'11',rol:'sede',sedeId:'2',cicloId:ciclo})).toHaveLength(0);
    expect(await repo.listar({actorId:'11',rol:'sede',sedeId:'3',cicloId:ciclo})).toHaveLength(1);
  }finally{await pool.end();await db.query(`DROP SCHEMA IF EXISTS "${schema}" CASCADE`);await db.end();}
});
