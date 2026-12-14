import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { Client } from 'pg';
import { Usuario } from '../dominio/usuario';
import { PostgresUsuarioRepository } from './postgres-usuario-repository';

const url = process.env.USUARIOS_TEST_DATABASE_URL;
const baseAislada = (() => {
  try {
    const parsed = new URL(url ?? '');
    return parsed.pathname.replace(/^\//, '') === 'evalua_net_test' &&
      ['localhost', '127.0.0.1', '::1'].includes(parsed.hostname);
  }
  catch { return false; }
})();
const pruebaPostgres = url && baseAislada ? it : it.skip;

pruebaPostgres('actualiza estado con tipos PostgreSQL reales y revoca sesión una sola vez mediante trigger', async () => {
  const cliente = new Client({ connectionString: url });
  const schema = 'usuario_update_test_' + randomUUID().replace(/-/g, '');
  await cliente.connect();
  try {
    await cliente.query(`CREATE SCHEMA "${schema}"`);
    await cliente.query(`SET search_path TO "${schema}"`);
    await cliente.query('CREATE TABLE sedes (id integer PRIMARY KEY, nombre varchar(100) NOT NULL)');
    await cliente.query("INSERT INTO sedes VALUES (2, 'Sede sintética')");
    for (const archivo of ['002_crear_tabla_usuarios.sql', '017_versionar_sesiones_de_usuarios.sql']) {
      await cliente.query(readFileSync(resolve(process.cwd(), 'migraciones', archivo), 'utf8'));
    }
    await cliente.query(`
      ALTER TABLE usuarios
        ADD COLUMN condicion text,
        ADD COLUMN curso_principal_id text,
        ADD COLUMN password_provisional_hasta timestamptz,
        ADD COLUMN password_cambio_obligatorio boolean NOT NULL DEFAULT false,
        ADD COLUMN password_cambio_motivo text;
      INSERT INTO usuarios (nombre, correo, password_hash, rol, activo, sede_id,
        alcance_administrador, password_provisional_hasta, password_cambio_obligatorio,
        password_cambio_motivo)
      VALUES ('Admin Sintético', 'admin@sintetico.invalid', 'hash-sintetico',
        'ADMINISTRADOR', true, 2, 'SEDE', now() + interval '1 hour', true,
        'RESTABLECIMIENTO_ADMINISTRATIVO');
    `);

    const repo = new PostgresUsuarioRepository(cliente as never);
    const inicial = await repo.buscarPorId('1');
    expect(inicial).not.toBeNull();
    const hashOriginal = inicial!.passwordHash;
    const venceOriginal = inicial!.passwordProvisionalHasta;
    inicial!.desactivar();
    await repo.actualizar(inicial!);

    const desactivado = await repo.buscarParaAutenticacion('1');
    expect(desactivado).toMatchObject({ activo: false, versionSesion: 1 });
    expect(desactivado!.versionSesion).not.toBe(inicial!.versionSesion);
    const filaDesactivada = await cliente.query(
      'SELECT password_hash, password_provisional_hasta, password_cambio_obligatorio FROM usuarios WHERE id = 1',
    );
    expect(filaDesactivada.rows[0]).toEqual({
      password_hash: hashOriginal,
      password_provisional_hasta: venceOriginal,
      password_cambio_obligatorio: true,
    });

    const entidadDesactivada = await repo.buscarPorId('1');
    entidadDesactivada!.reactivar();
    await repo.actualizar(entidadDesactivada!);
    await expect(repo.buscarParaAutenticacion('1')).resolves.toMatchObject({ activo: true, versionSesion: 2 });

    await repo.actualizar((await repo.buscarPorId('1'))!);
    await expect(repo.buscarParaAutenticacion('1')).resolves.toMatchObject({ activo: true, versionSesion: 2 });
    const hashFinal = await cliente.query('SELECT password_hash FROM usuarios WHERE id = 1');
    expect(hashFinal.rows[0].password_hash).toBe(hashOriginal);
  } finally {
    await cliente.query(`DROP SCHEMA IF EXISTS "${schema}" CASCADE`);
    await cliente.end();
  }
});
