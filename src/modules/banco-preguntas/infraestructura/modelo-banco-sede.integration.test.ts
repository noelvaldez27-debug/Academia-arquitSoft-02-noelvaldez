import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { Client } from 'pg';

const url = process.env.USUARIOS_TEST_DATABASE_URL;
if (url && new URL(url).pathname.replace(/^\//, '') !== 'evalua_net_test') {
  throw new Error('La integración Banco solo admite la base aislada evalua_net_test.');
}
const pruebaPostgres = url ? it : it.skip;

async function debeRechazar(cliente: Client, sql: string, criterio: { code: string } | RegExp) {
  await cliente.query('SAVEPOINT validar_restriccion');
  const consulta = cliente.query(sql);
  if ('code' in criterio) {
    await expect(consulta).rejects.toMatchObject(criterio);
  } else {
    await expect(consulta).rejects.toThrow(criterio);
  }
  await cliente.query('ROLLBACK TO SAVEPOINT validar_restriccion');
  await cliente.query('RELEASE SAVEPOINT validar_restriccion');
}

pruebaPostgres('migración de Banco conserva legados sin sede y restringe versión, duplicados, alcance y publicación', async () => {
  const cliente = new Client({ connectionString: url });
  await cliente.connect();
  const esquema = `banco_sede_${randomUUID().replace(/-/g, '')}`;
  try {
    await cliente.query('BEGIN');
    await cliente.query(`CREATE SCHEMA ${esquema}`);
    await cliente.query(`SET LOCAL search_path TO ${esquema}`);
    await cliente.query(`
      CREATE TABLE sedes (id integer PRIMARY KEY, nombre text NOT NULL UNIQUE);
      CREATE TABLE cursos_banco (id text PRIMARY KEY, nombre text NOT NULL);
      CREATE TABLE propuestas_banco (id text PRIMARY KEY);
      CREATE TABLE preguntas_banco (
        id text PRIMARY KEY, curso_id text NOT NULL REFERENCES cursos_banco(id),
        contenido jsonb NOT NULL, habilitada boolean NOT NULL,
        propuesta_id text UNIQUE REFERENCES propuestas_banco(id)
      );
      CREATE TABLE configuraciones_simulacro (
        id text PRIMARY KEY, nombre text NOT NULL, duracion_minutos integer NOT NULL,
        preguntas jsonb NOT NULL
      );
      CREATE TABLE versiones_simulacro (
        id text PRIMARY KEY REFERENCES configuraciones_simulacro(id), nombre text NOT NULL,
        duracion_minutos integer NOT NULL, preguntas jsonb NOT NULL
      );
      INSERT INTO cursos_banco VALUES ('curso-sintetico', 'Curso sintético');
      INSERT INTO preguntas_banco VALUES
        ('pregunta-legada', 'curso-sintetico', '{"enunciado":"Enunciado legado","correcta":"B"}', true, null);
      INSERT INTO configuraciones_simulacro VALUES
        ('simulacro-legado', 'Simulacro legado', 30, '["pregunta-legada"]');
      INSERT INTO versiones_simulacro VALUES
        ('simulacro-legado', 'Simulacro legado', 30, '[{"id":"pregunta-legada"}]');
    `);

    const sql = await readFile(path.resolve(process.cwd(), 'migraciones/029_banco_preguntas_por_sede.sql'), 'utf8');
    await cliente.query(sql);
    await cliente.query(`
      INSERT INTO sedes VALUES (1, 'Hana'), (2, 'Urin');
      INSERT INTO configuraciones_simulacro (id,nombre,duracion_minutos,preguntas,sede_id)
      VALUES ('simulacro-hana','Simulacro Hana',30,'[]',1);
      INSERT INTO entregas_preguntas
        (id,sede_id,curso_id,simulacro_id,docente_id,archivo,mime,clave_idempotencia,estado)
      VALUES ('entrega-entre-migraciones',1,'curso-sintetico','simulacro-hana','docente-sintetico',
        'entregas/sintetica.pdf','application/pdf','clave-entre-migraciones','RECIBIDA');
    `);
    const outbox = await readFile(path.resolve(process.cwd(), 'migraciones/030_outbox_entregas_preguntas.sql'), 'utf8');
    await cliente.query(outbox);
    const congelamiento = await readFile(path.resolve(process.cwd(), 'migraciones/031_congelar_seleccion_simulacro.sql'), 'utf8');
    await cliente.query(congelamiento);
    const textoExtraido = await readFile(path.resolve(process.cwd(), 'migraciones/032_texto_extraido_entrega_preguntas.sql'), 'utf8');
    await cliente.query(textoExtraido);

    const legada = await cliente.query(`
      SELECT p.sede_id, v.sede_id AS version_sede, v.estado, v.contenido
      FROM preguntas_banco p JOIN versiones_pregunta_banco v ON v.pregunta_id = p.id
      WHERE p.id = 'pregunta-legada'
    `);
    expect(legada.rows[0]).toMatchObject({
      sede_id: null, version_sede: null, estado: 'LEGADO_NO_CLASIFICADO',
      contenido: { enunciado: 'Enunciado legado', correcta: 'B' },
    });
    await expect(cliente.query("SELECT nombre, preguntas, sede_id FROM configuraciones_simulacro WHERE id='simulacro-legado'"))
      .resolves.toMatchObject({ rows: [{ nombre: 'Simulacro legado', preguntas: ['pregunta-legada'], sede_id: null }] });
    await expect(cliente.query("SELECT preguntas FROM versiones_simulacro WHERE id='simulacro-legado'"))
      .resolves.toMatchObject({ rows: [{ preguntas: [{ id: 'pregunta-legada' }] }] });
    await expect(cliente.query("SELECT publicado, intentos FROM envios_entregas_preguntas WHERE entrega_id='entrega-entre-migraciones'"))
      .resolves.toMatchObject({ rows: [{ publicado: false, intentos: 0 }] });
    await expect(cliente.query("SELECT huella_sha256 FROM entregas_preguntas WHERE id='entrega-entre-migraciones'"))
      .resolves.toMatchObject({ rows: [{ huella_sha256: null }] });

    await cliente.query("INSERT INTO configuraciones_simulacro (id,nombre,duracion_minutos,preguntas,sede_id) VALUES ('simulacro-urin','Simulacro Urin',30,'[]',2)");
    await cliente.query("INSERT INTO cantidades_curso_simulacro VALUES ('simulacro-hana','curso-sintetico',1),('simulacro-urin','curso-sintetico',1)");
    await cliente.query(`
      INSERT INTO preguntas_banco (id,curso_id,contenido,habilitada,propuesta_id,sede_id)
      VALUES ('pregunta-hana','curso-sintetico','{"enunciado":"Pregunta sintética","correcta":"A"}',true,null,1),
             ('pregunta-urin','curso-sintetico','{"enunciado":"Otra pregunta sintética","correcta":"C"}',true,null,2)
    `);
    await cliente.query(`
      INSERT INTO versiones_pregunta_banco
        (pregunta_id,numero_version,sede_id,contenido,estado,autor_docente_id,validada_por,validada_en)
      SELECT id,1,sede_id,contenido,'VALIDADA','docente-sintetico','docente-sintetico',CURRENT_TIMESTAMP
      FROM preguntas_banco WHERE id IN ('pregunta-hana','pregunta-urin')
    `);
    await cliente.query("INSERT INTO seleccion_preguntas_simulacro VALUES ('simulacro-hana',1,'curso-sintetico','pregunta-hana',1,1)");

    await debeRechazar(cliente, "INSERT INTO seleccion_preguntas_simulacro VALUES ('simulacro-hana',1,'curso-sintetico','pregunta-hana',1,2)", { code: '23505' });
    await debeRechazar(cliente, "INSERT INTO seleccion_preguntas_simulacro VALUES ('simulacro-hana',1,'curso-sintetico','pregunta-urin',1,2)", { code: '23503' });
    await debeRechazar(cliente, "UPDATE versiones_pregunta_banco SET contenido='{}' WHERE pregunta_id='pregunta-hana' AND numero_version=1", /inmutable/);
    await debeRechazar(cliente, "DELETE FROM versiones_pregunta_banco WHERE pregunta_id='pregunta-hana' AND numero_version=1", /eliminar versiones históricas/);

    await cliente.query("INSERT INTO versiones_simulacro VALUES ('simulacro-hana','Simulacro Hana',30,'[]')");
    await debeRechazar(cliente, "DELETE FROM seleccion_preguntas_simulacro WHERE simulacro_id='simulacro-hana' AND pregunta_id='pregunta-hana'", /congelada/);
  } finally {
    await cliente.query('ROLLBACK');
    await cliente.end();
  }
});
