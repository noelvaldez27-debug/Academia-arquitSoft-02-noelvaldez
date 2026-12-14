// Harness hijo para probar el bucle real de reconexión sin importar servicios Compose.
const { Pool } = require('pg');
const { randomUUID } = require('node:crypto');
const { PostgresSeleccionSimulacroRepository } = require('../src/modules/banco-preguntas/infraestructura/postgres-seleccion-simulacro.repository');
const { EntregaPreguntasWorker } = require('../src/modules/banco-preguntas/infraestructura/entrega-preguntas.worker');
const { ServicioIASimulado } = require('../src/compartido/infraestructura/servicio-ia-simulado');

const pool = new Pool({ connectionString: process.env.USUARIOS_TEST_DATABASE_URL,
  options: `-c search_path=${process.env.BANCO54_SCHEMA}` });
let liberarPublicacion;
let pausarPrimeraPublicacion = true;
const ia = new ServicioIASimulado({ seleccionarIdentificadores: solicitud => {
  process.send?.({ tipo: 'llamada-ia-simulada', categoria: solicitud.curso });
  return solicitud.candidatas.slice(0, solicitud.cantidad).map(candidata => candidata.referencia);
} });
const seleccion = new PostgresSeleccionSimulacroRepository(pool, randomUUID, ia);
const publicarPendiente = seleccion.publicarPendiente.bind(seleccion);
seleccion.publicarPendiente = async canal => {
  if (pausarPrimeraPublicacion) {
    pausarPrimeraPublicacion = false;
    process.send?.({ tipo: 'publicador-listo' });
    await new Promise(resolve => { liberarPublicacion = resolve; });
  }
  try { await publicarPendiente(canal); }
  catch (error) {
    process.send?.({ tipo: 'publicacion-interrumpida', clase: error?.constructor?.name ?? 'Error' });
    throw error;
  }
};
process.on('message', mensaje => {
  if (mensaje?.tipo === 'continuar-publicacion') liberarPublicacion?.();
});
const worker = new EntregaPreguntasWorker(pool, { publicarPendiente: async () => {} }, {},
  undefined, undefined, undefined, undefined, seleccion);
worker.ejecutar().catch(async () => { await pool.end(); process.exitCode = 1; });
