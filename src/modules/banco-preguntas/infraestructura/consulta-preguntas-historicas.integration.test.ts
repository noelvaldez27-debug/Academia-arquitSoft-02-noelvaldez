import { randomUUID } from 'node:crypto';
import { Client } from 'pg';
import { crearConsultaPreguntasHistoricas } from './postgres-version-simulacro';

const url = process.env.USUARIOS_TEST_DATABASE_URL;
if (url && new URL(url).pathname.replace(/^\//, '') !== 'evalua_net_test') {
  throw new Error('La integración de snapshots históricos solo admite evalua_net_test.');
}
const pruebaPostgres = url ? it : it.skip;

pruebaPostgres('CA-AE09 lee el snapshot publicado con proyección segura y sin consultar claves', async () => {
  const cliente = new Client({ connectionString: url });
  await cliente.connect();
  const esquema = `snapshot_analitica_${randomUUID().replace(/-/g, '')}`;
  try {
    await cliente.query('BEGIN');
    await cliente.query(`CREATE SCHEMA ${esquema}`);
    await cliente.query(`SET LOCAL search_path TO ${esquema}`);
    await cliente.query(`CREATE TABLE versiones_simulacro (id text PRIMARY KEY, preguntas jsonb NOT NULL)`);
    await cliente.query(`INSERT INTO versiones_simulacro VALUES ($1, $2::jsonb)`, ['simulacro-sintetico', JSON.stringify([
      { id: 'pregunta-sintetica', cursoId: 'algebra-sintetica', enunciado: 'Enunciado ficticio',
        alternativas: { A: 'a', B: 'b', C: 'c', D: 'd', E: 'e' }, correcta: 'C',
        tema: { id: 'tema-sintetico', nombre: 'Tema ficticio' }, visuales: [{ referencia: 'privada' }] },
    ])]);

    const consultar = crearConsultaPreguntasHistoricas({ query: cliente.query.bind(cliente) });
    const [pregunta] = await consultar(['simulacro-sintetico']);
    expect(pregunta).toMatchObject({ simulacroId: 'simulacro-sintetico', preguntaId: 'pregunta-sintetica',
      cursoId: 'algebra-sintetica', enunciado: 'Enunciado ficticio',
      tema: { id: 'tema-sintetico', nombre: 'Tema ficticio' } });
    expect(pregunta).not.toHaveProperty('correcta');
    expect(pregunta).not.toHaveProperty('alternativas');
    expect(pregunta).not.toHaveProperty('visuales');
    expect(pregunta.huellaInterna).toMatch(/^[a-f0-9]{64}$/);
  } finally {
    await cliente.query('ROLLBACK');
    await cliente.end();
  }
});
