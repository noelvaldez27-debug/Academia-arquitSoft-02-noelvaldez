import type { ArchivoMaterial, MaterialAcademico, TipoAsignacionMaterial } from '../dominio/material-academico';

export interface RegistroMaterial { actorId: string; docenteId?: string|null; origenCarga?: 'DOCENTE'|'ADMIN_DEMOSTRACION'; esDemostracion?: boolean; sedeId: string; tipoAsignacion: TipoAsignacionMaterial; cursoId: string; cicloId: string; semana: number; temaId: string; tardio: boolean; archivo: ArchivoMaterial }
export interface FiltrosMaterial { actorId: string; rol: 'general'|'sede'|'docente'|'postulante'; sedeId?: string; cicloId?: string; semana?: number; cursoId?: string; docenteId?: string; tipoAsignacion?: TipoAsignacionMaterial; estado?: string; desde?: string; hasta?: string; q?: string; cicloAutorizado?: string }
export interface MaterialAcademicoRepository {
  validarTema(cicloId: string, semana: number, temaId: string): Promise<{ cursoId: string; tema: string; version: number } | null>;
  limite(sedeId: string, cicloId: string, semana: number): Promise<string | null>;
  crear(id: string, materialLogicoId: string, registro: RegistroMaterial): Promise<MaterialAcademico>;
  reemplazar(id: string, anteriorId: string, registro: RegistroMaterial): Promise<MaterialAcademico>;
  listar(filtros: FiltrosMaterial): Promise<MaterialAcademico[]>;
  existeDuplicado(docenteId: string, sedeId: string, sha256: string, esDemostracion?: boolean): Promise<boolean>;
  buscar(id: string): Promise<MaterialAcademico | null>;
  cambiarEstado(id: string, estado: 'PUBLICADO'|'OCULTO'|'RETIRADO', actorId: string): Promise<boolean>;
  vincularFuentePregunta(materialId: string, preguntaId: string, numeroVersion: number, sedeId: string, actorId: string): Promise<void>;
  preguntasAfectadasPorRetiro(materialId: string): Promise<{ simulacroId: string; preguntaId: string; numeroVersion: number }[]>;
  reclamarLimpiezasPendientes(limite: number): Promise<{ id: string; materialId: string; archivoRuta: string }[]>;
  archivoCompartido(archivoRuta: string, materialId: string): Promise<boolean>;
  posponerLimpieza(id: string): Promise<void>;
  completarLimpieza(id: string, materialId: string, liberado: boolean): Promise<void>;
  reintentarLimpieza(id: string): Promise<void>;
}
