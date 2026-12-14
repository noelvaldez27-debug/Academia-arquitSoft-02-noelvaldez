import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { Client, type Pool } from 'pg';
import { ErrorBancoPreguntas } from '../dominio/errores';
import { EntregaAdministrativaPdf } from '../dominio/entrega-administrativa-pdf';
import { PostgresEntregaAdministrativaPdfRepository } from './postgres-entrega-administrativa-pdf.repository';

const url = process.env.USUARIOS_TEST_DATABASE_URL;
const destinoSeguro = (() => {
  try {
    const parsed = new URL(url ?? '');
    return parsed.pathname.replace(/^\//, '') === 'evalua_net_test' && ['localhost', '127.0.0.1', '::1'].includes(parsed.hostname);
  } catch { return false; }
})();
const pruebaPostgres = url && destinoSeguro ? it : it.skip;

pruebaPostgres('CA-BP13 aplica migración 037 y verifica persistencia, idempotencia y alcance en PostgreSQL aislado', async () => {
  const cliente = new Client({ connectionString: url });
  const esquema = `entrega_admin_test_${randomUUID().replace(/-/g, '')}`;
  await cliente.connect();
  try {
    await cliente.query(`CREATE SCHEMA ${esquema}`);
    await cliente.query(`SET search_path TO ${esquema}`);
    await cliente.query(`
      CREATE TABLE sedes (id integer PRIMARY KEY, nombre text NOT NULL);
      CREATE TABLE usuarios (id integer PRIMARY KEY, nombre text NOT NULL);
      CREATE TABLE configuraciones_simulacro (id text PRIMARY KEY, sede_id integer NOT NULL REFERENCES sedes(id));
      CREATE TABLE versiones_simulacro (id text PRIMARY KEY REFERENCES configuraciones_simulacro(id));
      INSERT INTO sedes VALUES (2, 'Sede sintética dos'), (3, 'Sede sintética tres');
      INSERT INTO usuarios VALUES (17, 'Administrador sintético');
      INSERT INTO configuraciones_simulacro VALUES ('simulacro-abierto', 2), ('simulacro-publicado', 2), ('simulacro-otra-sede', 3);
      INSERT INTO versiones_simulacro VALUES ('simulacro-publicado');
    `);
    const sql = await readFile(path.resolve(process.cwd(), 'migraciones/037_entregas_administrativas_pdf.sql'), 'utf8');
    await cliente.query(sql);
    const outbox = await readFile(path.resolve(process.cwd(), 'migraciones/038_outbox_entregas_administrativas_pdf.sql'), 'utf8');
    await cliente.query(outbox);
    await cliente.query(await readFile(path.resolve(process.cwd(), 'migraciones/062_gestion_segura_borradores_simulacro.sql'), 'utf8'));
    const conexion = {
      query: cliente.query.bind(cliente),
      connect: async () => ({ query: cliente.query.bind(cliente), release: () => undefined }),
    } as unknown as Pool;
    const repo = new PostgresEntregaAdministrativaPdfRepository(conexion);
    const crear = (id: string, opciones: Partial<ConstructorParameters<typeof EntregaAdministrativaPdf>[0]> = {}) =>
      new EntregaAdministrativaPdf({ id, sedeId: '2', simulacroId: 'simulacro-abierto', administradorId: '17',
        archivo: `entregas-administrativas/2/${id}.pdf`, sha256: 'a'.repeat(64), claveIdempotencia: `clave-${id}-001`, ...opciones });

    const primera = await repo.registrar(crear('10000000-0000-4000-8000-000000000001', { claveIdempotencia: 'idem-test-001' }));
    expect(primera.duplicada).toBe(false);
    const repetida = await repo.registrar(crear('10000000-0000-4000-8000-000000000002', { claveIdempotencia: 'idem-test-001' }));
    expect(repetida.duplicada).toBe(true);
    expect(repetida.entrega.datos.id).toBe(primera.entrega.datos.id);
    await expect(repo.buscar(primera.entrega.datos.id, ['3'])).resolves.toBeNull();
    await expect(repo.buscar(primera.entrega.datos.id, ['2'])).resolves.toMatchObject({ datos: { sedeId: '2' } });
    await expect(repo.buscar(primera.entrega.datos.id, null)).resolves.toMatchObject({ datos: { id: primera.entrega.datos.id } });
    await expect(repo.registrar(crear('10000000-0000-4000-8000-000000000003', {
      simulacroId: 'simulacro-publicado', claveIdempotencia: 'idem-pub-001',
    }))).rejects.toMatchObject<Partial<ErrorBancoPreguntas>>({ tipo: 'conflicto' });
    await expect(repo.registrar(crear('10000000-0000-4000-8000-000000000004', {
      simulacroId: 'simulacro-otra-sede', claveIdempotencia: 'idem-sede-001',
    }))).rejects.toMatchObject<Partial<ErrorBancoPreguntas>>({ tipo: 'acceso' });
    const { rows } = await cliente.query('SELECT count(*)::int AS total FROM entregas_administrativas_pdf');
    expect(rows[0].total).toBe(1);
  } finally {
    await cliente.query(`DROP SCHEMA IF EXISTS ${esquema} CASCADE`);
    await cliente.end();
  }
});
