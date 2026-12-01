import {
  AlcanceAdministrador,
  DocenteRepository,
  ErrorAccesoDenegado,
  ErrorNoEncontrado,
  ErrorValidacion,
  RolUsuario,
  SedeRepository,
  UsuarioRepository,
} from '../dominio';
import type { CatalogoCursosPort } from './catalogo-cursos.port';
import { TipoAsignacionDocente, type TipoAsignacionDocenteActivo } from '../dominio/docente-repository';

export interface EjecutorGestionDocentes {
  id: string;
  rol: RolUsuario;
  sedeId?: string | null;
  alcanceAdministrador?: AlcanceAdministrador | null;
}

export class GestionarDocentesUseCase {
  constructor(
    private readonly docentes: DocenteRepository,
    private readonly usuarios: UsuarioRepository,
    private readonly sedes: SedeRepository,
    private readonly catalogo: CatalogoCursosPort,
  ) {}

  async vincularSede(docenteId: string, sedeSolicitada: string | undefined, tipoAsignacion: unknown, ejecutor?: EjecutorGestionDocentes) {
    const actor = this.administrador(ejecutor);
    const sedeId = this.resolverSede(actor, sedeSolicitada);
    const tipo = this.tipo(tipoAsignacion);
    await this.verificarDocente(docenteId);
    if (!await this.sedes.buscarPorId(sedeId)) throw new ErrorNoEncontrado('Sede no encontrada.');
    const resultado = await this.docentes.vincularSede(docenteId.trim(), sedeId, tipo, actor.id);
    if (!resultado) throw new ErrorNoEncontrado('Docente no encontrado.');
    return { docenteId: docenteId.trim(), sedeId, resultado };
  }

  async desvincularSede(docenteId: string, sedeSolicitada: string, ejecutor?: EjecutorGestionDocentes) {
    const actor = this.administrador(ejecutor);
    const sedeId = this.resolverSede(actor, sedeSolicitada);
    await this.verificarDocente(docenteId);
    if (!await this.sedes.buscarPorId(sedeId)) throw new ErrorNoEncontrado('Sede no encontrada.');
    const desvinculado = await this.docentes.desvincularSede(docenteId.trim(), sedeId, actor.id);
    if (!desvinculado) throw new ErrorNoEncontrado('No existe un vínculo activo para ese docente y sede.');
    return { docenteId: docenteId.trim(), sedeId, desvinculado: true };
  }

  async cambiarCursoPrincipal(docenteId: string, cursoId: unknown, ejecutor?: EjecutorGestionDocentes) {
    const actor = this.administrador(ejecutor);
    if (actor.alcanceAdministrador !== AlcanceAdministrador.General) {
      throw new ErrorAccesoDenegado('Solo el administrador general puede cambiar el curso principal.');
    }
    if (typeof cursoId !== 'string' || !cursoId.trim() || !await this.catalogo.existeCursoOficial(cursoId.trim())) {
      throw new ErrorValidacion('Selecciona un curso oficial válido.');
    }
    await this.verificarDocente(docenteId);
    const actualizado = await this.docentes.cambiarCursoPrincipal(docenteId.trim(), cursoId.trim());
    if (!actualizado) throw new ErrorNoEncontrado('Docente no encontrado.');
    return { docenteId: docenteId.trim(), cursoPrincipalId: cursoId.trim() };
  }

  async cambiarTipoAsignacion(docenteId: string, sedeSolicitada: string | undefined, tipoAsignacion: unknown, ejecutor?: EjecutorGestionDocentes) {
    const actor = this.administrador(ejecutor);
    const sedeId = this.resolverSede(actor, sedeSolicitada);
    const tipo = this.tipo(tipoAsignacion);
    await this.verificarDocente(docenteId);
    if (!await this.sedes.buscarPorId(sedeId)) throw new ErrorNoEncontrado('Sede no encontrada.');
    const cambiado = await this.docentes.cambiarTipoAsignacion(docenteId.trim(), sedeId, tipo, actor.id);
    if (!cambiado) throw new ErrorNoEncontrado('No existe una asignación clasificada activa para ese docente y sede.');
    return { docenteId: docenteId.trim(), sedeId, tipoAsignacion: tipo };
  }

  async clasificarAsignacion(docenteId: string, sedeSolicitada: string | undefined, tipoAsignacion: unknown, ejecutor?: EjecutorGestionDocentes) {
    const actor = this.administrador(ejecutor);
    const sedeId = this.resolverSede(actor, sedeSolicitada);
    const tipo = this.tipo(tipoAsignacion);
    await this.verificarDocente(docenteId);
    if (!await this.sedes.buscarPorId(sedeId)) throw new ErrorNoEncontrado('Sede no encontrada.');
    const clasificado = await this.docentes.clasificarAsignacion(docenteId.trim(), sedeId, tipo, actor.id);
    if (!clasificado) throw new ErrorNoEncontrado('No existe una asignación pendiente de clasificación para ese docente y sede.');
    return { docenteId: docenteId.trim(), sedeId, tipoAsignacion: tipo };
  }

  private tipo(valor: unknown): TipoAsignacionDocenteActivo {
    if (valor !== TipoAsignacionDocente.TitularTeoria && valor !== TipoAsignacionDocente.SeminarioRefuerzo) {
      throw new ErrorValidacion('Selecciona un tipo de asignación académica válido.');
    }
    return valor;
  }

  private administrador(ejecutor?: EjecutorGestionDocentes): EjecutorGestionDocentes {
    if (ejecutor?.rol !== RolUsuario.Administrador ||
      (ejecutor.alcanceAdministrador !== AlcanceAdministrador.General &&
        ejecutor.alcanceAdministrador !== AlcanceAdministrador.Sede)) {
      throw new ErrorAccesoDenegado('Se requiere un administrador autorizado.');
    }
    if (ejecutor.alcanceAdministrador === AlcanceAdministrador.Sede && !ejecutor.sedeId) {
      throw new ErrorAccesoDenegado('El administrador de sede no tiene una sede asignada.');
    }
    return ejecutor;
  }

  private resolverSede(actor: EjecutorGestionDocentes, sedeSolicitada?: string): string {
    if (actor.alcanceAdministrador === AlcanceAdministrador.Sede) {
      if (sedeSolicitada && String(sedeSolicitada) !== String(actor.sedeId)) {
        throw new ErrorAccesoDenegado('El administrador de sede solo puede gestionar sus propios vínculos.');
      }
      return String(actor.sedeId);
    }
    if (!sedeSolicitada || !/^\d+$/.test(sedeSolicitada) || Number(sedeSolicitada) < 1) {
      throw new ErrorValidacion('Indica una sede válida.');
    }
    return String(Number(sedeSolicitada));
  }

  private async verificarDocente(id: string): Promise<void> {
    if (!id?.trim()) throw new ErrorValidacion('El identificador del docente es obligatorio.');
    const usuario = await this.usuarios.buscarPorId(id.trim());
    if (!usuario || usuario.rol !== RolUsuario.Docente) throw new ErrorNoEncontrado('Docente no encontrado.');
  }
}
