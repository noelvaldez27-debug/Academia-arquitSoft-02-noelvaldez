import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { Client, type Pool } from 'pg';
import { PostgresEntregaAdministrativaPdfRepository } from './postgres-entrega-administrativa-pdf.repository';
import { EntregaAdministrativaPdf } from '../dominio/entrega-administrativa-pdf';

const url = process.env.USUARIOS_TEST_DATABASE_URL;
const localAislada = (() => { try { const u = new URL(url ?? ''); return u.pathname.slice(1) === 'evalua_net_test' && ['localhost','127.0.0.1','::1'].includes(u.hostname); } catch { return false; } })();
const pruebaPostgres = url && localAislada ? it : it.skip;

pruebaPostgres('CA-BP13 persiste propuestas sin clave y valida solo dentro del alcance en PostgreSQL aislado', async () => {
  const cliente = new Client({ connectionString: url }); const esquema = `prop_admin_${randomUUID().replace(/-/g, '')}`;
  await cliente.connect();
  try {
    await cliente.query(`CREATE SCHEMA ${esquema}`); await cliente.query(`SET search_path TO ${esquema}`);
    await cliente.query(`CREATE TABLE sedes(id integer PRIMARY KEY); CREATE TABLE usuarios(id integer PRIMARY KEY);
      CREATE TABLE configuraciones_simulacro(id text PRIMARY KEY,sede_id integer REFERENCES sedes(id));
      CREATE TABLE versiones_simulacro(id text PRIMARY KEY REFERENCES configuraciones_simulacro(id));
      CREATE TABLE catalogo_oficial_cursos_banco(curso_id text PRIMARY KEY,nombre text,orden integer);
      CREATE TABLE preguntas_banco(id text PRIMARY KEY,curso_id text,contenido jsonb,habilitada boolean,sede_id integer,version_actual integer);
      CREATE TABLE versiones_pregunta_banco(pregunta_id text,numero_version integer,sede_id integer,contenido jsonb,estado text,
        validada_por text,validada_en timestamptz,PRIMARY KEY(pregunta_id,numero_version));
      INSERT INTO sedes VALUES(2),(3); INSERT INTO usuarios VALUES(17); INSERT INTO configuraciones_simulacro VALUES('sim-1',2);
      INSERT INTO catalogo_oficial_cursos_banco VALUES('algebra','Álgebra',1);`);
    const nombresMigracion: Record<number, string> = {
      37: 'entregas_administrativas_pdf',
      38: 'outbox_entregas_administrativas_pdf',
      39: 'propuestas_entrega_administrativa_pdf',
    };
    for (const numero of [37, 38, 39]) {
      const nombre = `${String(numero).padStart(3, '0')}_${nombresMigracion[numero]}.sql`;
      await cliente.query(await readFile(path.resolve(process.cwd(), 'migraciones', nombre), 'utf8'));
    }
    await cliente.query(await readFile(path.resolve(process.cwd(), 'migraciones/062_gestion_segura_borradores_simulacro.sql'), 'utf8'));
    await cliente.query(`CREATE TABLE preguntas_actualidad_banco (
      id text PRIMARY KEY,
      sede_id integer,
      estado text,
      fuente_url text NOT NULL,
      publicada_en timestamptz NOT NULL,
      consultada_en timestamptz NOT NULL
    )`);
    await cliente.query(await readFile(path.resolve(process.cwd(), 'migraciones/059_importacion_examen_integral_pdf.sql'), 'utf8'));
    await cliente.query(await readFile(path.resolve(process.cwd(), 'migraciones/064_historial_reprocesamiento_examen_pdf.sql'), 'utf8'));
    const pool = { query: cliente.query.bind(cliente), connect: async () => ({ query: cliente.query.bind(cliente), release: () => undefined }) } as unknown as Pool;
    const repo = new PostgresEntregaAdministrativaPdfRepository(pool); const id = randomUUID();
    const entrega = new EntregaAdministrativaPdf({ id, sedeId:'2', simulacroId:'sim-1', administradorId:'17',
      archivo:`entregas-administrativas/2/${id}.pdf`,sha256:'a'.repeat(64),claveIdempotencia:'propuesta-pg-001' });
    await repo.registrar(entrega); await repo.iniciarProceso(id);
    const contenido = { enunciado:'¿Cuánto es 2 + 2?', alternativas:{A:'2',B:'3',C:'4',D:'5',E:'6'}, correcta:null };
    await repo.guardarPropuestasExtraccion(id,[{id:'propuesta-sintetica',numero:1,paginaInicio:2,contenido}]);
    await expect(repo.consultarPropuestas(id,['3'])).resolves.toEqual([]);
    await expect(repo.consultarPropuestas(id,['2'])).resolves.toMatchObject([{cursoId:null,paginaInicio:2,contenido:{correcta:null}}]);
    await repo.validarPropuesta(id,'propuesta-sintetica',['2'],'17','algebra',
      {...contenido,correcta:'C'} as never,'pregunta-sintetica');
    const resultado = await cliente.query(`SELECT e.estado,p.estado AS revision,p.clave_correcta,p.curso_id,q.sede_id
      FROM entregas_administrativas_pdf e JOIN propuestas_entregas_administrativas_pdf p ON p.entrega_id=e.id
      JOIN preguntas_banco q ON q.id=p.pregunta_id WHERE e.id=$1`,[id]);
    expect(resultado.rows[0]).toMatchObject({estado:'PENDIENTE_REVISION',revision:'VALIDADA',clave_correcta:'C',curso_id:'algebra',sede_id:2});
  } finally { await cliente.query(`DROP SCHEMA IF EXISTS ${esquema} CASCADE`); await cliente.end(); }
});
