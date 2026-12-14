import {
  UsuarioRepository,
  RolUsuario,
  AlcanceAdministrador,
  ErrorAccesoDenegado,
  ErrorValidacion,
  EstadoListadoEstudiante,
  UsuarioListado,
  TipoAsignacionDocente,
} from '../dominio';

export interface EjecutorListado {
  id: string;
  rol: RolUsuario;
  sedeId?: string | null;
  alcanceAdministrador?: AlcanceAdministrador | null;
}

export interface ListarUsuariosQuery {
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
  ejecutor?: EjecutorListado;
}

export interface ListarUsuariosResultado {
  usuarios: UsuarioListado[];
  total: number;
  pagina: number;
  limite: number;
}

/**
 * Caso de uso: Listar usuarios con paginación y filtros por rol y por sede (RF23, CA-U10).
 * - El administrador general puede consultar todos los usuarios de cualquier rol o sede.
 * - El administrador de sede solo puede consultar estudiantes y docentes vinculados a su sede.
 * - Postulantes y docentes tienen acceso denegado.
 * - Nunca expone contraseñas ni hashes (AC04).
 */
export class ListarUsuariosUseCase {
  constructor(private readonly usuarioRepository: UsuarioRepository) {}

  public async ejecutar(query: ListarUsuariosQuery, incluirTodos = false): Promise<ListarUsuariosResultado> {
    if (!query.ejecutor) {
      throw new ErrorAccesoDenegado('Acceso denegado: debe autenticarse para listar usuarios.');
    }

    if (query.ejecutor.rol !== RolUsuario.Administrador) {
      throw new ErrorAccesoDenegado('Acceso denegado: solo los administradores pueden consultar el listado de usuarios.');
    }

    if (query.ejecutor.alcanceAdministrador !== AlcanceAdministrador.General &&
        query.ejecutor.alcanceAdministrador !== AlcanceAdministrador.Sede) {
      throw new ErrorAccesoDenegado('Acceso denegado: el administrador no tiene un alcance autorizado.');
    }

    let rolFiltro = query.rol;
    let sedeIdFiltro = query.sedeId;
    let sedeVinculadaSoloId: string | undefined;

    if (query.ejecutor.alcanceAdministrador === AlcanceAdministrador.Sede) {
      if (!query.ejecutor.sedeId) {
        throw new ErrorAccesoDenegado('Acceso denegado: el administrador de sede no tiene una sede asignada.');
      }
      if (rolFiltro && rolFiltro !== RolUsuario.Postulante && rolFiltro !== RolUsuario.Docente) {
        throw new ErrorAccesoDenegado(
          'Acceso denegado: el administrador de sede solo puede listar usuarios de su sede.'
        );
      }
      if (sedeIdFiltro && String(sedeIdFiltro) !== String(query.ejecutor.sedeId)) {
        throw new ErrorAccesoDenegado(
          'Acceso denegado: el administrador de sede no puede consultar usuarios de otra sede.'
        );
      }

      rolFiltro ??= RolUsuario.Postulante;
      sedeIdFiltro = query.ejecutor.sedeId ?? undefined;
      if (rolFiltro === RolUsuario.Docente) sedeVinculadaSoloId = query.ejecutor.sedeId;
    }

    if (query.estado && !['ACTIVO', 'ARCHIVADO', 'INACTIVO'].includes(query.estado)) {
      throw new ErrorValidacion('El estado del estudiante no es válido.');
    }
    if ((query.carrera || query.cicloId || (query.estado && !rolFiltro)) && rolFiltro && rolFiltro !== RolUsuario.Postulante) {
      throw new ErrorValidacion('Los filtros académicos solo se pueden aplicar a estudiantes.');
    }
    if (query.estado === 'ARCHIVADO' && rolFiltro && rolFiltro !== RolUsuario.Postulante) {
      throw new ErrorValidacion('El estado archivado solo se aplica a estudiantes.');
    }
    if (query.cursoPrincipalId && rolFiltro !== RolUsuario.Docente) {
      throw new ErrorValidacion('El curso principal solo se puede filtrar en docentes.');
    }
    if (query.tipoAsignacion && (rolFiltro !== RolUsuario.Docente ||
        !Object.values(TipoAsignacionDocente).includes(query.tipoAsignacion))) {
      throw new ErrorValidacion('El tipo de asignación solo se puede filtrar en docentes.');
    }
    if (query.carrera || query.cicloId || (query.estado && !rolFiltro)) rolFiltro = RolUsuario.Postulante;

    const pagina = Math.max(1, Math.floor(query.pagina || 1));
    const limitePredeterminado = 15;
    const limite = Math.min(100, Math.max(1, query.limite || limitePredeterminado));

    const resultado = await this.usuarioRepository.listar({
      rol: rolFiltro,
      sedeId: sedeIdFiltro,
      pagina,
      limite,
      ...(query.q && { q: query.q }),
      ...(query.soloArchivados && { soloArchivados: true }),
      ...(query.carrera && { carrera: query.carrera.trim() }),
      ...(query.cicloId && { cicloId: query.cicloId }),
      ...(query.estado && { estado: query.estado }),
      ...(query.cursoPrincipalId && { cursoPrincipalId: query.cursoPrincipalId }),
      ...(query.tipoAsignacion && { tipoAsignacion: query.tipoAsignacion }),
      ...(sedeVinculadaSoloId && { sedeVinculadaSoloId }),
      ...(incluirTodos && { sinPaginacion: true }),
    });

    return {
      usuarios: resultado.usuarios,
      total: resultado.total,
      pagina: resultado.pagina,
      limite: resultado.limite,
    };
  }
}
