import { createHash } from 'node:crypto';
import type { Pool } from 'pg';
import type { AlmacenArchivos } from '../aplicacion/almacen-archivos';
import { AlmacenArchivosLocal } from './almacen-archivos-local';

export class AlmacenArchivosPostgres implements AlmacenArchivos {
  constructor(private readonly pool: Pick<Pool, 'query' | 'connect'>,
    private readonly maxArchivoBytes: number, private readonly maxTotalBytes: number) {
    if (!Number.isSafeInteger(maxArchivoBytes) || maxArchivoBytes <= 0 ||
        !Number.isSafeInteger(maxTotalBytes) || maxTotalBytes < maxArchivoBytes) {
      throw new Error('Los límites del almacén PostgreSQL no son válidos.');
    }
  }

  async guardar(ruta: string, contenido: Buffer): Promise<string> {
    this.validarRuta(ruta);
    if (!Buffer.isBuffer(contenido) || contenido.length === 0 || contenido.length > this.maxArchivoBytes) {
      throw new Error('El archivo está vacío o supera el límite permitido.');
    }
    const cliente = await this.pool.connect();
    try {
      await cliente.query('BEGIN');
      await cliente.query('SELECT pg_advisory_xact_lock(731904221)');
      const { rows } = await cliente.query<{ bytes: string }>(
        `SELECT COALESCE(SUM(bytes),0)::text AS bytes FROM archivos_binarios`);
      const previo = await cliente.query<{ bytes: number }>(
        'SELECT octet_length(contenido) AS bytes FROM archivos_binarios WHERE ruta = $1 FOR UPDATE', [ruta]);
      if (Number(rows[0].bytes) - (previo.rows[0]?.bytes ?? 0) + contenido.length > this.maxTotalBytes) {
        throw new Error('Se alcanzó el límite total de almacenamiento de documentos.');
      }
      await cliente.query(
        `INSERT INTO archivos_binarios (ruta, contenido, sha256, bytes)
         VALUES ($1,$2,$3,$4) ON CONFLICT (ruta) DO UPDATE SET
           contenido=EXCLUDED.contenido, sha256=EXCLUDED.sha256, bytes=EXCLUDED.bytes, actualizado_en=now()`,
        [ruta, contenido, createHash('sha256').update(contenido).digest('hex'), contenido.length]);
      await cliente.query('COMMIT');
      return ruta;
    } catch (error) {
      await cliente.query('ROLLBACK');
      throw error;
    } finally { cliente.release(); }
  }

  async obtener(ruta: string): Promise<Buffer> {
    this.validarRuta(ruta);
    const { rows } = await this.pool.query<{ contenido: Buffer; sha256: string; bytes: number }>(
      'SELECT contenido, sha256, bytes FROM archivos_binarios WHERE ruta = $1', [ruta]);
    if (!rows[0]) throw new Error('Archivo no encontrado.');
    if (rows[0].contenido.length !== rows[0].bytes || createHash('sha256').update(rows[0].contenido).digest('hex') !== rows[0].sha256) {
      throw new Error('El archivo almacenado no superó la comprobación de integridad.');
    }
    return rows[0].contenido;
  }

  async eliminar(ruta: string): Promise<void> {
    this.validarRuta(ruta);
    await this.pool.query('DELETE FROM archivos_binarios WHERE ruta = $1', [ruta]);
  }

  private validarRuta(ruta: string) {
    if (!ruta || ruta.length > 512 || ruta.startsWith('/') || ruta.includes('\\') ||
        ruta.split('/').some(p => !p || p === '.' || p === '..') || ruta.includes('\0')) {
      throw new Error('La clave del archivo no es válida.');
    }
  }
}

export function crearAlmacenArchivosDesdeEnv(pool: Pick<Pool, 'query' | 'connect'>, rutaLocal = './uploads'): AlmacenArchivos {
  const proveedor = (process.env.ALMACEN_PROVEEDOR ?? 'local').trim().toLowerCase();
  const limite = (nombre: string, defecto: number) => {
    const valor = Number(process.env[nombre] ?? defecto);
    if (!Number.isSafeInteger(valor) || valor <= 0) throw new Error(`${nombre} debe ser un entero positivo.`);
    return valor;
  };
  if (proveedor === 'local') return new AlmacenArchivosLocal(process.env.ALMACEN_LOCAL_PATH?.trim() || rutaLocal);
  if (proveedor === 'postgres') return new AlmacenArchivosPostgres(pool,
    limite('ALMACEN_MAX_ARCHIVO_BYTES', 20 * 1024 * 1024), limite('ALMACEN_MAX_TOTAL_BYTES', 256 * 1024 * 1024));
  throw new Error('ALMACEN_PROVEEDOR debe ser "local" o "postgres".');
}
