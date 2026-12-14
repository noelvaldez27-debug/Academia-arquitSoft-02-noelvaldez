import {
  Usuario,
  UsuarioRepository,
  RolUsuario,
  AlcanceAdministrador,
  ErrorValidacion,
  ErrorConflicto,
  ErrorAccesoDenegado,
  ErrorNoAutenticado,
  ErrorNoEncontrado,
  SedeRepository,
} from '../dominio';
import { TipoAsignacionDocente, type AsignacionDocenteSede, type DocenteRepository } from '../dominio/docente-repository';
import { GeneradorCredenciales } from './generar-credenciales';
import { RegistrarDocenteCommand } from './registrar-docente.command';
import { CatalogoCursosPort } from './catalogo-cursos.port';

/**
 * Caso de uso: registrar docente con nombre y DNI (RF19, HU14, CA-U03).
 * Lo ejecuta el administrador general o de sede dentro de su alcance.
 * Reutiliza la generación automática de credenciales (dni@sofia.edu y hash del DNI).
 */
export class RegistrarDocenteUseCase {
  constructor(
    private readonly usuarioRepository: UsuarioRepository,
    private readonly generadorCredenciales: GeneradorCredenciales,
    private readonly catalogoCursos: CatalogoCursosPort,
    private readonly docenteRepository: DocenteRepository,
    private readonly sedeRepository: SedeRepository,
  ) {}

  public async ejecutar(command: RegistrarDocenteCommand): Promise<Usuario> {
    return (await this.ejecutarConResultado(command)).docente;
  }

  public async ejecutarConResultado(command: RegistrarDocenteCommand): Promise<{ docente: Usuario; resultado: 'NUEVO' | 'VINCULACION' | 'EXISTENTE_SIN_CAMBIOS' }> {
    if (!command.ejecutor) {
      throw new ErrorNoAutenticado('Acceso no autorizado.');
    }

    const general = command.ejecutor.rol === RolUsuario.Administrador &&
      command.ejecutor.alcanceAdministrador === AlcanceAdministrador.General;
    const sede = command.ejecutor.rol === RolUsuario.Administrador &&
      command.ejecutor.alcanceAdministrador === AlcanceAdministrador.Sede;
    if (!general && !sede) {
      throw new ErrorAccesoDenegado('Acceso denegado: solo un administrador puede registrar docentes.');
    }
    if (sede && !command.ejecutor.sedeId) throw new ErrorAccesoDenegado('El administrador no tiene una sede asignada.');

    if (!command.nombre || command.nombre.trim() === '') {
      throw new ErrorValidacion('El nombre del docente es obligatorio.');
    }

    if (!command.dni || !/^\d{8}$/.test(command.dni.trim())) {
      throw new ErrorValidacion('El DNI debe tener exactamente 8 digitos numericos.');
    }

    if (typeof command.cursoPrincipalId !== 'string' || !command.cursoPrincipalId.trim() ||
        !await this.catalogoCursos.existeCursoOficial(command.cursoPrincipalId.trim())) {
      throw new ErrorValidacion('Selecciona un curso oficial válido.');
    }

    const cursoId = command.cursoPrincipalId.trim();
    if (!Array.isArray(command.asignacionesSede) || command.asignacionesSede.length === 0 ||
        command.asignacionesSede.some(asignacion => !asignacion ||
          (asignacion.sedeId !== undefined && normalizarIdSede(asignacion.sedeId) === null) ||
          !esTipoAsignacionActiva(asignacion.tipoAsignacion)) ||
        command.asignacionesSede.some((asignacion, indice, todas) => asignacion.sedeId !== undefined &&
          todas.findIndex(otra => otra.sedeId !== undefined &&
            normalizarIdSede(otra.sedeId) === normalizarIdSede(asignacion.sedeId)) !== indice)) {
      throw new ErrorValidacion('Indica una asignación académica válida para cada sede.');
    }
    let asignaciones: AsignacionDocenteSede[];
    if (general) {
      if (command.asignacionesSede.some(asignacion => asignacion.sedeId === undefined)) {
        throw new ErrorValidacion('Selecciona una sede para cada asignación del docente.');
      }
      asignaciones = command.asignacionesSede.map(asignacion => ({
        sedeId: normalizarIdSede(asignacion.sedeId)!, tipoAsignacion: asignacion.tipoAsignacion,
      }));
    } else {
      const sedePropia = normalizarIdSede(command.ejecutor!.sedeId);
      if (!sedePropia || command.asignacionesSede.length !== 1 || command.asignacionesSede.some(a =>
        a.sedeId !== undefined && normalizarIdSede(a.sedeId) !== sedePropia)) {
        throw new ErrorAccesoDenegado('El administrador de sede solo puede asignar su propia sede.');
      }
      asignaciones = [{ sedeId: sedePropia, tipoAsignacion: command.asignacionesSede[0].tipoAsignacion }];
    }
    for (const { sedeId } of asignaciones) {
      if (!await this.sedeRepository.buscarPorId(sedeId)) throw new ErrorNoEncontrado('Sede no encontrada.');
    }
    const usuarioExistente = await this.usuarioRepository.buscarPorDni(command.dni.trim());
    if (usuarioExistente) {
      if (usuarioExistente.rol !== RolUsuario.Docente || !usuarioExistente.activo || usuarioExistente.cursoPrincipalId !== cursoId) {
        throw new ErrorConflicto('El DNI ya está registrado con un tipo de cuenta o curso principal distinto.');
      }
      const sedesActuales = await this.docenteRepository.listarSedesActivas(usuarioExistente.id!);
      const sinCambios = asignaciones.every(a => sedesActuales.some(actual => actual.id === a.sedeId && actual.tipoAsignacion === a.tipoAsignacion));
      const vinculado = await this.docenteRepository.vincularSedes(usuarioExistente.id!, asignaciones, command.ejecutor.id);
      if (!vinculado) throw new ErrorNoEncontrado('Docente no encontrado.');
      return { docente: usuarioExistente, resultado: sinCambios ? 'EXISTENTE_SIN_CAMBIOS' : 'VINCULACION' };
    }

    const credenciales = await this.generadorCredenciales.generarParaDni(command.dni.trim());

    const nuevoDocente = Usuario.crearDocente({
      nombre: command.nombre.trim(),
      dni: command.dni.trim(),
      correo: credenciales.correo,
      passwordHash: credenciales.passwordHash,
      cursoPrincipalId: cursoId,
    });

    return { docente: await this.docenteRepository.registrarNuevo(nuevoDocente, asignaciones, command.ejecutor.id), resultado: 'NUEVO' };
  }
}

function esTipoAsignacionActiva(valor: unknown): valor is AsignacionDocenteSede['tipoAsignacion'] {
  return valor === TipoAsignacionDocente.TitularTeoria || valor === TipoAsignacionDocente.SeminarioRefuerzo;
}

function normalizarIdSede(valor: unknown): string | null {
  if (typeof valor !== 'string' || !/^\d+$/.test(valor)) return null;
  const id = Number(valor);
  return Number.isSafeInteger(id) && id > 0 ? String(id) : null;
}
