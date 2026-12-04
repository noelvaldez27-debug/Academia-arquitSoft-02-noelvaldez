import { randomUUID } from 'node:crypto';
import { crearAlmacenArchivosDesdeEnv } from './compartido/infraestructura/almacen-archivos-postgres';
import {
  crearPoolPostgres,
  obtenerConfiguracionPostgresDesdeEnv,
  obtenerMaximoPoolDesdeEnv,
} from './compartido/infraestructura/conexion-postgres';
import { ServicioIAGemini } from './compartido/infraestructura/servicio-ia-gemini';
import { ServicioIASimulado } from './compartido/infraestructura/servicio-ia-simulado';
import { iniciarWorkerSeparatas } from './modules/banco-preguntas';

const ia = process.env.NODE_ENV !== 'test' && process.env.SEPARATAS_IA_PROVEEDOR === 'gemini'
  ? new ServicioIAGemini(process.env.GEMINI_API_KEY ?? '', process.env.GEMINI_MODELO ?? '')
  : new ServicioIASimulado();
const pool = crearPoolPostgres({
  ...obtenerConfiguracionPostgresDesdeEnv(),
  max: obtenerMaximoPoolDesdeEnv('DB_POOL_MAX_WORKER'),
});
const almacen = crearAlmacenArchivosDesdeEnv(pool);
void iniciarWorkerSeparatas(pool, almacen, ia, randomUUID);
