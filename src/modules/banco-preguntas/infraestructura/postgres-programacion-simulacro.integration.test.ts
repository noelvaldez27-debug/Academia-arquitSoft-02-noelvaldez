import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { Client } from 'pg';
import { DISTRIBUCION_SIMULACRO_INTEGRAL } from '../dominio/distribucion-simulacro-integral';
import { PostgresProgramacionSimulacro } from './postgres-programacion-simulacro';

const url = process.env.USUARIOS_TEST_DATABASE_URL;
const destino = (() => { try { const u=new URL(url??''); return decodeURIComponent(u.pathname.replace(/^\//,''))==='evalua_net_test' && ['localhost','127.0.0.1','::1','postgres','evalua-postgres-test'].includes(u.hostname); } catch { return false; } })();
const postgres = url && destino ? it : it.skip;

postgres('CA-BP20 solo programa un borrador integral completo, validado, ordenado y de su sede en PostgreSQL aislado', async () => {
  const cliente = new Client({ connectionString: url });
  const esquema = 'banco_programacion_' + randomUUID().replace(/-/g, '');
  await cliente.connect();
  try {
    await cliente.query('BEGIN');
    await cliente.query(`CREATE SCHEMA ${esquema}`);
    await cliente.query(`SET LOCAL search_path TO ${esquema}`);
    await cliente.query(`
      CREATE TABLE sedes (id integer PRIMARY KEY);
      CREATE TABLE configuraciones_simulacro (
        id text PRIMARY KEY,nombre text NOT NULL,duracion_minutos integer NOT NULL,preguntas jsonb NOT NULL,
        sede_id integer REFERENCES sedes(id),ciclo_id uuid,semana smallint
      );
      CREATE TABLE versiones_simulacro (id text PRIMARY KEY REFERENCES configuraciones_simulacro(id),nombre text NOT NULL,
        duracion_minutos integer NOT NULL,preguntas jsonb NOT NULL);
      INSERT INTO sedes VALUES (7),(8);
      CREATE TABLE ciclos_academicos(id uuid PRIMARY KEY);
      CREATE TABLE planificacion_semanal(id uuid PRIMARY KEY,ciclo_id uuid NOT NULL,semana smallint NOT NULL);
      CREATE TABLE temas_planificados(id uuid PRIMARY KEY,curso_id text NOT NULL,planificacion_id uuid NOT NULL,vigente boolean NOT NULL);
      CREATE TABLE cantidades_curso_simulacro(simulacro_id text NOT NULL,curso_id text NOT NULL,cantidad integer NOT NULL);
      CREATE TABLE seleccion_preguntas_simulacro(simulacro_id text NOT NULL,sede_id integer NOT NULL,curso_id text NOT NULL,
        pregunta_id text NOT NULL,numero_version integer NOT NULL,orden integer NOT NULL,requiere_revision_fuente boolean NOT NULL DEFAULT false);
      CREATE TABLE seleccion_preguntas_actualidad_simulacro(simulacro_id text NOT NULL,sede_id integer NOT NULL,pregunta_id text NOT NULL,orden integer NOT NULL);
      -- Proyección mínima de la relación añadida por 059 y consultada por el repositorio.
      CREATE TABLE importaciones_examen_integral_pdf(id uuid PRIMARY KEY,estado text NOT NULL);
      CREATE TABLE preguntas_importadas_examen_integral(importacion_id uuid NOT NULL,simulacro_id text NOT NULL,sede_id integer NOT NULL,
        pregunta_id text NOT NULL,numero_version integer,tipo_categoria text NOT NULL);
      CREATE TABLE preguntas_banco(id text PRIMARY KEY,sede_id integer NOT NULL,curso_id text NOT NULL,habilitada boolean NOT NULL,version_actual integer NOT NULL DEFAULT 1);
      CREATE TABLE versiones_pregunta_banco(pregunta_id text NOT NULL,numero_version integer NOT NULL,sede_id integer NOT NULL,
        estado text NOT NULL,contenido jsonb NOT NULL);
      CREATE TABLE preguntas_actualidad_banco(id text PRIMARY KEY,sede_id integer NOT NULL,estado text NOT NULL);
      INSERT INTO configuraciones_simulacro(id,nombre,duracion_minutos,preguntas,sede_id,ciclo_id,semana) VALUES
        ('integral-valido','Integral sintético',180,'[]',7,'11111111-1111-4111-8111-111111111111',1),
        ('integral-incompleto','Integral incompleto',180,'[]',7,'11111111-1111-4111-8111-111111111111',1),
        ('integral-otra-sede','Integral otra sede',180,'[]',7,'11111111-1111-4111-8111-111111111111',1),
        ('integral-congelado','Integral congelado',180,'[]',7,'11111111-1111-4111-8111-111111111111',1);
    `);
    await cliente.query(await readFile(path.resolve(process.cwd(), 'migraciones/035_programacion_simulacros_por_sede.sql'), 'utf8'));
    await cliente.query('CREATE TABLE usuarios (id integer PRIMARY KEY)');
    await cliente.query(await readFile(path.resolve(process.cwd(), 'migraciones/062_gestion_segura_borradores_simulacro.sql'), 'utf8'));
    const cicloId='11111111-1111-4111-8111-111111111111';
    const planId='22222222-2222-4222-8222-222222222222';
    await cliente.query('INSERT INTO ciclos_academicos VALUES($1)',[cicloId]);
    await cliente.query('INSERT INTO planificacion_semanal VALUES($1,$2,1)',[planId,cicloId]);
    const ids: string[]=[];
    for(const categoria of DISTRIBUCION_SIMULACRO_INTEGRAL.filter(c=>c.codigo!=='actualidad')) {
      await cliente.query('INSERT INTO cantidades_curso_simulacro VALUES($1,$2,$3)', ['integral-valido',categoria.codigo,categoria.cantidad]);
      await cliente.query('INSERT INTO cantidades_curso_simulacro VALUES($1,$2,$3)', ['integral-incompleto',categoria.codigo,categoria.cantidad]);
      const temaId=randomUUID();
      await cliente.query('INSERT INTO temas_planificados VALUES($1,$2,$3,true)',[temaId,categoria.codigo,planId]);
      for(let n=1;n<=categoria.cantidad;n++) {
        const id=`${categoria.codigo}-${n}`; ids.push(id);
        const contenido={temaId,enunciado:`Pregunta sintética ${id}`,alternativas:{A:'a',B:'b',C:'c',D:'d',E:'e'},correcta:'A'};
        await cliente.query('INSERT INTO preguntas_banco VALUES($1,7,$2,true,1)',[id,categoria.codigo]);
        await cliente.query('INSERT INTO versiones_pregunta_banco VALUES($1,1,7,\'VALIDADA\',$2)',[id,JSON.stringify(contenido)]);
        await cliente.query('INSERT INTO seleccion_preguntas_simulacro(simulacro_id,sede_id,curso_id,pregunta_id,numero_version,orden) VALUES($1,7,$2,$3,1,$4)',['integral-valido',categoria.codigo,id,n]);
      }
    }
    const idsActualidad=[] as string[];
    for(let i=1;i<=5;i++) {
      const id=`actualidad-${i}`; idsActualidad.push(id);
      await cliente.query('INSERT INTO preguntas_actualidad_banco VALUES($1,7,\'VALIDADA\')',[id]);
      await cliente.query('INSERT INTO seleccion_preguntas_actualidad_simulacro VALUES($1,7,$2,$3)', ['integral-valido',id,i]);
    }
    const ordenIds=[...ids,...idsActualidad];
    await cliente.query('UPDATE configuraciones_simulacro SET preguntas=$2::jsonb WHERE id=$1',['integral-valido',JSON.stringify(ordenIds)]);
    await cliente.query('INSERT INTO versiones_simulacro(id,nombre,duracion_minutos,preguntas) VALUES($1,\'congelado\',180,\'[]\')',['integral-congelado']);

    const repositorio=new PostgresProgramacionSimulacro(cliente);
    const inicio=new Date(Date.now()+60*60*1000); const fin=new Date(inicio.getTime()+60*60*1000);
    await expect(repositorio.programar({simulacroId:'integral-valido',sedeId:'7',inicioProgramado:inicio,finProgramado:fin})).resolves.toBe('actualizado');
    const guardado=await cliente.query('SELECT sede_id,inicio_programado,fin_programado FROM configuraciones_simulacro WHERE id=$1',['integral-valido']);
    expect(guardado.rows[0]).toMatchObject({sede_id:7,inicio_programado:inicio,fin_programado:fin});
    await expect(repositorio.programar({simulacroId:'integral-incompleto',sedeId:'7',inicioProgramado:inicio,finProgramado:fin})).resolves.toBe('conflicto');
    await expect(repositorio.programar({simulacroId:'integral-otra-sede',sedeId:'8',inicioProgramado:inicio,finProgramado:fin})).resolves.toBe('conflicto');
    await expect(repositorio.programar({simulacroId:'integral-congelado',sedeId:'7',inicioProgramado:inicio,finProgramado:fin})).resolves.toBe('conflicto');
    await expect(repositorio.programar({simulacroId:'inexistente',sedeId:'7',inicioProgramado:inicio,finProgramado:fin})).resolves.toBe('no-encontrado');
  } finally {
    await cliente.query('ROLLBACK');
    await cliente.end();
  }
});
