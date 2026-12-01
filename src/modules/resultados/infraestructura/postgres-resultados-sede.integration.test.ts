import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { Client } from 'pg';

const url = process.env.USUARIOS_TEST_DATABASE_URL;
if (url && new URL(url).pathname.replace(/^\//, '') !== 'evalua_net_test') {
  throw new Error('La integración de resultados por sede solo admite evalua_net_test.');
}
const pruebaPostgres = url ? it : it.skip;

pruebaPostgres('CA-PR09 migra la sede desde el intento exacto y conserva sin clasificar los demás resultados', async () => {
  const cliente = new Client({ connectionString: url });
  await cliente.connect();
  const esquema = `resultados_${randomUUID().replace(/-/g, '')}`;
  try {
    await cliente.query('BEGIN');
    await cliente.query(`CREATE SCHEMA ${esquema}`);
    await cliente.query(`SET LOCAL search_path TO ${esquema}`);
    await cliente.query(`
      CREATE TABLE examenes_rendicion (id text PRIMARY KEY, sede_inicial text);
      CREATE TABLE resultados_examen (examen_id text PRIMARY KEY, simulacro_id text NOT NULL);
      INSERT INTO examenes_rendicion VALUES ('examen-con-sede', 'sede-sintetica'), ('examen-sin-sede', NULL);
      INSERT INTO resultados_examen VALUES ('examen-con-sede', 'simulacro-sintetico'),
        ('examen-sin-sede', 'simulacro-sintetico'), ('sin-intento-coincidente', 'simulacro-sintetico');
    `);
    await cliente.query(await readFile(path.resolve(process.cwd(), 'migraciones/034_trazar_sede_en_resultados.sql'), 'utf8'));
    await expect(cliente.query('SELECT examen_id, sede_id FROM resultados_examen ORDER BY examen_id'))
      .resolves.toMatchObject({ rows: [
        { examen_id: 'examen-con-sede', sede_id: 'sede-sintetica' },
        { examen_id: 'examen-sin-sede', sede_id: null },
        { examen_id: 'sin-intento-coincidente', sede_id: null },
      ] });
  } finally {
    await cliente.query('ROLLBACK');
    await cliente.end();
  }
});
