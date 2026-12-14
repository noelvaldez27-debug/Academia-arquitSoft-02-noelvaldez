import { Usuario } from './usuario';
import { RolUsuario } from './rol-usuario';
import type { EmisionProvisional } from './emision-provisional';
import type { TipoAsignacionDocente } from './docente-repository';

export interface FiltrosListadoUsuarios {
  rol?: RolUsuario;
  sedeId?: string;
  pagina?: number;
  limite?: number;
  soloArchivados?: boolean;
  q?: string;
  carrera?: string;
  cicloId?: string;
  estado?: EstadoListadoEstudiante;
  cursoPrincipalId?: string;
  tipoAsignacion?: TipoAsignacionDocente;
  /** Solo para exportaciones autorizadas; omite LIMIT/OFFSET sin cambiar los filtros. */
  sinPaginacion?: boolean;
  /** Cuando existe, limita los nombres de sedes incluidos en la fila al vínculo autorizado del actor. */
  sedeVinculadaSoloId?: string;
}

export type EstadoListadoEstudiante = 'ACTIVO' | 'ARCHIVADO' | 'INACTIVO';

/** Campos actuales requeridos para autorizar una petición protegida. Nunca incluye DNI ni hash. */
export type UsuarioParaAutenticacion = Pick<Usuario,
  'id' | 'nombre' | 'correo' | 'rol' | 'activo' | 'versionSesion' | 'passwordProvisionalHasta' |
  'passwordCambioObligatorio' | 'sedeId' | 'carrera' | 'alcanceAdministrador'>;

export interface CicloListadoEstudiante {
  id: string;
  nombre: string;
  vinculado: boolean;
}

export interface UsuarioListado {
  id: string;
  nombre: string;
  dni: string | null;
  correo: string;
  rol: RolUsuario;
  activo: boolean;
  sedeId: string | null;
  carrera: string | null;
  condicion: 'MATRICULADO' | 'LIBRE' | null;
  estado: EstadoListadoEstudiante;
  ciclos: CicloListadoEstudiante[];
  cursoPrincipalId?: string | null;
  sedes?: { id: string; nombre: string; tipoAsignacion?: TipoAsignacionDocente }[];
}

export interface ResultadoPaginadoUsuarios {
  usuarios: UsuarioListado[];
  total: number;
  pagina: number;
  limite: number;
}

export interface UsuarioRepository {
  guardar(usuario: Usuario, emision?: EmisionProvisional): Promise<Usuario>;
  actualizar(usuario: Usuario): Promise<void>;
  cambiarPassword?(id: string, versionSesion: number, hash: string,
    evento?: 'CAMBIO_VOLUNTARIO' | 'CAMBIO_OBLIGATORIO'): Promise<boolean>;
  buscarPorId(id: string): Promise<Usuario | null>;
  /** Proyección de lectura opcional; el adaptador PostgreSQL productivo la implementa. */
  buscarParaAutenticacion?(id: string): Promise<UsuarioParaAutenticacion | null>;
  buscarPorDni(dni: string): Promise<Usuario | null>;
  buscarPorCorreo(correo: string): Promise<Usuario | null>;
  existeAdministradorGeneral(): Promise<boolean>;
  listar(filtros?: FiltrosListadoUsuarios): Promise<ResultadoPaginadoUsuarios>;
}
