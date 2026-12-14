export type EstadoMaterialAcademico = 'PUBLICADO' | 'REEMPLAZADO' | 'OCULTO' | 'RETIRADO';
export type TipoAsignacionMaterial = 'TITULAR_TEORIA' | 'SEMINARIO_REFUERZO' | 'ADMIN_DEMOSTRACION';

export interface MaterialAcademico {
  id: string; materialLogicoId: string; version: number; versionAnteriorId: string | null;
  docenteId: string | null; docenteNombre: string; sedeId: string; sedeNombre: string;
  origenCarga?: 'DOCENTE'|'ADMIN_DEMOSTRACION'; esDemostracion?: boolean; registradoPor?: string | null;
  tipoAsignacion: TipoAsignacionMaterial; cursoId: string; cursoNombre: string;
  cicloId: string; cicloNombre: string; semana: number; temaId: string; tema: string; versionTema: number;
  nombreArchivo: string; mime: string; bytes: number; estado: EstadoMaterialAcademico;
  tardio: boolean; creadoEn: string; sha256: string; archivoRuta: string;
  estadoExtraccion?: 'PENDIENTE'|'PROCESANDO'|'PROCESADO'|'CON_OBSERVACIONES'|'ERROR';
}

export interface ArchivoMaterial { nombre: string; mime: string; bytes: number; sha256: string; ruta: string }
