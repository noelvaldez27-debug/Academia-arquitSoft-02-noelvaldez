import bcrypt from 'bcrypt';
import { ServicioHash } from '../aplicacion/servicio-hash.port';

const FORMATO_HASH_BCRYPT = /^\$2[ab]\$(?:0[4-9]|[12]\d|3[01])\$[./A-Za-z0-9]{53}$/;

/** Adaptador asíncrono bcrypt para credenciales (AC04). */
export class BcryptHashAdapter implements ServicioHash {
  constructor(private readonly rondas = 10) {}

  public async generarHash(textoPlano: string): Promise<string> {
    if (typeof textoPlano !== 'string' || textoPlano.trim() === '') {
      throw new Error('El texto para generar hash no puede estar vacio.');
    }
    return bcrypt.hash(textoPlano, this.rondas);
  }

  public async comparar(textoPlano: string, hash: string): Promise<boolean> {
    if (typeof textoPlano !== 'string' || textoPlano.length === 0 ||
        typeof hash !== 'string' || !FORMATO_HASH_BCRYPT.test(hash)) {
      return false;
    }
    try {
      return await bcrypt.compare(textoPlano, hash);
    } catch {
      return false;
    }
  }
}
