import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { Client } from 'pg';

const url = process.env.USUARIOS_TEST_DATABASE_URL;
const pruebaPostgres = url ? it : it.skip;
const migracion = () => readFile(path.resolve(process.cwd(), 'migraciones/027_nombres_descriptivos_simulacros.sql'), 'utf8');

pruebaPostgres('CA-BP09 asigna nombres legibles a configuraciones y snapshots sin cambiar IDs ni contenido', async () => {
  const cliente = new Client({ connectionString: url });
  const esquema = 'simulacros_test_' + randomUUID().replace(/-/g, '');
  await cliente.connect();
  try {
    await cliente.query('BEGIN');
    await cliente.query(`CREATE SCHEMA ${esquema}`);
    await cliente.query(`SET LOCAL search_path TO ${esquema}`);
    await cliente.query(`
      CREATE TABLE configuraciones_simulacro (
        id text PRIMARY KEY,
        duracion_minutos integer NOT NULL CHECK (duracion_minutos > 0),
        preguntas jsonb NOT NULL CHECK (jsonb_typeof(preguntas) = 'array')
      );
      CREATE TABLE versiones_simulacro (
        id text PRIMARY KEY REFERENCES configuraciones_simulacro(id),
        duracion_minutos integer NOT NULL CHECK (duracion_minutos > 0),
        preguntas jsonb NOT NULL CHECK (jsonb_typeof(preguntas) = 'array')
      );
      INSERT INTO configuraciones_simulacro VALUES ('simulacro-sintetico', 45, '["pregunta-1"]');
      INSERT INTO versiones_simulacro VALUES ('simulacro-sintetico', 40, '[{"id":"pregunta-historica"}]');
    `);
    await cliente.query(await migracion());
    await expect(cliente.query('SELECT id, nombre, duracion_minutos AS "duracionMinutos", preguntas FROM configuraciones_simulacro'))
      .resolves.toMatchObject({ rows: [{ id: 'simulacro-sintetico', nombre: 'Simulacro anterior — simulacro-sintetico', duracionMinutos: 45, preguntas: ['pregunta-1'] }] });
    await expect(cliente.query('SELECT id, nombre, duracion_minutos AS "duracionMinutos", preguntas FROM versiones_simulacro'))
      .resolves.toMatchObject({ rows: [{ id: 'simulacro-sintetico', nombre: 'Simulacro anterior — simulacro-sintetico', duracionMinutos: 40, preguntas: [{ id: 'pregunta-historica' }] }] });
  } finally {
    await cliente.query('ROLLBACK');
    await cliente.end();
  }
});
