import bcrypt from 'bcrypt';
import bcryptjs from 'bcryptjs';
import { BcryptHashAdapter } from './bcrypt-hash.adapter';

describe('BcryptHashAdapter (AC04)', () => {
  const adapter = new BcryptHashAdapter(4);

  it('genera hashes bcrypt estándar y verifica contraseñas correctas e incorrectas', async () => {
    const hash = await adapter.generarHash('clave-sintetica-123');

    expect(hash).toMatch(/^\$2[ab]\$04\$/);
    await expect(adapter.comparar('clave-sintetica-123', hash)).resolves.toBe(true);
    await expect(adapter.comparar('otra-clave-sintetica', hash)).resolves.toBe(false);
  });

  it('verifica hashes históricos generados por bcryptjs con texto Unicode', async () => {
    const password = 'mañana café 🔐';
    const hashHistorico = await bcryptjs.hash(password, 10);

    await expect(adapter.comparar(password, hashHistorico)).resolves.toBe(true);
    await expect(bcrypt.compare(password, hashHistorico)).resolves.toBe(true);
  });

  it('mantiene compatibilidad de hashes nativos con bcryptjs y Unicode', async () => {
    const password = '漢字 y ñ — contraseña sintética';
    const produccion = new BcryptHashAdapter();
    const hashNativo = await produccion.generarHash(password);

    expect(bcrypt.getRounds(hashNativo)).toBe(10);
    await expect(bcryptjs.compare(password, hashNativo)).resolves.toBe(true);
  });

  it('conserva la interpretación UTF-8 de bcrypt en una contraseña de 72 bytes', async () => {
    const password = 'ñ'.repeat(36);
    const hashHistorico = await bcryptjs.hash(password, 4);

    await expect(adapter.comparar(password, hashHistorico)).resolves.toBe(true);
  });

  it('rechaza textos vacíos, espacios y entradas no textuales al generar', async () => {
    await expect(adapter.generarHash('')).rejects.toThrow('El texto para generar hash no puede estar vacio.');
    await expect(adapter.generarHash('   ')).rejects.toThrow('El texto para generar hash no puede estar vacio.');
    await expect(adapter.generarHash(null as unknown as string)).rejects.toThrow('El texto para generar hash no puede estar vacio.');
  });

  it('devuelve false para contraseña vacía o hash ausente/malformado', async () => {
    const valido = await adapter.generarHash('clave-sintetica-123');
    await expect(adapter.comparar('', valido)).resolves.toBe(false);
    await expect(adapter.comparar('clave-sintetica-123', '')).resolves.toBe(false);
    await expect(adapter.comparar('clave-sintetica-123', 'no-es-un-hash')).resolves.toBe(false);
    await expect(adapter.comparar(null as unknown as string, valido)).resolves.toBe(false);
  });
});
