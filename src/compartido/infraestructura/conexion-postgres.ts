import { Pool, PoolConfig } from 'pg';

function obtenerVariableEntorno(nombre: string): string {
  const valor = process.env[nombre];
  if (!valor || valor.trim() === '') {
    throw new Error(`Variable de entorno requerida no configurada: ${nombre}`);
  }
  return valor;
}

function obtenerOpcionTls(nombre: string): boolean {
  const valor = process.env[nombre]?.trim().toLowerCase();
  if (valor === undefined || valor === '') return false;
  if (valor === 'true') return true;
  if (valor === 'false') return false;
  throw new Error(`${nombre} debe ser "true" o "false".`);
}

export function obtenerConfiguracionPostgresDesdeEnv(): PoolConfig {
  const host = obtenerVariableEntorno('DB_HOST');
  const puertoStr = obtenerVariableEntorno('DB_PORT');
  const database = obtenerVariableEntorno('DB_NAME');
  const user = obtenerVariableEntorno('DB_USER');
  const password = obtenerVariableEntorno('DB_PASSWORD');

  const port = parseInt(puertoStr, 10);
  if (isNaN(port)) {
    throw new Error(`La variable de entorno DB_PORT debe ser un número válido: ${puertoStr}`);
  }

  return {
    host,
    port,
    database,
    user,
    password,
    ...(obtenerOpcionTls('DB_SSL') ? { ssl: { rejectUnauthorized: true } } : {}),
  };
}

export function crearPoolPostgres(configuracion?: PoolConfig): Pool {
  const config = configuracion ?? obtenerConfiguracionPostgresDesdeEnv();
  return new Pool(config);
}

export function obtenerMaximoPoolDesdeEnv(nombre: string, predeterminado = 10): number {
  const maximo = Number(process.env[nombre] ?? predeterminado);
  if (!Number.isInteger(maximo) || maximo < 1 || maximo > 50) {
    throw new Error(`${nombre} debe ser un entero entre 1 y 50.`);
  }
  return maximo;
}

export async function cerrarPoolPostgres(pool: Pool): Promise<void> {
  await pool.end();
}
