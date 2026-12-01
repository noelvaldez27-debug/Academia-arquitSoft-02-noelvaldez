import { randomUUID } from 'node:crypto';
import { Client } from 'pg';
import { Usuario } from '../dominio/usuario';
import { PostgresDocenteRepository } from './postgres-docente-repository';

const url = process.env.USUARIOS_TEST_DATABASE_URL;
const pruebaPostgres = url ? it : it.skip;

pruebaPostgres('CA-U26 persiste alcance, vínculo histórico y curso único en esquema PostgreSQL aislado', async () => {
  const cliente = new Client({ connectionString: url });
  await cliente.connect();
  const schema = 'docente_repo_test_' + randomUUID().replace(/-/g, '');
  try {
    await cliente.query('BEGIN');
    await cliente.query(`CREATE SCHEMA ${schema}`);
    await cliente.query(`SET LOCAL search_path TO ${schema}`);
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
    `);
    const repo = new PostgresDocenteRepository(cliente as never);
    const cuenta = Usuario.crearDocente({ nombre: 'Docente Sintético', dni: '70000011',
      correo: '70000011@example.test', passwordHash: 'hash-sintetico', cursoPrincipalId: 'algebra' });
    const docente = await repo.registrarNuevo(cuenta, ['2', '3']);

    await expect(repo.consultarAlcance(docente.id!)).resolves.toMatchObject({
      docenteId: docente.id, cursoPrincipalId: 'algebra', activo: true, sedesActivas: ['2', '3'],
    });
    await expect(repo.listarIdsPorCurso('algebra')).resolves.toContain(docente.id);
    await expect(repo.vincularSede(docente.id!, '2')).resolves.toBe('YA_VINCULADO');
    await expect(repo.vincularSedes(docente.id!, ['2', '3'])).resolves.toBe(true);
    const cantidadVinculos = await cliente.query('SELECT count(*)::integer AS total FROM docentes_sedes WHERE docente_id = $1 AND desvinculado_en IS NULL', [docente.id]);
    expect(cantidadVinculos.rows[0].total).toBe(2);
    await expect(repo.vincularSede(docente.id!, '3')).resolves.toBe('YA_VINCULADO');
    await expect(repo.desvincularSede(docente.id!, '2')).resolves.toBe(true);
    await expect(repo.consultarAlcance(docente.id!)).resolves.toMatchObject({ sedesActivas: ['3'] });
    await expect(repo.listarIdsPorCurso('algebra')).resolves.toContain(docente.id);
    await expect(repo.cambiarCursoPrincipal(docente.id!, 'fisica')).resolves.toBe(true);
    await expect(repo.consultarAlcance(docente.id!)).resolves.toMatchObject({
      cursoPrincipalId: 'fisica', sedesActivas: ['3'],
    });

    const duplicado = Usuario.crearDocente({ nombre: 'Otro docente sintético', dni: '70000011',
      correo: 'otro@example.test', passwordHash: 'otro-hash-sintetico', cursoPrincipalId: 'fisica' });
    await expect(repo.registrarNuevo(duplicado, ['3'])).rejects.toMatchObject({ name: 'ErrorConflicto' });
    const historial = await cliente.query('SELECT desvinculado_en FROM docentes_sedes WHERE docente_id = $1 ORDER BY id', [docente.id]);
    expect(historial.rows).toHaveLength(2);
    expect(historial.rows[0].desvinculado_en).toBeInstanceOf(Date);
    expect(historial.rows[1].desvinculado_en).toBeNull();
  } finally {
    await cliente.query('ROLLBACK');
    await cliente.end();
  }
});
