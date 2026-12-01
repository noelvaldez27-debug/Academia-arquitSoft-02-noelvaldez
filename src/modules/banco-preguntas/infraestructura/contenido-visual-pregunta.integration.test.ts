import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { Client } from 'pg';

const url = process.env.USUARIOS_TEST_DATABASE_URL;
if (url && new URL(url).pathname.replace(/^\//, '') !== 'evalua_net_test') {
  throw new Error('La integración de contenido visual solo admite evalua_net_test.');
}
const pruebaPostgres = url ? it : it.skip;

pruebaPostgres('CA-BP11/CA-BP12 migra visuales de forma compatible y preserva contenido legado', async () => {
  const cliente = new Client({ connectionString: url });
  await cliente.connect();
  const esquema = `visuales_${randomUUID().replace(/-/g, '')}`;
  try {
    await cliente.query('BEGIN');
    await cliente.query(`CREATE SCHEMA ${esquema}`);
    await cliente.query(`SET LOCAL search_path TO ${esquema}`);
    await cliente.query(`
      CREATE TABLE versiones_pregunta_banco (pregunta_id text PRIMARY KEY, contenido jsonb NOT NULL);
      CREATE TABLE propuestas_entrega_preguntas (id text PRIMARY KEY, contenido jsonb NOT NULL);
      CREATE TABLE preguntas_banco (id text PRIMARY KEY, contenido jsonb NOT NULL);
      INSERT INTO versiones_pregunta_banco VALUES ('legada', '{"enunciado":"Pregunta sintética legada"}');
      INSERT INTO propuestas_entrega_preguntas VALUES ('propuesta-legada', '{"enunciado":"Propuesta legada"}');
      INSERT INTO preguntas_banco VALUES ('pregunta-legada', '{"enunciado":"Pregunta legada"}');
    `);
    const sql = await readFile(path.resolve(process.cwd(), 'migraciones/033_elementos_visuales_pregunta.sql'), 'utf8');
    await cliente.query(sql);
    await expect(cliente.query(`SELECT contenido FROM versiones_pregunta_banco WHERE pregunta_id='legada'`))
      .resolves.toMatchObject({ rows: [{ contenido: { enunciado: 'Pregunta sintética legada' } }] });
    await expect(cliente.query(`INSERT INTO versiones_pregunta_banco VALUES ('valida', '{"visuales":{"enunciado":[]}}')`))
      .resolves.toMatchObject({ rowCount: 1 });
    await cliente.query('SAVEPOINT forma_invalida');
    await expect(cliente.query(`INSERT INTO preguntas_banco VALUES ('invalida', '{"visuales":[]}')`))
      .rejects.toMatchObject({ code: '23514' });
    await cliente.query('ROLLBACK TO SAVEPOINT forma_invalida');
  } finally {
    await cliente.query('ROLLBACK');
    await cliente.end();
  }
});
