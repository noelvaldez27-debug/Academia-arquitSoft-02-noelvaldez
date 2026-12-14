export type EstadoExtraccionMaterial = 'PENDIENTE'|'PROCESANDO'|'PROCESADO'|'CON_OBSERVACIONES'|'ERROR';
export interface MaterialFuenteExtraccion {
  id: string; sedeId: string; cicloId: string; semana: number; cursoId: string; temaId: string;
  docenteId: string|null; tipoAsignacion: string; mime: string; archivoRuta: string; estado: string; tokenExtraccion: string;
}
export interface CandidataMaterial {
  id: string; materialId: string; numero: number; pagina: number|null;
  estado: 'COMPLETA'|'INCOMPLETA'|'AMBIGUA'|'SIN_CLAVE'; contenido: Record<string, unknown>;
  claveDetectada: string|null; claveExplicita: boolean; observaciones: string[]; incorporada?: boolean;
}
export interface ResumenExtraccionMaterial extends Omit<MaterialFuenteExtraccion,'archivoRuta'|'tokenExtraccion'> {
  estadoExtraccion: EstadoExtraccionMaterial; motivoExtraccion: string|null; intentosExtraccion: number;
  versionExtractor?: string; procesadoExitosamenteEn?: string|null;
  nombreArchivo: string; cursoNombre: string; tema: string; docenteNombre?: string; registradoPorNombre?:string; origenCarga?:'DOCENTE'|'ADMIN_DEMOSTRACION'; esDemostracion?:boolean; sedeNombre?: string;
  cantidadCandidatas: number; creadoEn: string;
}
export interface MaterialExtraccionRepository {
  reclamar(materialId: string): Promise<MaterialFuenteExtraccion|null>;
  guardar(materialId: string, tokenExtraccion: string, candidatas: CandidataMaterial[], estado: 'PROCESADO'|'CON_OBSERVACIONES', motivo: string|null,
    versionExtractor:string): Promise<void>;
  fallar(materialId: string, tokenExtraccion: string, motivoSeguro: string): Promise<void>;
  reprogramar(materialId: string, tokenExtraccion: string): Promise<void>;
  publicarPendiente(canal: { sendToQueue(queue: string, content: Buffer, options: object, callback?: (error: Error|null) => void): boolean }): Promise<void>;
  listar(filtros: { rol: 'general'|'sede'; sedeId?: string; cicloId?: string; semana?: number; cursoId?: string; estado?: string }): Promise<ResumenExtraccionMaterial[]>;
  detalle(materialId: string, alcance: { rol: 'general'|'sede'; sedeId?: string }): Promise<{ material: ResumenExtraccionMaterial; candidatas: CandidataMaterial[] }|null>;
  reintentar(materialId: string, alcance: { rol: 'general'|'sede'; sedeId?: string }): Promise<boolean>;
}
