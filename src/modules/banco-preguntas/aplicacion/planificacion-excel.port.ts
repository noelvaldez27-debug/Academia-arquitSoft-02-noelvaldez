import type { DocumentoPlanificacionExcel } from './planificacion-academica.use-case';

/** Lectura y creación de libros Excel, implementadas por infraestructura. */
export interface PlanificacionExcelPort {
  leer(buffer: Buffer): Promise<DocumentoPlanificacionExcel>;
  crearPlantilla(cursos: { id: string; nombre: string }[], cantidadSemanas: number): Promise<Buffer>;
}
