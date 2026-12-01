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
import type { DocenteRepository } from '../dominio/docente-repository';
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
    if (command.sedeIds !== undefined && (!Array.isArray(command.sedeIds) ||
        command.sedeIds.some(id => typeof id !== 'string' || !/^\d+$/.test(id)) ||
        new Set(command.sedeIds).size !== command.sedeIds.length)) {
      throw new ErrorValidacion('La selección de sedes no es válida.');
    }
    let sedeIds: string[];
    if (general) {
      if (!Array.isArray(command.sedeIds) || command.sedeIds.length === 0) {
        throw new ErrorValidacion('Selecciona al menos una sede para el docente.');
      }
      sedeIds = command.sedeIds;
    } else {
      const sedePropia = String(command.ejecutor!.sedeId);
      if (command.sedeIds?.some(id => String(id) !== sedePropia)) {
        throw new ErrorAccesoDenegado('El administrador de sede solo puede asignar su propia sede.');
      }
      sedeIds = [sedePropia];
    }
    for (const id of sedeIds) {
      if (!await this.sedeRepository.buscarPorId(id)) throw new ErrorNoEncontrado('Sede no encontrada.');
    }
    const usuarioExistente = await this.usuarioRepository.buscarPorDni(command.dni.trim());
    if (usuarioExistente) {
      if (usuarioExistente.rol !== RolUsuario.Docente || usuarioExistente.cursoPrincipalId !== cursoId) {
        throw new ErrorConflicto('El DNI ya está registrado con un tipo de cuenta o curso principal distinto.');
      }
      const vinculado = await this.docenteRepository.vincularSedes(usuarioExistente.id!, sedeIds);
      if (!vinculado) throw new ErrorNoEncontrado('Docente no encontrado.');
      return usuarioExistente;
    }

    const credenciales = await this.generadorCredenciales.generarParaDni(command.dni.trim());

    const nuevoDocente = Usuario.crearDocente({
      nombre: command.nombre.trim(),
      dni: command.dni.trim(),
      correo: credenciales.correo,
      passwordHash: credenciales.passwordHash,
      cursoPrincipalId: cursoId,
    });

    return this.docenteRepository.registrarNuevo(nuevoDocente, sedeIds);
  }
}
