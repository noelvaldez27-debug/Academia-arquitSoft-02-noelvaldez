import type { Usuario } from './usuario';

export interface AlcanceDocente {
  docenteId: string;
  cursoPrincipalId: string | null;
  activo: boolean;
  sedesActivas: string[];
}

export const TipoAsignacionDocente = {
  TitularTeoria: 'TITULAR_TEORIA',
  SeminarioRefuerzo: 'SEMINARIO_REFUERZO',
  PendienteClasificacion: 'PENDIENTE_CLASIFICACION',
} as const;

export type TipoAsignacionDocente = typeof TipoAsignacionDocente[keyof typeof TipoAsignacionDocente];
export type TipoAsignacionDocenteActivo = Exclude<TipoAsignacionDocente, 'PENDIENTE_CLASIFICACION'>;

export interface AsignacionDocenteSede {
  sedeId: string;
  tipoAsignacion: TipoAsignacionDocenteActivo;
}

export interface AsignacionDocenteSedeSolicitud {
  sedeId?: string;
  tipoAsignacion: TipoAsignacionDocenteActivo;
}

export type ResultadoVinculoDocente = 'VINCULADO' | 'YA_VINCULADO';

/** Persistencia de curso principal y vínculos históricos docente-sede. */
export interface DocenteRepository {
  registrarNuevo(usuario: Usuario, asignaciones: AsignacionDocenteSede[], actorId: string): Promise<Usuario>;
  consultarAlcance(docenteId: string): Promise<AlcanceDocente | null>;
  listarSedesActivas(docenteId: string): Promise<{ id: string; nombre: string; tipoAsignacion: TipoAsignacionDocente }[]>;
  listarIdsPorCurso(cursoId: string): Promise<string[]>;
  vincularSede(docenteId: string, sedeId: string, tipoAsignacion: TipoAsignacionDocenteActivo, actorId: string): Promise<ResultadoVinculoDocente | null>;
  vincularSedes(docenteId: string, asignaciones: AsignacionDocenteSede[], actorId: string): Promise<boolean>;
  desvincularSede(docenteId: string, sedeId: string, actorId: string): Promise<boolean>;
  cambiarCursoPrincipal(docenteId: string, cursoId: string): Promise<boolean>;
  cambiarTipoAsignacion(docenteId: string, sedeId: string, tipo: TipoAsignacionDocenteActivo, actorId: string): Promise<boolean>;
  clasificarAsignacion(docenteId: string, sedeId: string, tipo: TipoAsignacionDocenteActivo, actorId: string): Promise<boolean>;
}

