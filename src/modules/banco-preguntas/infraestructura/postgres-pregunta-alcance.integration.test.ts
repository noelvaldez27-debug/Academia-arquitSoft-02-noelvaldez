import { randomUUID } from 'node:crypto';
import { Client } from 'pg';
import { PostgresPreguntaRepository } from './postgres-pregunta-repository';

const url = process.env.USUARIOS_TEST_DATABASE_URL;
if (url) {
  const destino = new URL(url);
  if (destino.pathname.replace(/^\//, '') !== 'evalua_net_test' ||
      !['localhost', '127.0.0.1', 'postgres'].includes(destino.hostname)) {
    throw new Error('La integración de alcance de preguntas solo admite PostgreSQL aislado evalua_net_test local o de CI.');
  }
}
const pruebaPostgres = url ? it : it.skip;

pruebaPostgres('RF41/CA-BP10 filtra sede antes de buscar, filtrar, contar y paginar preguntas en PostgreSQL aislado', async () => {
  const cliente = new Client({ connectionString: url });
  await cliente.connect();
  const esquema = `preguntas_sede_${randomUUID().replace(/-/g, '')}`;
  try {
    await cliente.query('BEGIN');
    await cliente.query(`CREATE SCHEMA ${esquema}`);
    await cliente.query(`SET LOCAL search_path TO ${esquema}`);
    await cliente.query(`CREATE TABLE preguntas_banco (
      id text PRIMARY KEY, curso_id text NOT NULL, sede_id integer NULL, contenido jsonb NOT NULL,
      habilitada boolean NOT NULL, propuesta_id text NULL
    )`);
    const filas = [
      ['propia-1', '4', { enunciado: 'Pregunta suma uno', temaId: 'aritmetica' }, true],
      ['propia-2', '4', { enunciado: 'Pregunta suma dos', temaId: 'aritmetica' }, true],
      ['otra-sede', '9', { enunciado: 'Pregunta suma ajena', temaId: 'aritmetica' }, true],
      ['legada', null, { enunciado: 'Pregunta suma sin sede', temaId: 'aritmetica' }, true],
      ['propia-deshabilitada', '4', { enunciado: 'Pregunta suma antigua', temaId: 'aritmetica' }, false],
    ] as const;
    for (const [id, sedeId, parcial, habilitada] of filas) {
      await cliente.query(
        `INSERT INTO preguntas_banco(id, curso_id, sede_id, contenido, habilitada, propuesta_id)
         VALUES ($1, 'aritmetica', $2, $3::jsonb, $4, NULL)`,
        [id, sedeId, JSON.stringify({ ...parcial, correcta: 'A', alternativas: { A:'1', B:'2', C:'3', D:'4', E:'5' } }), habilitada],
      );
    }
    const repo = new PostgresPreguntaRepository({ query: cliente.query.bind(cliente) });
    const filtrosSede = { sedeId: '4', pagina: 2, limite: 1, q: 'suma', temaId: 'aritmetica', habilitada: true };
    await expect(repo.listar('aritmetica', filtrosSede)).resolves.toMatchObject({
      datos: [expect.objectContaining({ id: 'propia-2', sedeId: '4' })], pagina: 2, limite: 1, total: 2, hayMas: false,
    });
    await expect(repo.listar('aritmetica', { ...filtrosSede, pagina: 1 })).resolves.toMatchObject({
      datos: [expect.objectContaining({ id: 'propia-1', sedeId: '4' })], pagina: 1, limite: 1, total: 2, hayMas: true,
    });
    await expect(repo.listar('aritmetica', { pagina: 1, limite: 20, q: 'suma' })).resolves.toMatchObject({
      total: 5, datos: expect.arrayContaining([
        expect.objectContaining({ id: 'otra-sede' }), expect.objectContaining({ id: 'legada', sedeId: null }),
      ]),
    });
  } finally {
    await cliente.query('ROLLBACK');
    await cliente.end();
  }
});
