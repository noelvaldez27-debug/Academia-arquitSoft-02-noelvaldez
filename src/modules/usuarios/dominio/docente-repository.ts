import type { Usuario } from './usuario';

export interface AlcanceDocente {
  docenteId: string;
  cursoPrincipalId: string | null;
  activo: boolean;
  sedesActivas: string[];
}

export type ResultadoVinculoDocente = 'VINCULADO' | 'YA_VINCULADO';

/** Persistencia de curso principal y vínculos históricos docente-sede. */
export interface DocenteRepository {
  registrarNuevo(usuario: Usuario, sedeIds: string[]): Promise<Usuario>;
  consultarAlcance(docenteId: string): Promise<AlcanceDocente | null>;
  listarIdsPorCurso(cursoId: string): Promise<string[]>;
  vincularSede(docenteId: string, sedeId: string): Promise<ResultadoVinculoDocente | null>;
  vincularSedes(docenteId: string, sedeIds: string[]): Promise<boolean>;
  desvincularSede(docenteId: string, sedeId: string): Promise<boolean>;
  cambiarCursoPrincipal(docenteId: string, cursoId: string): Promise<boolean>;
}

