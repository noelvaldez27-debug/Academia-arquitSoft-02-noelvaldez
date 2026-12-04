import { crearConexionRabbitMQ, crearPoolPostgres } from './compartido/infraestructura';
import {
  obtenerConfiguracionPostgresDesdeEnv,
  obtenerMaximoPoolDesdeEnv,
} from './compartido/infraestructura/conexion-postgres';
import { crearConsultaClavesCongeladas } from './modules/banco-preguntas';
import { crearConsultaExamenesFinalizados } from './modules/rendicion-examen';
import { iniciarWorkerResultados } from './modules/resultados';

const pool = crearPoolPostgres({
  ...obtenerConfiguracionPostgresDesdeEnv(),
  max: obtenerMaximoPoolDesdeEnv('DB_POOL_MAX_WORKER'),
});
void iniciarWorkerResultados(pool, crearConsultaExamenesFinalizados(pool), crearConsultaClavesCongeladas(pool), crearConexionRabbitMQ);
