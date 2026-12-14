import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { Client, type Pool } from 'pg';
import { EntregaAdministrativaPdf } from '../dominio/entrega-administrativa-pdf';
import { PostgresEntregaAdministrativaPdfRepository } from './postgres-entrega-administrativa-pdf.repository';

const url = process.env.USUARIOS_TEST_DATABASE_URL;
const localAislada = (() => {
  try { const u = new URL(url ?? ''); return u.pathname.replace(/^\//, '') === 'evalua_net_test' && ['localhost','127.0.0.1','::1'].includes(u.hostname); }
  catch { return false; }
})();
const pruebaPostgres = url && localAislada ? it : it.skip;

pruebaPostgres('CA-BP13 aplica 037/038 y registra entrega/outbox atómicamente antes de pasar a pendiente de extracción', async () => {
  const cliente = new Client({ connectionString: url });
  const esquema = `outbox_admin_pdf_${randomUUID().replace(/-/g, '')}`;
  await cliente.connect();
  try {
    await cliente.query(`CREATE SCHEMA ${esquema}`);
    await cliente.query(`SET search_path TO ${esquema}`);
    await cliente.query(`CREATE TABLE sedes(id integer PRIMARY KEY); CREATE TABLE usuarios(id integer PRIMARY KEY);
      CREATE TABLE configuraciones_simulacro(id text PRIMARY KEY, sede_id integer REFERENCES sedes(id));
      CREATE TABLE versiones_simulacro(id text PRIMARY KEY REFERENCES configuraciones_simulacro(id));
      INSERT INTO sedes VALUES (2); INSERT INTO usuarios VALUES (17);
      INSERT INTO configuraciones_simulacro VALUES ('sim-async',2);`);
    await cliente.query(await readFile(path.resolve(process.cwd(), 'migraciones', '037_entregas_administrativas_pdf.sql'), 'utf8'));
    const legadoId = '12345678-1234-1234-1234-123456789012';
    await cliente.query(`INSERT INTO entregas_administrativas_pdf
      (id,sede_id,simulacro_id,administrador_id,archivo,sha256,clave_idempotencia)
      VALUES ($1,2,'sim-async',17,$2,$3,'legacy-async-001')`,
      [legadoId, `entregas-administrativas/2/${legadoId}.pdf`, 'b'.repeat(64)]);
    await cliente.query(await readFile(path.resolve(process.cwd(), 'migraciones', '038_outbox_entregas_administrativas_pdf.sql'), 'utf8'));
    await cliente.query(await readFile(path.resolve(process.cwd(), 'migraciones/062_gestion_segura_borradores_simulacro.sql'), 'utf8'));
    // Proyeccion minima de 059 para entregas administrativas no integrales.
    await cliente.query(`CREATE TABLE importaciones_examen_integral_pdf (
      id uuid PRIMARY KEY,
      entrega_id uuid NOT NULL UNIQUE REFERENCES entregas_administrativas_pdf(id),
      estado text NOT NULL
    )`);
    await cliente.query(await readFile(path.resolve(process.cwd(), 'migraciones/064_historial_reprocesamiento_examen_pdf.sql'), 'utf8'));
    const conexion = { query: cliente.query.bind(cliente), connect: async () => ({ query: cliente.query.bind(cliente), release: () => undefined }) } as unknown as Pool;
    const repo = new PostgresEntregaAdministrativaPdfRepository(conexion);
    expect((await cliente.query('SELECT count(*)::int AS n FROM envios_entregas_administrativas_pdf')).rows[0].n).toBe(1);
    const id = randomUUID();
    const entrega = new EntregaAdministrativaPdf({ id, sedeId: '2', simulacroId: 'sim-async', administradorId: '17',
      archivo: `entregas-administrativas/2/${id}.pdf`, sha256: 'b'.repeat(64), claveIdempotencia: 'async-outbox-001' });
    const primera = await repo.registrar(entrega);
    expect(primera.duplicada).toBe(false);
    const envios = await cliente.query<{ entrega_id: string }>('SELECT entrega_id FROM envios_entregas_administrativas_pdf');
    expect(envios.rows.map(({ entrega_id }) => entrega_id).sort()).toEqual([legadoId, id].sort());
    expect((await cliente.query('SELECT count(*)::int AS n FROM envios_entregas_administrativas_pdf')).rows[0].n).toBe(2);
    expect(await repo.registrar(new EntregaAdministrativaPdf({ ...entrega.datos, id: randomUUID() }))).toMatchObject({ duplicada: true });
    expect((await cliente.query('SELECT count(*)::int AS n FROM envios_entregas_administrativas_pdf')).rows[0].n).toBe(2);
    await expect(repo.iniciarProceso(id)).resolves.toMatchObject({ sedeId: '2' });
    await repo.marcarPendienteExtraccion(id);
    await expect(repo.iniciarProceso(id)).resolves.toBeNull();
    const estado = await cliente.query('SELECT estado FROM entregas_administrativas_pdf WHERE id=$1', [id]);
    expect(estado.rows[0].estado).toBe('PENDIENTE_EXTRACCION');
  } finally {
    await cliente.query(`DROP SCHEMA IF EXISTS ${esquema} CASCADE`);
    await cliente.end();
  }
});
