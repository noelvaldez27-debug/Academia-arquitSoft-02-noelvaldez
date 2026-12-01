import { randomUUID } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { Client } from 'pg';
import { Usuario } from '../dominio/usuario';
import { TipoAsignacionDocente } from '../dominio/docente-repository';
import { PostgresDocenteRepository } from './postgres-docente-repository';

const url = process.env.USUARIOS_TEST_DATABASE_URL;
const baseAislada = (() => {
  try { return new URL(url ?? '').pathname.replace(/^\//, '') === 'evalua_net_test'; }
  catch { return false; }
})();
const pruebaPostgres = url && baseAislada ? it : it.skip;

pruebaPostgres('CA-U26 conserva el alcance e historial del docente con asignaciones tipadas', async () => {
  const cliente = new Client({ connectionString: url });
  const schema = 'docente_repo_test_' + randomUUID().replace(/-/g, '');
  await cliente.connect();
  try {
    await cliente.query(`CREATE SCHEMA ${schema}`);
    await cliente.query(`SET search_path TO ${schema}`);
    await cliente.query(`
      CREATE TABLE sedes (id integer PRIMARY KEY, nombre text NOT NULL);
      CREATE TABLE catalogo_oficial_cursos_banco (curso_id text PRIMARY KEY);
      CREATE TABLE usuarios (
        id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
        nombre text NOT NULL, dni text UNIQUE NOT NULL, correo text UNIQUE NOT NULL,
        password_hash text NOT NULL, rol text NOT NULL, activo boolean NOT NULL DEFAULT true,
        sede_id integer, carrera text, alcance_administrador text, condicion text,
        curso_principal_id text REFERENCES catalogo_oficial_cursos_banco(curso_id),
        actualizado_en timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
        CHECK ((rol = 'DOCENTE' AND curso_principal_id IS NOT NULL AND sede_id IS NULL AND carrera IS NULL)
          OR (rol <> 'DOCENTE' AND curso_principal_id IS NULL))
      );
      CREATE TABLE docentes_sedes (
        id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
        docente_id integer NOT NULL REFERENCES usuarios(id),
        sede_id integer NOT NULL REFERENCES sedes(id),
        vinculado_en timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
        desvinculado_en timestamptz
      );
      CREATE UNIQUE INDEX docentes_sedes_vigente ON docentes_sedes (docente_id, sede_id)
        WHERE desvinculado_en IS NULL;
      INSERT INTO sedes VALUES (2, 'Hana'), (3, 'Urin');
      INSERT INTO catalogo_oficial_cursos_banco VALUES ('algebra'), ('fisica');
      INSERT INTO usuarios (nombre, dni, correo, password_hash, rol)
        VALUES ('Admin Sintético', '70000000', 'admin@example.test', 'hash-sintetico', 'ADMINISTRADOR');
    `);
    const rutasMigracion = [resolve(process.cwd(), 'migraciones/028_tipo_asignacion_docente_sede.sql'),
      resolve(process.cwd(), '../migraciones/028_tipo_asignacion_docente_sede.sql')];
    const rutaMigracion = rutasMigracion.find(existsSync);
    if (!rutaMigracion) throw new Error('No se encontró la migración 028 para el esquema de prueba aislado.');
    const migracion = readFileSync(rutaMigracion, 'utf8');
    await cliente.query(migracion);
    const conexion = { query: cliente.query.bind(cliente), connect: async () => ({
      query: cliente.query.bind(cliente), release: () => undefined,
    }) };
    const repo = new PostgresDocenteRepository(conexion as never);
    const cuenta = Usuario.crearDocente({ nombre: 'Docente Sintético', dni: '70000011',
      correo: '70000011@example.test', passwordHash: 'hash-sintetico', cursoPrincipalId: 'algebra' });
    const docente = await repo.registrarNuevo(cuenta, [
      { sedeId: '2', tipoAsignacion: TipoAsignacionDocente.TitularTeoria },
      { sedeId: '3', tipoAsignacion: TipoAsignacionDocente.SeminarioRefuerzo },
    ], '1');

    await expect(repo.consultarAlcance(docente.id!)).resolves.toMatchObject({
      docenteId: docente.id, cursoPrincipalId: 'algebra', activo: true, sedesActivas: ['2', '3'],
    });
    await expect(repo.listarIdsPorCurso('algebra')).resolves.toContain(docente.id);
    await expect(repo.vincularSede(docente.id!, '2', TipoAsignacionDocente.TitularTeoria, '1')).resolves.toBe('YA_VINCULADO');
    await expect(repo.vincularSedes(docente.id!, [
      { sedeId: '2', tipoAsignacion: TipoAsignacionDocente.TitularTeoria },
      { sedeId: '3', tipoAsignacion: TipoAsignacionDocente.SeminarioRefuerzo },
    ], '1')).resolves.toBe(true);
    await expect(repo.vincularSede(docente.id!, '3', TipoAsignacionDocente.TitularTeoria, '1'))
      .rejects.toMatchObject({ name: 'ErrorConflicto' });
    await expect(repo.desvincularSede(docente.id!, '2', '1')).resolves.toBe(true);
    await expect(repo.consultarAlcance(docente.id!)).resolves.toMatchObject({ sedesActivas: ['3'] });
    await expect(repo.cambiarCursoPrincipal(docente.id!, 'fisica')).resolves.toBe(true);

    const duplicado = Usuario.crearDocente({ nombre: 'Otro docente sintético', dni: '70000011',
      correo: 'otro@example.test', passwordHash: 'otro-hash-sintetico', cursoPrincipalId: 'fisica' });
    await expect(repo.registrarNuevo(duplicado, [
      { sedeId: '3', tipoAsignacion: TipoAsignacionDocente.SeminarioRefuerzo },
    ], '1')).rejects.toMatchObject({ name: 'ErrorConflicto' });
    const historial = await cliente.query('SELECT desvinculado_en FROM docentes_sedes WHERE docente_id = $1 ORDER BY id', [docente.id]);
    expect(historial.rows).toHaveLength(2);
    expect(historial.rows[0].desvinculado_en).toBeInstanceOf(Date);
    expect(historial.rows[1].desvinculado_en).toBeNull();
  } finally {
    await cliente.query(`DROP SCHEMA IF EXISTS ${schema} CASCADE`);
    await cliente.end();
  }
});
