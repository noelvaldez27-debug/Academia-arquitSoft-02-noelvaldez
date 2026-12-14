import type { SolucionarioCongelado } from './consultar-solucionario.use-case';

/** Renderizador de salida. Recibe exclusivamente el solucionario ya autorizado y congelado. */
export interface GenerarSolucionarioPdfPort {
  generar(datos: SolucionarioCongelado): NodeJS.ReadableStream;
}
