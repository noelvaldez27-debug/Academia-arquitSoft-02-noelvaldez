import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { Client, Pool } from 'pg';
import { PostgresCierreSimulacro } from './postgres-cierre-simulacro';

const url = process.env.USUARIOS_TEST_DATABASE_URL;
const destino = (() => { try { return new URL(url ?? ''); } catch { return null; } })();
const aislada = destino?.pathname.replace(/^\//, '') === 'evalua_net_test' &&
  ['localhost', '127.0.0.1', '::1', 'postgres', 'evalua-postgres-test'].includes(destino.hostname);
const prueba = url && aislada ? it : it.skip;

prueba('CA-RE11 migra ausencias y cierra solo tras el fin y la calificación de intentos, sin registros ficticios', async () => {
  jest.setTimeout(20_000);
  const admin = new Client({ connectionString: url });
  const schema = `cierre_solucionario_${randomUUID().replace(/-/g, '')}`;
  let pool: Pool | undefined;
  await admin.connect();
  try {
    await admin.query(`CREATE SCHEMA ${schema}`);
    await admin.query(`SET search_path TO ${schema}`);
    await admin.query(`CREATE TABLE configuraciones_simulacro(id text PRIMARY KEY,fin_programado timestamptz NOT NULL);
      CREATE TABLE padrones_simulacro_rendicion(simulacro_id text PRIMARY KEY);
      CREATE TABLE habilitados_simulacro_rendicion(simulacro_id text NOT NULL,postulante_id text NOT NULL,
        sede_id text NOT NULL,carrera text NOT NULL,condicion text,PRIMARY KEY(simulacro_id,postulante_id));
      CREATE TABLE cierres_simulacro_rendicion(simulacro_id text PRIMARY KEY,administrador_id text NOT NULL,
        solicitado_en timestamptz NOT NULL DEFAULT clock_timestamp(),cerrado_en timestamptz);
      CREATE TABLE examenes_rendicion(id text PRIMARY KEY,postulante_id text NOT NULL,simulacro_id text NOT NULL,
        cierre timestamptz);
      CREATE TABLE resultados_examen(examen_id text PRIMARY KEY);`);
    const migracion = await readFile(path.resolve(process.cwd(), 'migraciones/051_ausencia_cierre_simulacro.sql'), 'utf8');
    await admin.query(migracion);
    await admin.query(`INSERT INTO configuraciones_simulacro VALUES
      ('valido',now()-interval '1 minute'),('activo',now()-interval '1 minute'),
      ('pendiente-nota',now()-interval '1 minute'),('futuro',now()+interval '1 hour'),
      ('automatico',now()-interval '1 minute');
      INSERT INTO padrones_simulacro_rendicion SELECT id FROM configuraciones_simulacro;
      INSERT INTO habilitados_simulacro_rendicion(simulacro_id,postulante_id,sede_id,carrera)
        VALUES ('valido','ausente','1','MEDICINA'),('valido','participante','1','MEDICINA'),
        ('activo','ausente-activo','1','MEDICINA'),('activo','en-curso','1','MEDICINA'),
        ('pendiente-nota','ausente-nota','1','MEDICINA'),('pendiente-nota','sin-nota','1','MEDICINA'),
        ('futuro','ausente-futuro','1','MEDICINA'),('automatico','ausente-auto','1','MEDICINA');
      INSERT INTO cierres_simulacro_rendicion(simulacro_id,administrador_id)
        VALUES ('valido','admin'),('activo','admin'),('pendiente-nota','admin'),('futuro','admin');
      INSERT INTO examenes_rendicion VALUES ('ev','participante','valido',now()),
        ('ea','en-curso','activo',NULL),('en','sin-nota','pendiente-nota',now());
      INSERT INTO resultados_examen VALUES ('ev');`);
    await admin.query('COMMIT');
    pool = new Pool({ connectionString: url, options: `-c search_path=${schema}` });
    const repo = new PostgresCierreSimulacro(pool, pool);
    await expect(repo.completar('valido')).resolves.toBe(true);
    await expect(repo.completar('valido')).resolves.toBe(false);
    await expect(repo.completar('activo')).resolves.toBe(false);
    await expect(repo.completar('pendiente-nota')).resolves.toBe(false);
    await expect(repo.completar('futuro')).resolves.toBe(false);
    const { rows: ausentes } = await pool.query(`SELECT simulacro_id AS simulacro,postulante_id AS postulante,ausente_en
      FROM habilitados_simulacro_rendicion WHERE ausente_en IS NOT NULL ORDER BY simulacro_id`);
    expect(ausentes).toMatchObject([{ simulacro: 'valido', postulante: 'ausente' }]);
    expect(ausentes[0].ausente_en).toBeInstanceOf(Date);
    const { rows: estado } = await pool.query(`SELECT c.simulacro_id,c.cerrado_en IS NOT NULL AS cerrado
      FROM cierres_simulacro_rendicion c ORDER BY c.simulacro_id`);
    expect(estado).toEqual(expect.arrayContaining([
      { simulacro_id: 'valido', cerrado: true }, { simulacro_id: 'activo', cerrado: false },
      { simulacro_id: 'pendiente-nota', cerrado: false }, { simulacro_id: 'futuro', cerrado: false },
    ]));
    await repo.registrarCierresVencidos();
    await expect(repo.consultar('automatico')).resolves.toMatchObject({ administradorId: 'SISTEMA', cerradoEn: null });
    await expect(repo.completar('automatico')).resolves.toBe(true);
    const { rows: cuentas } = await pool.query(`SELECT
      (SELECT count(*)::int FROM examenes_rendicion WHERE simulacro_id IN ('valido','automatico')) AS intentos,
      (SELECT count(*)::int FROM resultados_examen WHERE examen_id='ev') AS resultados`);
    expect(cuentas[0]).toEqual({ intentos: 1, resultados: 1 });
  } finally {
    await pool?.end();
    try { await admin.query('ROLLBACK'); } catch { /* setup ya confirmado */ }
    try { await admin.query(`DROP SCHEMA IF EXISTS ${schema} CASCADE`); }
    finally { await admin.end(); }
  }
}, 20_000);
