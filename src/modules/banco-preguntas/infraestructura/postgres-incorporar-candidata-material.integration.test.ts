import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { Client, Pool } from 'pg';
import { PostgresIncorporarCandidataMaterialRepository } from './postgres-incorporar-candidata-material.repository';
import { PostgresMaterialExtraccionRepository } from './postgres-material-extraccion.repository';

const url=process.env.USUARIOS_TEST_DATABASE_URL;
const aislada=(()=>{try{const u=new URL(url??'');return decodeURIComponent(u.pathname.replace(/^\//,''))==='evalua_net_test'&&['localhost','127.0.0.1','::1'].includes(u.hostname);}catch{return false;}})();
const postgres= url&&aislada?it:it.skip;
const ciclo='11111111-1111-4111-8111-111111111111', plan='22222222-2222-4222-8222-222222222222', tema='33333333-3333-4333-8333-333333333333';
const planFuera='eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee', temaFuera='ffffffff-ffff-4fff-8fff-ffffffffffff';
const material='44444444-4444-4444-8444-444444444444', candidata='55555555-5555-4555-8555-555555555555';
const materialAjeno='66666666-6666-4666-8666-666666666666', candidataAjena='77777777-7777-4777-8777-777777777777';
const materialRetirado='88888888-8888-4888-8888-888888888888', candidataRetirada='99999999-9999-4999-8999-999999999999';
const candidataIncompleta='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', candidataAmbigua='bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const materialFueraPlan='cccccccc-cccc-4ccc-8ccc-cccccccccccc', candidataFueraPlan='dddddddd-dddd-4ddd-8ddd-dddddddddddd';

postgres('CA-BP23 aplica migración 052 y persiste promoción, procedencia, auditoría e idempotencia concurrente en PostgreSQL aislado',async()=>{
  jest.setTimeout(20_000);
  const admin=new Client({connectionString:url});const schema=`promocion_${randomUUID().replace(/-/g,'')}`;
  let pool:Pool|undefined;await admin.connect();
  try{
    await admin.query(`CREATE SCHEMA ${schema}`);await admin.query(`SET search_path TO ${schema}`);
    await admin.query(`CREATE TABLE sedes(id integer PRIMARY KEY,nombre text NOT NULL);
      CREATE TABLE usuarios(id integer PRIMARY KEY,nombre text NOT NULL);
      CREATE TABLE cursos_banco(id text PRIMARY KEY,nombre text NOT NULL);
      CREATE TABLE catalogo_oficial_cursos_banco(curso_id text PRIMARY KEY REFERENCES cursos_banco(id));
      CREATE TABLE ciclos_academicos(id uuid PRIMARY KEY);
      CREATE TABLE configuraciones_simulacro(id text PRIMARY KEY,sede_id integer NOT NULL REFERENCES sedes(id));
      CREATE TABLE examenes_rendicion(id text PRIMARY KEY,simulacro_id text NOT NULL);
      CREATE TABLE resultados_examen(examen_id text PRIMARY KEY,simulacro_id text NOT NULL);
      CREATE TABLE padrones_simulacro_rendicion(simulacro_id text PRIMARY KEY);
      CREATE TABLE preguntas_banco(id text PRIMARY KEY,curso_id text NOT NULL,contenido jsonb NOT NULL,habilitada boolean NOT NULL,sede_id integer NOT NULL,version_actual integer NOT NULL);
      CREATE TABLE versiones_pregunta_banco(pregunta_id text NOT NULL,numero_version integer NOT NULL,sede_id integer NOT NULL,
        contenido jsonb NOT NULL,estado text NOT NULL,validada_por text,validada_en timestamptz,autor_admin_id text,
        PRIMARY KEY(pregunta_id,numero_version));
      CREATE TABLE propuestas_banco(id text PRIMARY KEY,separata_id text,contenido jsonb);
      CREATE TABLE separatas(id text PRIMARY KEY,curso_id text NOT NULL);
      CREATE TABLE seleccion_preguntas_simulacro(simulacro_id text,pregunta_id text,numero_version integer,sede_id integer,
        curso_id text,orden integer,PRIMARY KEY(simulacro_id,pregunta_id));
      CREATE TABLE versiones_simulacro(id text PRIMARY KEY);
      INSERT INTO sedes VALUES(2,'Hana'),(3,'Urin'); INSERT INTO usuarios VALUES(10,'Administradora'),(11,'Docente');
      INSERT INTO cursos_banco VALUES('aritmetica','Aritmética');
      INSERT INTO catalogo_oficial_cursos_banco VALUES('aritmetica');
      INSERT INTO ciclos_academicos VALUES('${ciclo}');
      `);
    await admin.query(await readFile(path.resolve(process.cwd(),'migraciones/015_crear_temas_banco.sql'),'utf8'));
    // El tema del banco legado tiene ID propio aunque su nombre coincida con el
    // tema UUID de planificación, como ocurre con materiales semanales reales.
    await admin.query(`INSERT INTO temas_banco(id,curso_id,nombre,activo) VALUES('tema-conjuntos-catalogo','aritmetica','Conjuntos',true)`);
    await admin.query(await readFile(path.resolve(process.cwd(),'migraciones/040_planificacion_academica_semanal.sql'),'utf8'));
    await admin.query(await readFile(path.resolve(process.cwd(),'migraciones/041_planificacion_academica_comun.sql'),'utf8'));
    await admin.query(`INSERT INTO planificacion_semanal(id,ciclo_id,semana,actualizado_por) VALUES
        ('${plan}','${ciclo}',1,10),('${planFuera}','${ciclo}',2,10);
      INSERT INTO temas_planificados(id,planificacion_id,tema_logico_id,version,curso_id,nombre,vigente,modificado_por) VALUES
        ('${tema}','${plan}','aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',1,'aritmetica','Conjuntos',true,10),
        ('${temaFuera}','${planFuera}','bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',1,'aritmetica','Conjuntos',true,10);`);
    await admin.query(await readFile(path.resolve(process.cwd(),'migraciones/043_materiales_academicos_semanales.sql'),'utf8'));
    await admin.query(await readFile(path.resolve(process.cwd(),'migraciones/044_limpieza_recuperable_materiales.sql'),'utf8'));
    await admin.query(await readFile(path.resolve(process.cwd(),'migraciones/045_extraccion_materiales_academicos.sql'),'utf8'));
    await admin.query(await readFile(path.resolve(process.cwd(),'migraciones/046_version_procesamiento_extraccion.sql'),'utf8'));
    await admin.query(`INSERT INTO materiales_academicos_semanales
        (id,material_logico_id,version,docente_id,sede_id,tipo_asignacion,curso_id,ciclo_id,semana,tema_id,nombre_archivo,mime,
         archivo_ruta,sha256,bytes,estado,tardio,estado_extraccion) VALUES
        ('${material}','10101010-1010-4010-8010-101010101010',1,11,2,'TITULAR_TEORIA','aritmetica','${ciclo}',1,'${tema}','Material sintético','application/pdf','/material.pdf',repeat('a',64),100,'PUBLICADO',false,'CON_OBSERVACIONES'),
        ('${materialAjeno}','20202020-2020-4020-8020-202020202020',1,11,3,'TITULAR_TEORIA','aritmetica','${ciclo}',1,'${tema}','Material ajeno','application/pdf','/ajeno.pdf',repeat('b',64),100,'PUBLICADO',false,'PROCESADO'),
        ('${materialRetirado}','30303030-3030-4030-8030-303030303030',1,11,2,'TITULAR_TEORIA','aritmetica','${ciclo}',1,'${tema}','Material retirado','application/pdf','/retirado.pdf',repeat('c',64),100,'RETIRADO',false,'PROCESADO'),
        ('${materialFueraPlan}','40404040-4040-4040-8040-404040404040',1,11,2,'TITULAR_TEORIA','aritmetica','${ciclo}',1,'${temaFuera}','Fuera de plan','application/pdf','/fuera.pdf',repeat('d',64),100,'PUBLICADO',false,'PROCESADO');`);
    await admin.query(await readFile(path.resolve(process.cwd(),'migraciones/049_revision_seleccion_por_retiro_fuente.sql'),'utf8'));
    await admin.query(`INSERT INTO candidatas_extraccion_materiales(id,material_id,numero,pagina,estado,contenido) VALUES
        ('${candidata}','${material}',1,2,'SIN_CLAVE',
          '{"enunciado":"Pregunta sintética semanal","alternativas":{"A":"a","B":"b","C":"c","D":"d","E":"e"},"visuales":{"enunciado":[{"tipo":"formula","texto":"x^2+1"}]}}'),
        ('${candidataAjena}','${materialAjeno}',2,3,'COMPLETA',
          '{"enunciado":"Pregunta de otra sede","alternativas":{"A":"a","B":"b","C":"c","D":"d","E":"e"}}'),
        ('${candidataRetirada}','${materialRetirado}',3,4,'COMPLETA',
          '{"enunciado":"Pregunta de fuente retirada","alternativas":{"A":"a","B":"b","C":"c","D":"d","E":"e"}}'),
        ('${candidataIncompleta}','${material}',4,5,'INCOMPLETA',
          '{"enunciado":"Pregunta incompleta","alternativas":{"A":"a","B":"b"}}'),
        ('${candidataAmbigua}','${material}',5,6,'AMBIGUA',
          '{"enunciado":"Pregunta ambigua","alternativas":{"A":"a","B":"b","C":"c","D":"d","E":"e"}}'),
        ('${candidataFueraPlan}','${materialFueraPlan}',6,7,'COMPLETA',
          '{"enunciado":"Pregunta de tema fuera del plan","alternativas":{"A":"a","B":"b","C":"c","D":"d","E":"e"}}');`);
    await admin.query(await readFile(path.resolve(process.cwd(),'migraciones/052_incorporacion_candidatas_materiales.sql'),'utf8'));
    await admin.query(await readFile(path.resolve(process.cwd(),'migraciones/056_temas_planificados_en_preguntas.sql'),'utf8'));
    await admin.query(`CREATE TABLE preguntas_actualidad_banco(id text PRIMARY KEY,sede_id integer NOT NULL,estado text NOT NULL,publicada_en timestamptz);
      CREATE TABLE seleccion_preguntas_actualidad_simulacro(simulacro_id text NOT NULL,sede_id integer NOT NULL,pregunta_id text NOT NULL,orden integer NOT NULL);`);
    await admin.query(await readFile(path.resolve(process.cwd(),'migraciones/057_identificacion_transferencias_demostracion.sql'),'utf8'));
    await admin.query(await readFile(path.resolve(process.cwd(),'migraciones/058_aislamiento_contenido_demostracion.sql'),'utf8'));
    pool=new Pool({connectionString:url,options:`-c search_path=${schema}`,max:4});
    const repo=new PostgresIncorporarCandidataMaterialRepository(pool);
    const extraccion=new PostgresMaterialExtraccionRepository(pool);
    const detalleInicial=await extraccion.detalle(material,{rol:'sede',sedeId:'2'});
    expect(detalleInicial?.candidatas.find(c=>c.id===candidata)?.incorporada).toBe(false);
    expect(await extraccion.detalle(material,{rol:'sede',sedeId:'3'})).toBeNull();
    const entrada=(candidate:string,source:string,seat:string,key:'A'|'B'|'C'|'D'|'E',question:string)=>({
      candidataId:candidate,materialId:source,sedeId:seat,administradorId:'10',claveConfirmada:key,preguntaId:question,
    });
    const [primera,repetida]=await Promise.all([
      repo.incorporar(entrada(candidata,material,'2','B','pregunta-promovida-1')),
      repo.incorporar(entrada(candidata,material,'2','B','pregunta-promovida-2')),
    ]);
    expect(primera.preguntaId).toBe(repetida.preguntaId);
    expect([primera.duplicada,repetida.duplicada].sort()).toEqual([false,true]);
    const detallePromovido=await extraccion.detalle(material,{rol:'sede',sedeId:'2'});
    expect(detallePromovido?.candidatas.find(c=>c.id===candidata)).toMatchObject({incorporada:true,materialId:material});
    expect(await extraccion.detalle(material,{rol:'sede',sedeId:'3'})).toBeNull();
    expect(primera.contenido).toMatchObject({correcta:'B',temaId:tema,visuales:{enunciado:[{tipo:'formula',texto:'x^2+1'}]}});
    await expect(repo.incorporar(entrada(candidata,material,'2','C','pregunta-tercera'))).rejects.toMatchObject({tipo:'conflicto'});
    await expect(repo.incorporar(entrada(candidataAjena,materialAjeno,'2','A','pregunta-ajena'))).rejects.toMatchObject({tipo:'no-encontrado'});
    await expect(repo.incorporar(entrada(candidataRetirada,materialRetirado,'2','A','pregunta-retirada'))).rejects.toMatchObject({tipo:'no-encontrado'});
    await expect(repo.incorporar(entrada(candidataIncompleta,material,'2','A','pregunta-incompleta'))).rejects.toMatchObject({tipo:'conflicto'});
    await expect(repo.incorporar(entrada(candidataAmbigua,material,'2','A','pregunta-ambigua'))).rejects.toMatchObject({tipo:'conflicto'});
    await expect(repo.incorporar(entrada(candidataFueraPlan,materialFueraPlan,'2','A','pregunta-fuera-plan'))).rejects.toMatchObject({tipo:'no-encontrado'});
    const counts=await pool.query(`SELECT (SELECT count(*)::int FROM preguntas_banco) AS preguntas,
      (SELECT count(*)::int FROM versiones_pregunta_banco WHERE estado='VALIDADA') AS versiones,
      (SELECT count(*)::int FROM fuentes_versiones_pregunta_material) AS fuentes,
      (SELECT count(*)::int FROM incorporaciones_candidatas_materiales) AS auditorias`);
    expect(counts.rows[0]).toEqual({preguntas:1,versiones:1,fuentes:1,auditorias:1});
    const auditoria=await pool.query(`SELECT candidata_id AS "candidataId",material_id::text AS "materialId",pregunta_id AS "preguntaId",
      sede_id AS "sedeId",ciclo_id::text AS "cicloId",semana,curso_id AS "cursoId",tema_id::text AS "temaId",pagina,
      clave_confirmada AS "claveConfirmada",promovida_por AS "promovidaPor" FROM incorporaciones_candidatas_materiales`);
    expect(auditoria.rows).toEqual([{candidataId:candidata,materialId:material,preguntaId:primera.preguntaId,sedeId:2,cicloId:ciclo,
      semana:1,cursoId:'aritmetica',temaId:tema,pagina:2,claveConfirmada:'B',promovidaPor:10}]);
    const selector=await pool.query(`SELECT p.id FROM preguntas_banco p
      JOIN versiones_pregunta_banco v ON v.pregunta_id=p.id AND v.numero_version=p.version_actual
      JOIN temas_planificados t ON t.id::text=v.contenido->>'temaId' AND t.curso_id=p.curso_id AND t.vigente
      JOIN planificacion_semanal pl ON pl.id=t.planificacion_id AND pl.ciclo_id=$1::uuid AND pl.semana=1
      WHERE p.sede_id=2 AND p.curso_id='aritmetica' AND p.habilitada AND v.estado='VALIDADA'`,[ciclo]);
    expect(selector.rows).toEqual([{id:primera.preguntaId}]);
    expect((await pool.query(`SELECT id FROM temas_banco WHERE curso_id='aritmetica'`)).rows)
      .toEqual([{id:'tema-conjuntos-catalogo'}]);
    await expect(pool.query(`INSERT INTO preguntas_banco(id,curso_id,contenido,habilitada,sede_id,version_actual)
      VALUES('tema-invalido','aritmetica',$1::jsonb,true,2,1)`,[JSON.stringify({temaId:'tema-sin-vigencia'})]))
      .rejects.toMatchObject({constraint:'tema_banco_disponible'});
    await expect(pool.query(`UPDATE incorporaciones_candidatas_materiales SET clave_confirmada='A' WHERE candidata_id=$1`,[candidata]))
      .rejects.toThrow(/inmutable/);
  }finally{
    await pool?.end();await admin.query(`DROP SCHEMA IF EXISTS ${schema} CASCADE`);await admin.end();
  }
});
