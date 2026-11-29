import { Client, type Pool } from 'pg';
import { PostgresCiclosAcademicos } from './postgres-ciclos-academicos';

const urlPruebas = process.env.USUARIOS_TEST_DATABASE_URL;
const pruebaPostgres = urlPruebas ? it : it.skip;
const cicloId = '11111111-1111-4111-8111-111111111111';

pruebaPostgres('CA-U23 consulta agregados de ciclo, sede y carrera con historial sin duplicados en PostgreSQL', async () => {
  const cliente = new Client({ connectionString: urlPruebas });
  await cliente.connect();
  let transaccionAbierta = false;
  try {
    await cliente.query('BEGIN');
    transaccionAbierta = true;
    await cliente.query(`
      CREATE TEMP TABLE sedes (id integer PRIMARY KEY, nombre text NOT NULL) ON COMMIT DROP;
      CREATE TEMP TABLE usuarios (
        id integer PRIMARY KEY, rol text NOT NULL, activo boolean NOT NULL,
        sede_id integer NOT NULL, carrera text NOT NULL
      ) ON COMMIT DROP;
      CREATE TEMP TABLE ciclos_academicos (
        id uuid PRIMARY KEY, nombre text NOT NULL, inicia_el date NOT NULL,
        termina_el date NOT NULL, cerrado_en timestamptz
      ) ON COMMIT DROP;
      CREATE TEMP TABLE postulantes_ciclo (
        postulante_id integer NOT NULL, ciclo_id uuid NOT NULL,
        vinculado_en timestamptz NOT NULL, desvinculado_en timestamptz,
        PRIMARY KEY (postulante_id, ciclo_id)
      ) ON COMMIT DROP;
      CREATE TEMP TABLE auditoria_postulantes (
        id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY, postulante_id integer NOT NULL,
        operacion text NOT NULL, creada_en timestamptz NOT NULL
      ) ON COMMIT DROP;
      INSERT INTO sedes VALUES (1, 'Hana'), (2, 'Urin'), (3, 'Central');
      INSERT INTO ciclos_academicos VALUES
        ('${cicloId}', 'Ciclo sintético', '2026-01-01', '2026-06-30', NULL),
        ('22222222-2222-4222-8222-222222222222', 'Otro ciclo sintético', '2026-07-01', '2026-12-31', NULL);
      INSERT INTO usuarios VALUES
        (101, 'POSTULANTE', true, 1, 'MEDICINA'),
        (102, 'POSTULANTE', false, 2, 'medicina'),
        (103, 'POSTULANTE', false, 1, 'DERECHO'),
        (104, 'POSTULANTE', true, 3, 'MEDICINA');
      INSERT INTO postulantes_ciclo VALUES
        (101, '${cicloId}', '2026-01-01T00:00:00Z', NULL),
        (102, '${cicloId}', '2026-01-02T00:00:00Z', '2026-01-10T00:00:00Z'),
        (103, '${cicloId}', '2026-01-03T00:00:00Z', '2026-01-20T00:00:00Z'),
        (104, '22222222-2222-4222-8222-222222222222', '2026-07-01T00:00:00Z', NULL);
      INSERT INTO auditoria_postulantes (postulante_id, operacion, creada_en) VALUES
        (102, 'ARCHIVADO', '2026-01-10T00:00:00Z'),
        (102, 'ARCHIVADO', '2026-01-10T00:00:00Z'),
        (103, 'ARCHIVADO', '2026-01-21T00:00:00Z');
    `);

    const repo = new PostgresCiclosAcademicos({ query: cliente.query.bind(cliente) } as unknown as Pick<Pool, 'query'>);
    const global = await repo.consultar(cicloId);
    expect(global).toMatchObject({
      matricula: { total: 3, activos: 1, archivados: 1 },
      porSede: [
        { sedeId: '1', sedeNombre: 'Hana', total: 2, activos: 1, archivados: 0 },
        { sedeId: '2', sedeNombre: 'Urin', total: 1, activos: 0, archivados: 1 },
      ],
      porCarrera: [
        { carrera: 'DERECHO', total: 1, activos: 0, archivados: 0 },
        { carrera: 'MEDICINA', total: 2, activos: 1, archivados: 1 },
      ],
    });
    await expect(repo.consultar(cicloId, '1')).resolves.toMatchObject({
      matricula: { total: 2, activos: 1, archivados: 0 },
      porSede: [{ sedeId: '1', sedeNombre: 'Hana', total: 2, activos: 1, archivados: 0 }],
    });
    await expect(repo.consultar(cicloId, '2')).resolves.toMatchObject({
      matricula: { total: 1, activos: 0, archivados: 1 },
      porCarrera: [{ carrera: 'MEDICINA', total: 1, activos: 0, archivados: 1 }],
    });
  } finally {
    if (transaccionAbierta) await cliente.query('ROLLBACK');
    await cliente.end();
  }
});
