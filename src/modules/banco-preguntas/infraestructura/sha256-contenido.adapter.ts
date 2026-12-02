import { createHash } from 'node:crypto';
import type { HuellaContenidoPort } from '../aplicacion/subir-entrega-preguntas.use-case';

export class Sha256ContenidoAdapter implements HuellaContenidoPort {
  sha256(contenido: Uint8Array): string {
    return createHash('sha256').update(contenido).digest('hex');
  }
}
