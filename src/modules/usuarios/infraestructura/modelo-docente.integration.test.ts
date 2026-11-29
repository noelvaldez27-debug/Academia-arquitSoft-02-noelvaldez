import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { Client } from 'pg';

const url = process.env.USUARIOS_TEST_DATABASE_URL;
const pruebaPostgres = url ? it : it.skip;
const migracion = () => readFile(path.resolve(process.cwd(), 'migraciones/026_modelo_docente_curso_y_sedes.sql'), 'utf8');

async function preparar(cliente: Client) {
  const schema = 'docentes_test_' + randomUUID().replace(/-/g, '');
  await cliente.query('BEGIN');
  await cliente.query(`CREATE SCHEMA ${schema}`);
  await cliente.query(`SET LOCAL search_path TO ${schema}`);
  await cliente.query(`
    CREATE TABLE sedes (id integer PRIMARY KEY);
    CREATE TABLE cursos_banco (id text PRIMARY KEY);
    CREATE TABLE catalogo_oficial_cursos_banco (curso_id text PRIMARY KEY REFERENCES cursos_banco(id));
    CREATE TABLE usuarios (
      id integer PRIMARY KEY, rol text NOT NULL, sede_id integer, carrera text,
      password_hash text NOT NULL, CONSTRAINT chk_docente_datos CHECK (rol <> 'DOCENTE' OR sede_id IS NULL)
    );
    CREATE TABLE asignaciones_docentes_banco (
      docente_id text NOT NULL, curso_id text NOT NULL REFERENCES cursos_banco(id),
      PRIMARY KEY (docente_id, curso_id)
    );
    INSERT INTO sedes VALUES (3);
    INSERT INTO cursos_banco VALUES ('id-curso-sintetico');
    INSERT INTO catalogo_oficial_cursos_banco VALUES ('id-curso-sintetico');
    INSERT INTO usuarios (id, rol, password_hash) VALUES (701, 'DOCENTE', 'hash-ficticio-no-usable');
    INSERT INTO asignaciones_docentes_banco VALUES ('701', 'id-curso-sintetico');
  `);
}

pruebaPostgres('migra exactamente un curso preservando ID/hash e inicia relación docente-sede vacía', async () => {
  const cliente = new Client({ connectionString: url });
  await cliente.connect();
  try {
    await preparar(cliente);
    await cliente.query(await migracion());
    const docente = await cliente.query('SELECT id, curso_principal_id, password_hash FROM usuarios WHERE id = 701');
    expect(docente.rows).toEqual([{ id: 701, curso_principal_id: 'id-curso-sintetico', password_hash: 'hash-ficticio-no-usable' }]);
    await expect(cliente.query('SELECT docente_id, sede_id FROM docentes_sedes')).resolves.toMatchObject({ rows: [] });
    await expect(cliente.query("SELECT curso_id FROM asignaciones_docentes_banco WHERE docente_id = '701'"))
      .resolves.toMatchObject({ rows: [{ curso_id: 'id-curso-sintetico' }] });
  } finally {
    await cliente.query('ROLLBACK');
    await cliente.end();
  }
});

async function verificarRollbackSinCursoValido(cursos: string[]) {
  const cliente = new Client({ connectionString: url });
  await cliente.connect();
  try {
    await preparar(cliente);
    if (cursos.length > 1) {
      await cliente.query("INSERT INTO cursos_banco VALUES ('id-curso-dos')");
      await cliente.query("INSERT INTO catalogo_oficial_cursos_banco VALUES ('id-curso-dos')");
      await cliente.query("INSERT INTO asignaciones_docentes_banco VALUES ('701', 'id-curso-dos')");
    } else {
      await cliente.query("DELETE FROM asignaciones_docentes_banco WHERE docente_id = '701'");
    }
    await cliente.query('SAVEPOINT antes_migracion');
    await expect(cliente.query(await migracion())).rejects.toThrow(/exactamente un curso asignado/);
    await cliente.query('ROLLBACK TO SAVEPOINT antes_migracion');
    await expect(cliente.query("SELECT 1 FROM information_schema.columns WHERE table_schema = current_schema() AND table_name = 'usuarios' AND column_name = 'curso_principal_id'"))
      .resolves.toMatchObject({ rows: [] });
  } finally {
    await cliente.query('ROLLBACK');
    await cliente.end();
  }
}

pruebaPostgres('la migración aborta sin DDL si un docente no tiene asignación', () => verificarRollbackSinCursoValido([]));
pruebaPostgres('la migración aborta sin DDL si un docente tiene asignaciones múltiples', () =>
  verificarRollbackSinCursoValido(['id-curso-sintetico', 'id-curso-dos']));
