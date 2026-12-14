import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { Client, Pool } from 'pg';
import { PostgresEntregaPreguntasRepository } from './postgres-entrega-preguntas-repository';
import { crearPreguntaActualidad } from '../dominio/pregunta-actualidad';

const url = process.env.USUARIOS_TEST_DATABASE_URL;
const database = (() => { try { return decodeURIComponent(new URL(url ?? '').pathname.replace(/^\//, '')); } catch { return ''; } })();
const host = (() => { try { return new URL(url ?? '').hostname; } catch { return ''; } })();
const destinoAislado = database === 'evalua_net_test' &&
  ['localhost','127.0.0.1','::1','postgres','evalua-postgres-test'].includes(host);
const pruebaPostgres = url && destinoAislado ? it : it.skip;

pruebaPostgres('CA-BP19/37 conserva procedencia de Actualidad, categoría separada, sede y selección histórica', async () => {
  const schema = `actualidad_test_${randomUUID().replace(/-/g, '')}`;
  const admin = new Client({ connectionString: url });
  let pool: Pool | undefined;
  await admin.connect();
  try {
    await admin.query('BEGIN');
    await admin.query(`CREATE SCHEMA ${schema}`);
    await admin.query(`SET search_path TO ${schema}`);
    await admin.query(`
      CREATE TABLE cursos_banco (id text PRIMARY KEY, nombre text NOT NULL);
      CREATE TABLE preguntas_banco (id text PRIMARY KEY, curso_id text NOT NULL REFERENCES cursos_banco(id));
      CREATE TABLE temas_banco (id text PRIMARY KEY, curso_id text NOT NULL REFERENCES cursos_banco(id));
      CREATE TABLE separatas (id text PRIMARY KEY, curso_id text NOT NULL REFERENCES cursos_banco(id));
      CREATE TABLE asignaciones_docentes_banco (docente_id text NOT NULL, curso_id text NOT NULL REFERENCES cursos_banco(id));
      CREATE TABLE sedes (id integer PRIMARY KEY);
      CREATE TABLE configuraciones_simulacro (
        id text PRIMARY KEY, sede_id integer NOT NULL REFERENCES sedes(id), preguntas jsonb NOT NULL DEFAULT '[]',
        es_demostracion boolean NOT NULL DEFAULT false, UNIQUE(id,sede_id)
      );
      CREATE TABLE versiones_simulacro (id text PRIMARY KEY);
      CREATE TABLE seleccion_preguntas_simulacro (
        simulacro_id text NOT NULL, curso_id text NOT NULL, pregunta_id text NOT NULL, orden integer NOT NULL
      );
      INSERT INTO sedes VALUES (1),(2);
      INSERT INTO configuraciones_simulacro (id,sede_id) VALUES ('simulacro-central',1),('simulacro-urin',2);
    `);
    await admin.query(await readFile(path.resolve(process.cwd(), 'migraciones/025_catalogo_oficial_cursos.sql'), 'utf8'));
    await admin.query(await readFile(path.resolve(process.cwd(), 'migraciones/047_preguntas_actualidad_simulacro.sql'), 'utf8'));
    // Proyección mínima de columnas de versionado añadidas posteriormente por 050.
    await admin.query(`ALTER TABLE preguntas_actualidad_banco
      ADD COLUMN numero_version integer NOT NULL DEFAULT 1,
      ADD COLUMN version_anterior_id text`);
    await admin.query(await readFile(path.resolve(process.cwd(), 'migraciones/055_ambito_geografico_actualidad.sql'), 'utf8'));
    // Proyección de los campos agregados por 058 relevantes al repositorio de Actualidad.
    await admin.query(`ALTER TABLE preguntas_actualidad_banco
      ADD COLUMN es_demostracion boolean NOT NULL DEFAULT false,
      ADD COLUMN autor_admin_id integer`);
    await admin.query('CREATE TABLE usuarios (id integer PRIMARY KEY)');
    await admin.query(await readFile(path.resolve(process.cwd(), 'migraciones/062_gestion_segura_borradores_simulacro.sql'), 'utf8'));
    await admin.query('COMMIT');

    pool = new Pool({ connectionString: url, options: `-c search_path=${schema}` });
    const repo = new PostgresEntregaPreguntasRepository(pool);
    const fecha = new Date('2026-11-20T00:00:00Z');
    for (let indice = 1; indice <= 5; indice += 1) {
      await repo.registrarPreguntaActualidad(crearPreguntaActualidad({
        sedeId:'1', enunciado:`Actualidad sintética ${indice}`,
        alternativas:{A:'a',B:'b',C:'c',D:'d',E:'e'}, correcta:'B',
        fuenteUrl:`https://example.test/fuente-${indice}`, publicadaEn:fecha, sustento:'Referencia sintética.',
      }, `actualidad-${indice}`, new Date('2026-11-21T00:00:00Z')));
    }
    const registradas = await repo.listarPreguntasActualidad('1');
    expect(registradas).toHaveLength(5);
    expect(registradas[0]).toMatchObject({
      fuenteUrl:'https://example.test/fuente-1', publicadaEn:fecha,
      consultadaEn:new Date('2026-11-21T00:00:00Z'), sustento:'Referencia sintética.', correcta:'B', estado:'VALIDADA',
    });
    await expect(repo.listarPreguntasActualidad('2')).resolves.toEqual([]);
    await expect(repo.guardarSeleccionActualidad('simulacro-urin','2',['actualidad-1']))
      .rejects.toMatchObject({ tipo:'validacion' });
    await repo.guardarSeleccionActualidad('simulacro-central','1',Array.from({length:5},(_,i)=>`actualidad-${i+1}`));

    const { rows: seleccion } = await pool.query(
      'SELECT pregunta_id, orden FROM seleccion_preguntas_actualidad_simulacro WHERE simulacro_id=$1 ORDER BY orden',
      ['simulacro-central'],
    );
    expect(seleccion).toHaveLength(5);
    expect(seleccion.map(fila => fila.orden)).toEqual([1,2,3,4,5]);
    const { rows: proyeccion } = await pool.query("SELECT preguntas FROM configuraciones_simulacro WHERE id='simulacro-central'");
    expect(proyeccion[0].preguntas).toEqual(['actualidad-1','actualidad-2','actualidad-3','actualidad-4','actualidad-5']);
    const { rows: catalogo } = await pool.query('SELECT curso_id FROM catalogo_oficial_cursos_banco ORDER BY orden');
    expect(catalogo).toHaveLength(17);
    expect(catalogo.some(fila => fila.curso_id === 'actualidad')).toBe(false);
    await expect(pool.query("DELETE FROM preguntas_actualidad_banco WHERE id='actualidad-1'"))
      .rejects.toThrow('No se permite eliminar preguntas históricas de Actualidad');
  } finally {
    await pool?.end();
    // Recupera también un posible setup transaccional abortado antes de limpiar
    // únicamente el esquema temporal de esta prueba.
    try { await admin.query('ROLLBACK'); } catch { /* ya se confirmó la transacción */ }
    try { await admin.query(`DROP SCHEMA IF EXISTS ${schema} CASCADE`); }
    finally { await admin.end(); }
  }
});
