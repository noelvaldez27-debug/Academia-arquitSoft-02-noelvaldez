import { Client, type Pool } from 'pg';
import { PostgresOpcionesEstudiantes } from './postgres-opciones-estudiantes';

const urlPruebas = process.env.USUARIOS_TEST_DATABASE_URL;
const pruebaPostgres = urlPruebas ? it : it.skip;

pruebaPostgres('reproduce el ORDER BY inválido y consulta opciones globales y por sede en PostgreSQL', async () => {
  const cliente = new Client({ connectionString: urlPruebas });
  await cliente.connect();
  let transaccionAbierta = false;
  try {
    await cliente.query('BEGIN');
    transaccionAbierta = true;
    await cliente.query(`
      CREATE TEMP TABLE usuarios (
        id integer PRIMARY KEY,
        rol varchar(50) NOT NULL,
        sede_id integer,
        carrera varchar(100)
      ) ON COMMIT DROP;
      CREATE TEMP TABLE ciclos_academicos (
        id uuid PRIMARY KEY,
        nombre text NOT NULL
      ) ON COMMIT DROP;
      CREATE TEMP TABLE postulantes_ciclo (
        postulante_id integer NOT NULL REFERENCES usuarios(id),
        ciclo_id uuid NOT NULL REFERENCES ciclos_academicos(id),
        PRIMARY KEY (postulante_id, ciclo_id)
      ) ON COMMIT DROP;
      INSERT INTO usuarios (id, rol, sede_id, carrera) VALUES
        (11, 'POSTULANTE', 1, ' medicina '),
        (22, 'POSTULANTE', 2, 'derecho'),
        (33, 'ADMINISTRADOR', NULL, 'IGNORAR');
      INSERT INTO ciclos_academicos (id, nombre) VALUES
        ('00000000-0000-4000-8000-000000000001', 'Ciclo A'),
        ('00000000-0000-4000-8000-000000000002', 'Ciclo B');
      INSERT INTO postulantes_ciclo (postulante_id, ciclo_id) VALUES
        (11, '00000000-0000-4000-8000-000000000001'),
        (22, '00000000-0000-4000-8000-000000000002');
    `);

    await cliente.query('SAVEPOINT sql_anterior');
    await expect(cliente.query(`
      SELECT DISTINCT ca.id::text AS id, ca.nombre FROM ciclos_academicos ca
      JOIN postulantes_ciclo pc ON pc.ciclo_id = ca.id
      JOIN usuarios u ON u.id = pc.postulante_id
      WHERE u.rol = 'POSTULANTE'
      ORDER BY ca.nombre, ca.id
    `)).rejects.toMatchObject({ code: '42P10' });
    await cliente.query('ROLLBACK TO SAVEPOINT sql_anterior');

    const repositorio = new PostgresOpcionesEstudiantes({
      query: cliente.query.bind(cliente),
    } as unknown as Pick<Pool, 'query'>);
    await expect(repositorio.listar()).resolves.toEqual({
      carreras: ['DERECHO', 'MEDICINA'],
      ciclos: [
        { id: '00000000-0000-4000-8000-000000000001', nombre: 'Ciclo A' },
        { id: '00000000-0000-4000-8000-000000000002', nombre: 'Ciclo B' },
      ],
    });
    await expect(repositorio.listar('1')).resolves.toEqual({
      carreras: ['MEDICINA'],
      ciclos: [{ id: '00000000-0000-4000-8000-000000000001', nombre: 'Ciclo A' }],
    });
  } finally {
    if (transaccionAbierta) await cliente.query('ROLLBACK');
    await cliente.end();
  }
});
