import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { Client } from 'pg';
import { PostgresProgramacionSimulacro } from './postgres-programacion-simulacro';

const url = process.env.USUARIOS_TEST_DATABASE_URL;
if (url && decodeURIComponent(new URL(url).pathname.slice(1)) !== 'evalua_net_test') {
  throw new Error('La integración de programación solo puede usar la base aislada evalua_net_test.');
}
const postgres = url ? it : it.skip;

postgres('CA-RE09 valida sede, revisión y congelamiento en PostgreSQL aislado', async () => {
  const cliente = new Client({ connectionString: url });
  const esquema = 'banco_programacion_' + randomUUID().replace(/-/g, '');
  await cliente.connect();
  try {
    await cliente.query('BEGIN');
    await cliente.query(`CREATE SCHEMA ${esquema}`);
    await cliente.query(`SET LOCAL search_path TO ${esquema}`);
    await cliente.query(`
      CREATE TABLE sedes (id integer PRIMARY KEY);
      CREATE TABLE configuraciones_simulacro (
        id text PRIMARY KEY, nombre text NOT NULL, duracion_minutos integer NOT NULL, preguntas jsonb NOT NULL,
        sede_id integer REFERENCES sedes(id)
      );
      CREATE TABLE versiones_simulacro (
        id text PRIMARY KEY REFERENCES configuraciones_simulacro(id), nombre text NOT NULL,
        duracion_minutos integer NOT NULL, preguntas jsonb NOT NULL
      );
      INSERT INTO sedes VALUES (7), (8);
      INSERT INTO configuraciones_simulacro (id,nombre,duracion_minutos,preguntas,sede_id) VALUES
        ('simulacro-valido','Simulacro sintético',30,'["pregunta-valida"]',7),
        ('simulacro-pendiente','Simulacro pendiente',30,'["pregunta-pendiente"]',7),
        ('simulacro-otra-sede','Simulacro de sede',30,'["pregunta-valida"]',7),
        ('simulacro-congelado','Simulacro congelado',30,'["pregunta-valida"]',7);
    `);
    await cliente.query(await readFile(path.resolve(process.cwd(), 'migraciones/035_programacion_simulacros_por_sede.sql'), 'utf8'));
    await cliente.query('UPDATE configuraciones_simulacro SET sede_id = 7');
    await cliente.query(`
      CREATE TABLE seleccion_preguntas_simulacro (
        simulacro_id text NOT NULL, sede_id integer NOT NULL, pregunta_id text NOT NULL, numero_version integer NOT NULL
      );
      CREATE TABLE preguntas_banco (id text PRIMARY KEY, sede_id integer NOT NULL, habilitada boolean NOT NULL);
      CREATE TABLE versiones_pregunta_banco (
        pregunta_id text NOT NULL, numero_version integer NOT NULL, sede_id integer NOT NULL, estado text NOT NULL
      );
      INSERT INTO preguntas_banco VALUES ('pregunta-valida',7,true), ('pregunta-pendiente',7,true);
      INSERT INTO versiones_pregunta_banco VALUES
        ('pregunta-valida',1,7,'VALIDADA'), ('pregunta-pendiente',1,7,'PENDIENTE_REVISION');
      INSERT INTO seleccion_preguntas_simulacro VALUES
        ('simulacro-valido',7,'pregunta-valida',1), ('simulacro-pendiente',7,'pregunta-pendiente',1),
        ('simulacro-otra-sede',7,'pregunta-valida',1), ('simulacro-congelado',7,'pregunta-valida',1);
      INSERT INTO versiones_simulacro (id,nombre,duracion_minutos,preguntas)
        VALUES ('simulacro-congelado','Simulacro congelado',30,'["pregunta-valida"]');
    `);

    const migracion = new PostgresProgramacionSimulacro(cliente);
    const inicio = new Date(Date.now() + 60 * 60 * 1000);
    const fin = new Date(inicio.getTime() + 60 * 60 * 1000);
    await expect(migracion.programar({ simulacroId: 'simulacro-valido', sedeId: '7', inicioProgramado: inicio, finProgramado: fin }))
      .resolves.toBe('actualizado');
    await expect(cliente.query(`SELECT sede_id, inicio_programado, fin_programado
      FROM configuraciones_simulacro WHERE id = 'simulacro-valido'`)).resolves.toMatchObject({ rows: [
      { sede_id: 7, inicio_programado: inicio, fin_programado: fin },
    ] });
    await expect(migracion.programar({ simulacroId: 'simulacro-pendiente', sedeId: '7', inicioProgramado: inicio, finProgramado: fin }))
      .resolves.toBe('conflicto');
    await expect(migracion.programar({ simulacroId: 'simulacro-otra-sede', sedeId: '8', inicioProgramado: inicio, finProgramado: fin }))
      .resolves.toBe('conflicto');
    await expect(migracion.programar({ simulacroId: 'simulacro-congelado', sedeId: '7', inicioProgramado: inicio, finProgramado: fin }))
      .resolves.toBe('conflicto');
    await expect(migracion.programar({ simulacroId: 'inexistente', sedeId: '7', inicioProgramado: inicio, finProgramado: fin }))
      .resolves.toBe('no-encontrado');
  } finally {
    await cliente.query('ROLLBACK');
    await cliente.end();
  }
});
