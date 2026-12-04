import { createHash } from 'node:crypto';
import type { Pool } from 'pg';
import { AlmacenArchivosPostgres, crearAlmacenArchivosDesdeEnv } from './almacen-archivos-postgres';
import { AlmacenArchivosLocal } from './almacen-archivos-local';

describe('AlmacenArchivosPostgres', () => {
  const query = jest.fn();
  const txQuery = jest.fn();
  const release = jest.fn();
  const pool = { query, connect: jest.fn(async () => ({ query: txQuery, release })) } as unknown as Pool;
  const archivo = Buffer.from('contenido-sintetico');
  beforeEach(() => { query.mockReset(); txQuery.mockReset(); release.mockReset(); });

  it('guarda BYTEA con SHA-256 y cuota serializada, y recupera bytes íntegros', async () => {
    txQuery.mockImplementation(async (sql: string) => String(sql).includes('SUM(bytes)')
      ? { rows: [{ bytes: '0' }] } : { rows: [] });
    const store = new AlmacenArchivosPostgres(pool, 100, 1000);
    await store.guardar('separatas/4/doc.pdf', archivo);
    expect(txQuery).toHaveBeenCalledWith('SELECT pg_advisory_xact_lock(731904221)');
    const insert = txQuery.mock.calls.find(([sql]) => String(sql).includes('INSERT INTO archivos_binarios'));
    expect(insert?.[1]).toEqual(['separatas/4/doc.pdf', archivo, createHash('sha256').update(archivo).digest('hex'), archivo.length]);
    query.mockResolvedValueOnce({ rows: [{ contenido: archivo, bytes: archivo.length, sha256: createHash('sha256').update(archivo).digest('hex') }] });
    await expect(store.obtener('separatas/4/doc.pdf')).resolves.toEqual(archivo);
  });

  it('rechaza exceso de tamaño, cuota, claves inseguras e integridad alterada', async () => {
    const store = new AlmacenArchivosPostgres(pool, 5, 10);
    await expect(store.guardar('separatas/4/a.pdf', archivo)).rejects.toThrow('supera el límite');
    await expect(store.obtener('../privado')).rejects.toThrow('clave del archivo');
    txQuery.mockImplementation(async (sql: string) => String(sql).includes('SUM(bytes)')
      ? { rows: [{ bytes: '8' }] } : String(sql).includes('FOR UPDATE') ? { rows: [] } : { rows: [] });
    await expect(store.guardar('separatas/4/b.pdf', Buffer.from('1234'))).rejects.toThrow('límite total');
    query.mockResolvedValueOnce({ rows: [{ contenido: Buffer.from('alterado'), bytes: 8, sha256: 'incorrecto' }] });
    await expect(store.obtener('separatas/4/a.pdf')).rejects.toThrow('integridad');
  });

  it('elimina únicamente la clave solicitada', async () => {
    query.mockResolvedValueOnce({ rows: [] });
    await new AlmacenArchivosPostgres(pool, 100, 1000).eliminar('entregas-preguntas/4/x.pdf');
    expect(query).toHaveBeenCalledWith('DELETE FROM archivos_binarios WHERE ruta = $1', ['entregas-preguntas/4/x.pdf']);
  });
});

describe('selector de proveedor de archivos', () => {
  const pool = { query: jest.fn(), connect: jest.fn() } as unknown as Pool;
  const original = process.env.ALMACEN_PROVEEDOR;
  afterEach(() => { if (original === undefined) delete process.env.ALMACEN_PROVEEDOR; else process.env.ALMACEN_PROVEEDOR = original; });
  it('mantiene local como proveedor predeterminado y permite PostgreSQL', () => {
    delete process.env.ALMACEN_PROVEEDOR;
    expect(crearAlmacenArchivosDesdeEnv(pool)).toBeInstanceOf(AlmacenArchivosLocal);
    process.env.ALMACEN_PROVEEDOR = 'postgres';
    expect(crearAlmacenArchivosDesdeEnv(pool)).toBeInstanceOf(AlmacenArchivosPostgres);
  });
});
