import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { Client } from 'pg';

const url = process.env.USUARIOS_TEST_DATABASE_URL;
const pruebaPostgres = url ? it : it.skip;
const migracion = () => readFile(path.resolve(process.cwd(), 'migraciones/025_catalogo_oficial_cursos.sql'), 'utf8');

async function preparar(cliente: Client) {
  const schema = 'catalogo_test_' + randomUUID().replace(/-/g, '');
  await cliente.query('BEGIN');
  await cliente.query(`CREATE SCHEMA ${schema}`);
  await cliente.query(`SET LOCAL search_path TO ${schema}`);
  await cliente.query(`
    CREATE TABLE cursos_banco (id text PRIMARY KEY, nombre text NOT NULL);
    CREATE TABLE preguntas_banco (id text PRIMARY KEY, curso_id text NOT NULL REFERENCES cursos_banco(id));
    CREATE TABLE temas_banco (id text PRIMARY KEY, curso_id text NOT NULL REFERENCES cursos_banco(id));
    CREATE TABLE separatas (id text PRIMARY KEY, curso_id text NOT NULL REFERENCES cursos_banco(id));
    CREATE TABLE asignaciones_docentes_banco (docente_id text NOT NULL, curso_id text NOT NULL REFERENCES cursos_banco(id));
  `);
}

pruebaPostgres('la migración preserva IDs/referencias, normaliza coincidencias y crea 17 cursos en esquema aislado', async () => {
  const cliente = new Client({ connectionString: url });
  await cliente.connect();
  try {
    await preparar(cliente);
    await cliente.query("INSERT INTO cursos_banco VALUES ('id-legado-algebra', '  aLGeBRA  ')");
    await cliente.query("INSERT INTO preguntas_banco VALUES ('pregunta-sintetica', 'id-legado-algebra')");
    await cliente.query(await migracion());
    const catalogo = await cliente.query('SELECT curso_id, nombre FROM catalogo_oficial_cursos_banco ORDER BY orden');
    expect(catalogo.rowCount).toBe(17);
    expect(catalogo.rows[0]).toEqual({ curso_id: 'id-legado-algebra', nombre: 'Álgebra' });
    await expect(cliente.query("SELECT curso_id FROM preguntas_banco WHERE id = 'pregunta-sintetica'"))
      .resolves.toMatchObject({ rows: [{ curso_id: 'id-legado-algebra' }] });
  } finally {
    await cliente.query('ROLLBACK');
    await cliente.end();
  }
});

pruebaPostgres('una referencia de curso no mapeado aborta y revierte la migración en esquema aislado', async () => {
  const cliente = new Client({ connectionString: url });
  await cliente.connect();
  try {
    await preparar(cliente);
    await cliente.query("INSERT INTO cursos_banco VALUES ('curso-legado', 'Curso legado ambiguo')");
    await cliente.query("INSERT INTO preguntas_banco VALUES ('pregunta-sintetica', 'curso-legado')");
    await expect(cliente.query(await migracion())).rejects.toThrow(/requiere un mapeo aprobado/);
  } finally {
    await cliente.query('ROLLBACK');
    await cliente.end();
  }
});
