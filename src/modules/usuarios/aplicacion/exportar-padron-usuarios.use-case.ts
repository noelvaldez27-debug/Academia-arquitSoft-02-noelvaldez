import { AlcanceAdministrador, ErrorNoEncontrado, RolUsuario, type SedeRepository, type UsuarioListado } from '../dominio';
import type { ListarUsuariosQuery } from './listar-usuarios.use-case';
import { ListarUsuariosUseCase } from './listar-usuarios.use-case';
import type { CatalogoCursosPort } from './catalogo-cursos.port';
import type { FilaExportacionDocente, FilaExportacionEstudiante, GeneradorPadronExcelPort } from './exportar-padron-usuarios.port';

export type TipoPadron = 'ESTUDIANTES' | 'DOCENTES';

export class ExportarPadronUsuariosUseCase {
  constructor(
    private readonly listarUsuarios: ListarUsuariosUseCase,
    private readonly sedes: SedeRepository,
    private readonly cursos: CatalogoCursosPort,
    private readonly generador: GeneradorPadronExcelPort,
  ) {}

  async ejecutar(tipo: TipoPadron, filtros: Omit<ListarUsuariosQuery, 'rol'>): Promise<Buffer> {
    const rol = tipo === 'ESTUDIANTES' ? RolUsuario.Postulante : RolUsuario.Docente;
    const listado = await this.listarUsuarios.ejecutar({ ...filtros, rol }, true);
    if (!listado.usuarios.length) {
      throw new ErrorNoEncontrado(`No hay ${tipo.toLocaleLowerCase('es')} que coincidan con los filtros seleccionados.`);
    }

    if (tipo === 'ESTUDIANTES') {
      const filas = await this.filasEstudiantes(listado.usuarios, filtros.cicloId);
      return this.generador.estudiantes(filas);
    }
    const filas = await this.filasDocentes(listado.usuarios, filtros);
    if (!filas.length) throw new ErrorNoEncontrado('No hay docentes con asignaciones que coincidan con los filtros seleccionados.');
    return this.generador.docentes(filas);
  }

  private async filasEstudiantes(usuarios: UsuarioListado[], cicloFiltro?: string): Promise<FilaExportacionEstudiante[]> {
    const idsSede = [...new Set(usuarios.map(u => u.sedeId).filter((id): id is string => Boolean(id)))];
    const nombresSede = new Map(await Promise.all(idsSede.map(async id => [id, (await this.sedes.buscarPorId(id))?.nombre ?? ''] as const)));
    return usuarios.map(usuario => ({
      dni: usuario.dni ?? '',
      nombre: usuario.nombre,
      carrera: usuario.carrera ?? '',
      sede: usuario.sedeId ? nombresSede.get(usuario.sedeId) ?? '' : '',
      cicloAcademico: (usuario.ciclos ?? [])
        .filter(ciclo => !cicloFiltro || ciclo.id === cicloFiltro)
        .map(ciclo => ciclo.nombre).join('; '),
      estado: usuario.estado ?? (usuario.activo ? 'ACTIVO' : 'INACTIVO'),
    }));
  }

  private async filasDocentes(usuarios: UsuarioListado[], filtros: Omit<ListarUsuariosQuery, 'rol'>): Promise<FilaExportacionDocente[]> {
    const cursos = await this.cursos.listarCursosOficiales?.() ?? [];
    const nombresCurso = new Map(cursos.map(curso => [curso.id, curso.nombre]));
    const filas: FilaExportacionDocente[] = [];
    for (const usuario of usuarios) {
      const sedeAutenticada = filtros.ejecutor?.alcanceAdministrador === AlcanceAdministrador.Sede ? filtros.ejecutor.sedeId : undefined;
      const sedeSolicitada = filtros.sedeId ?? sedeAutenticada;
      const asignaciones = (usuario.sedes ?? []).filter(sede => !sedeSolicitada || sede.id === sedeSolicitada)
        .filter(sede => !filtros.tipoAsignacion || sede.tipoAsignacion === filtros.tipoAsignacion);
      const puedeMostrarSinVinculo = !usuario.sedes?.length && !filtros.sedeId && !sedeAutenticada && !filtros.tipoAsignacion;
      const vinculos = asignaciones.length ? asignaciones : (puedeMostrarSinVinculo ? [{ id: '', nombre: '', tipoAsignacion: undefined }] : []);
      for (const sede of vinculos) {
        filas.push({
          dni: usuario.dni ?? '',
          nombre: usuario.nombre,
          curso: usuario.cursoPrincipalId ? nombresCurso.get(usuario.cursoPrincipalId) ?? '' : '',
          tipoAsignacion: sede.tipoAsignacion ?? '',
          sede: sede.nombre,
          estado: usuario.estado ?? (usuario.activo ? 'ACTIVO' : 'INACTIVO'),
        });
      }
    }
    return filas;
  }
}
