import { Pool } from 'pg';
import { crearPoolPostgres, cerrarPoolPostgres } from '../compartido/infraestructura/conexion-postgres';
import { transferirDemo01OperativaAutorizada } from './transferir-simulacro-demostracion';

function poolOrigen(): Pool {
  const { TRANSFERENCIA_DEMO_ORIGEN_HOST, TRANSFERENCIA_DEMO_ORIGEN_DATABASE,
    TRANSFERENCIA_DEMO_ORIGEN_USER, TRANSFERENCIA_DEMO_ORIGEN_PASSWORD } = process.env;
  if (!TRANSFERENCIA_DEMO_ORIGEN_HOST || TRANSFERENCIA_DEMO_ORIGEN_DATABASE !== 'evalua_net_banco54_demo_20261212' ||
      !TRANSFERENCIA_DEMO_ORIGEN_USER || !TRANSFERENCIA_DEMO_ORIGEN_PASSWORD) {
    throw new Error('Falta la conexión a la base fuente DEMO autorizada.');
  }
  return new Pool({ host: TRANSFERENCIA_DEMO_ORIGEN_HOST,
    port: Number(process.env.TRANSFERENCIA_DEMO_ORIGEN_PORT ?? 5432),
    database: TRANSFERENCIA_DEMO_ORIGEN_DATABASE,
    user: TRANSFERENCIA_DEMO_ORIGEN_USER,
    password: TRANSFERENCIA_DEMO_ORIGEN_PASSWORD,
    max: 1,
    connectionTimeoutMillis: 5000,
  });
}

export async function ejecutarTransferenciaDemo01Autorizada(): Promise<void> {
  const origen = poolOrigen();
  const destino = crearPoolPostgres();
  try {
    const resultado = await transferirDemo01OperativaAutorizada(
      origen, destino, process.env.TRANSFERENCIA_DEMO_CONFIRMACION,
    );
    console.log(JSON.stringify({ resultado: resultado.repetida ? 'IDEMPOTENTE' : 'TRANSFERIDA',
      simulacroId: resultado.simulacroId, examenId: resultado.examenId,
      postulanteId: resultado.postulanteId, huella: resultado.huella }));
  } finally {
    await Promise.all([cerrarPoolPostgres(origen), cerrarPoolPostgres(destino)]);
  }
}

if (require.main === module) {
  ejecutarTransferenciaDemo01Autorizada().catch(error => {
    console.error('Falló la transferencia DEMO 01:', error instanceof Error ? error.message : 'Error');
    process.exitCode = 1;
  });
}
