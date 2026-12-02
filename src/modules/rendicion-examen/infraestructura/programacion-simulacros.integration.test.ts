import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { Client } from 'pg';

const url = process.env.USUARIOS_TEST_DATABASE_URL;
const postgres = url ? it : it.skip;

postgres('CA-RE09 conserva configuraciones y snapshots legados sin asignar programación por inferencia', async () => {
  const cliente = new Client({ connectionString: url });
  const esquema = 'rendicion_programacion_' + randomUUID().replace(/-/g, '');
  await cliente.connect();
  try {
    await cliente.query('BEGIN');
    await cliente.query(`CREATE SCHEMA ${esquema}`);
    await cliente.query(`SET LOCAL search_path TO ${esquema}`);
    await cliente.query(`
      CREATE TABLE sedes (id integer PRIMARY KEY);
      CREATE TABLE configuraciones_simulacro (
        id text PRIMARY KEY, nombre text NOT NULL, duracion_minutos integer NOT NULL,
        preguntas jsonb NOT NULL, sede_id integer REFERENCES sedes(id)
      );
      CREATE TABLE versiones_simulacro (
        id text PRIMARY KEY REFERENCES configuraciones_simulacro(id), nombre text NOT NULL,
        duracion_minutos integer NOT NULL, preguntas jsonb NOT NULL
      );
      INSERT INTO configuraciones_simulacro VALUES ('simulacro-legado', 'Simulacro sintético', 30, '[]', NULL);
      INSERT INTO versiones_simulacro VALUES ('simulacro-legado', 'Simulacro sintético', 30, '[]');
    `);
    const migracion = await readFile(path.resolve(process.cwd(), 'migraciones/035_programacion_simulacros_por_sede.sql'), 'utf8');
    await cliente.query(migracion);
    await expect(cliente.query(`SELECT c.sede_id, c.inicio_programado, c.fin_programado,
      v.sede_id AS snapshot_sede, v.inicio_programado AS snapshot_inicio, v.fin_programado AS snapshot_fin
      FROM configuraciones_simulacro c JOIN versiones_simulacro v USING (id) WHERE c.id = 'simulacro-legado'`))
      .resolves.toMatchObject({ rows: [{ sede_id: null, inicio_programado: null, fin_programado: null,
        snapshot_sede: null, snapshot_inicio: null, snapshot_fin: null }] });
    await cliente.query("INSERT INTO sedes VALUES (7)");
    await expect(cliente.query(`UPDATE configuraciones_simulacro SET sede_id = 7,
      inicio_programado = '2027-04-01T10:00:00Z', fin_programado = '2027-04-01T11:00:00Z' WHERE id = 'simulacro-legado'`))
      .resolves.toMatchObject({ rowCount: 1 });
  } finally {
    await cliente.query('ROLLBACK');
    await cliente.end();
  }
});
