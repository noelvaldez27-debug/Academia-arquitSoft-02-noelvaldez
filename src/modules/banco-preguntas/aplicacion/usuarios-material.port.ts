/** Proyección pública requerida por Banco para materiales semanales. */
export interface ServicioUsuariosMaterialPort {
  consultarPorId(id: string): Promise<{ id: string; nombre: string; activo: boolean } | null>;
  consultarAlcanceDocente(id: string): Promise<{ docenteId: string; cursoPrincipalId: string | null; activo: boolean; sedesActivas: string[] } | null>;
  listarDocentesPorCurso(cursoId: string): Promise<string[]>;
  listarSedesActivasDocente(id: string): Promise<{ id: string; nombre: string; tipoAsignacion: string }[]>;
  consultarCicloMatricula?(id: string): Promise<string | null>;
  consultarCicloAcademico?(id: string): Promise<{ id: string; nombre: string; iniciaEl: string; terminaEl: string; cerradoEn: string | null } | null>;
  listarSedesAcademicas?(): Promise<{ id: string; nombre: string }[]>;
}
