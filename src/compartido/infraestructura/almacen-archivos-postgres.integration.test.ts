import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { Pool } from 'pg';
import { AlmacenArchivosPostgres } from './almacen-archivos-postgres';

const url = process.env.USUARIOS_TEST_DATABASE_URL;
if (url) {
  const destino = new URL(url);
  if (!['localhost', '127.0.0.1'].includes(destino.hostname) || !['5432', '5434'].includes(destino.port) || destino.pathname !== '/evalua_net_test') {
    throw new Error('La integración del almacén solo permite PostgreSQL aislado en localhost:5432 o localhost:5434/evalua_net_test.');
  }
}

(url ? it : it.skip)('BYTEA aplica migración, límites, concurrencia, integridad y operaciones CRUD', async () => {
  const base = new Pool({ connectionString: url });
  const esquema = `archivos_${randomUUID().replace(/-/g, '')}`;
  const migracion = await readFile(path.resolve(process.cwd(), 'migraciones/036_archivos_binarios.sql'), 'utf8');
  try {
    await base.query(`CREATE SCHEMA ${esquema}`);
    const pool = new Pool({ connectionString: url, options: `-c search_path=${esquema}` });
    try {
      await pool.query(migracion);
      const store = new AlmacenArchivosPostgres(pool, 8, 16);
      const a = Buffer.from('12345678');
      await Promise.all([store.guardar('sede/2/a.pdf', a), store.guardar('sede/2/a.pdf', a)]);
      await expect(store.obtener('sede/2/a.pdf')).resolves.toEqual(a);
      await expect(store.guardar('sede/3/oversize.pdf', Buffer.alloc(9))).rejects.toThrow('supera el límite');
      await store.guardar('sede/3/b.pdf', Buffer.from('1234'));
      const concurrentes = await Promise.allSettled([
        store.guardar('sede/4/c.pdf', Buffer.from('5678')),
        store.guardar('sede/5/d.pdf', Buffer.from('abcd')),
      ]);
      expect(concurrentes.filter(r => r.status === 'fulfilled')).toHaveLength(1);
      expect(concurrentes.filter(r => r.status === 'rejected')).toHaveLength(1);
      await pool.query("UPDATE archivos_binarios SET sha256 = repeat('0',64) WHERE ruta='sede/2/a.pdf'");
      await expect(store.obtener('sede/2/a.pdf')).rejects.toThrow('integridad');
      await store.eliminar('sede/3/b.pdf');
      await expect(store.obtener('sede/3/b.pdf')).rejects.toThrow('Archivo no encontrado');
      const count = await pool.query('SELECT count(*)::int AS n FROM archivos_binarios');
      expect(count.rows[0].n).toBeGreaterThan(0);
    } finally { await pool.end(); }
  } finally {
    await base.query(`DROP SCHEMA IF EXISTS ${esquema} CASCADE`);
    await base.end();
  }
});
