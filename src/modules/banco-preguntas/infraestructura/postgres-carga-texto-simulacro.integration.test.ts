import { randomUUID } from 'node:crypto';
import { Client, Pool } from 'pg';
import { DISTRIBUCION_SIMULACRO_INTEGRAL } from '../dominio/distribucion-simulacro-integral';
import type { PreguntaTextoSimulacro } from '../aplicacion/carga-texto-simulacro.port';
import { PostgresCargaTextoSimulacroRepository } from './postgres-carga-texto-simulacro.repository';

const url=process.env.USUARIOS_TEST_DATABASE_URL;
const aislada=(()=>{try{const u=new URL(url??'');return decodeURIComponent(u.pathname.replace(/^\//,''))==='evalua_net_test'&&['localhost','127.0.0.1','::1'].includes(u.hostname);}catch{return false;}})();
const postgres=url&&aislada?it:it.skip;
function lote():PreguntaTextoSimulacro[]{
  const keys=['A','B','C','D','E'] as const;
  return Array.from({length:100},(_,i)=>{
    const c=DISTRIBUCION_SIMULACRO_INTEGRAL.find(x=>i+1>=x.desde&&i+1<=x.hasta)!;
    const correcta=keys[i%5];
    return {orden:i+1,categoriaId:c.codigo,revisionExplicita:true,
      contenido:{enunciado:`Pregunta de práctica ${i+1}`,alternativas:{A:`A-${i}`,B:`B-${i}`,C:`C-${i}`,D:`D-${i}`,E:`E-${i}`},correcta},
      ...(c.codigo==='actualidad'?{actualidad:{fuenteUrl:'https://example.org/fuente',publicadaEn:new Date('2026-01-01T00:00:00Z'),sustento:'Referencia sintética aislada.'}}:{})};
  });
}

postgres('CA-carga-texto usa únicamente esquema temporal en evalua_net_test, RF50, duración, reintento idéntico y conflicto',async()=>{
  jest.setTimeout(20_000);
  const admin=new Client({connectionString:url});const schema=`carga_texto_${randomUUID().replace(/-/g,'')}`;
  let pool:Pool|undefined;await admin.connect();let serial=0;
  try{
    await admin.query(`CREATE SCHEMA ${schema}`);
    await admin.query(`SET search_path TO ${schema}`);
    await admin.query(`CREATE TABLE configuraciones_simulacro(id text PRIMARY KEY,nombre text NOT NULL,sede_id integer NOT NULL,duracion_minutos integer NOT NULL,preguntas jsonb NOT NULL,eliminado_en timestamptz);
      CREATE TABLE versiones_simulacro(id text PRIMARY KEY);
      CREATE TABLE examenes_rendicion(id text PRIMARY KEY,simulacro_id text NOT NULL);
      CREATE TABLE cantidades_curso_simulacro(simulacro_id text NOT NULL,curso_id text NOT NULL,cantidad integer NOT NULL,PRIMARY KEY(simulacro_id,curso_id));
      CREATE TABLE preguntas_banco(id text PRIMARY KEY,curso_id text NOT NULL,contenido jsonb NOT NULL,habilitada boolean NOT NULL,sede_id integer NOT NULL,version_actual integer NOT NULL);
      CREATE TABLE versiones_pregunta_banco(pregunta_id text NOT NULL,numero_version integer NOT NULL,sede_id integer NOT NULL,contenido jsonb NOT NULL,estado text NOT NULL,autor_admin_id text,validada_por text,validada_en timestamptz,PRIMARY KEY(pregunta_id,numero_version));
      CREATE TABLE seleccion_preguntas_simulacro(simulacro_id text NOT NULL,sede_id integer NOT NULL,curso_id text NOT NULL,pregunta_id text NOT NULL,numero_version integer NOT NULL,orden integer NOT NULL,PRIMARY KEY(simulacro_id,pregunta_id),UNIQUE(simulacro_id,curso_id,orden));
      CREATE TABLE preguntas_actualidad_banco(id text PRIMARY KEY,sede_id integer NOT NULL,contenido jsonb NOT NULL,fuente_url text NOT NULL,publicada_en timestamptz NOT NULL,consultada_en timestamptz NOT NULL,sustento text NOT NULL,estado text NOT NULL,autor_admin_id text,validada_por text,validada_en timestamptz);
      CREATE TABLE seleccion_preguntas_actualidad_simulacro(simulacro_id text NOT NULL,sede_id integer NOT NULL,pregunta_id text NOT NULL,orden integer NOT NULL,PRIMARY KEY(simulacro_id,pregunta_id),UNIQUE(simulacro_id,orden));
      INSERT INTO configuraciones_simulacro VALUES('unsch','Simulacro Integral UNSCH 2027-I',3,60,'[]',NULL);
      INSERT INTO cantidades_curso_simulacro(simulacro_id,curso_id,cantidad) VALUES ${DISTRIBUCION_SIMULACRO_INTEGRAL.filter(c=>c.codigo!=='actualidad').map(c=>`('unsch','${c.codigo}',${c.cantidad})`).join(',')};`);
    pool=new Pool({connectionString:url,options:`-c search_path=${schema}`,max:4});
    const repo=new PostgresCargaTextoSimulacroRepository(pool,()=>`pregunta-${++serial}`);
    const entrada={simulacroId:'unsch',sedeId:'3',actorId:'12',preguntas:lote()};
    const primero=await repo.cargar(entrada);
    expect(primero).toMatchObject({total:100,duracionMinutos:1440,duplicada:false});
    expect(primero.preguntaIds).toHaveLength(100);
    const counts=await pool.query(`SELECT (SELECT count(*)::int FROM seleccion_preguntas_simulacro) academicas,
      (SELECT count(*)::int FROM seleccion_preguntas_actualidad_simulacro) actualidad,
      (SELECT count(*)::int FROM versiones_pregunta_banco WHERE estado='VALIDADA') versiones,
      (SELECT duracion_minutos FROM configuraciones_simulacro WHERE id='unsch') duracion`);
    expect(counts.rows[0]).toEqual({academicas:95,actualidad:5,versiones:95,duracion:1440});
    const repetida=await repo.cargar(entrada);
    expect(repetida).toMatchObject({total:100,duracionMinutos:1440,preguntaIds:primero.preguntaIds,duplicada:true});
    const alterado=lote();alterado[0].contenido.enunciado='Contenido distinto';
    await expect(repo.cargar({...entrada,preguntas:alterado})).rejects.toMatchObject({tipo:'conflicto'});
    expect(Number((await pool.query('SELECT count(*)::int n FROM preguntas_banco')).rows[0].n)).toBe(95);
  }finally{
    await pool?.end();await admin.query(`DROP SCHEMA IF EXISTS ${schema} CASCADE`);await admin.end();
  }
});
