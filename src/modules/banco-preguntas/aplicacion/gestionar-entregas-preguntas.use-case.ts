import { ContenidoPregunta } from '../dominio/pregunta';
import { EntregaPregunta, EntregaPreguntasRepository } from '../dominio/entrega-preguntas-repository';
import { crearVersionPregunta } from '../dominio/version-pregunta';
import { ErrorBancoPreguntas } from '../dominio/errores';
import { ActorBanco } from './actor-banco';

type RepositorioEntregas = Pick<EntregaPreguntasRepository,
  'buscar' | 'listar' | 'consultarPropuestas' | 'validarPropuesta' | 'rechazarPropuesta' |
  'configurarCantidad' | 'prepararSeleccion' | 'sedeSimulacro' | 'listarCandidatas' |
  'guardarSeleccionCurso' | 'publicar' | 'versionActualPregunta' | 'guardarVersionNueva' | 'validarVersion' |
  'simulacrosDisponibles'>;

export class GestionarEntregasPreguntasUseCase {
  constructor(
    private readonly repositorio: RepositorioEntregas,
    private readonly generarId: () => string,
    private readonly titularVigente: (docenteId: string, sedeId: string, cursoId: string) => Promise<boolean> = async () => false,
    private readonly sedesTitulares: (docenteId: string) => Promise<{ id: string; nombre: string }[]> = async () => [],
    private readonly cursoPrincipal: (docenteId: string) => Promise<string | null> = async () => null,
  ) {}

  async sedesDocente(actor: ActorBanco) {
    if (actor.permiso !== 'docente') throw new ErrorBancoPreguntas('acceso', 'Solo docentes pueden consultar sus sedes titulares.');
    return this.sedesTitulares(actor.id);
  }

  async simulacrosDocente(actor: ActorBanco, sedeId: string) {
    const cursoId = actor.permiso === 'docente' ? await this.cursoPrincipal(actor.id) : null;
    if (!cursoId || !/^\d+$/.test(sedeId) || !await this.titularVigente(actor.id, sedeId, cursoId)) {
      throw new ErrorBancoPreguntas('acceso', 'No tienes una asignación titular vigente para esa sede.');
    }
    return this.repositorio.simulacrosDisponibles(sedeId, cursoId);
  }

  async listar(actor: ActorBanco, simulacroId: string, sedeSolicitada?: string) {
    if (actor.permiso !== 'docente' && actor.permiso !== 'sede' && actor.permiso !== 'general') {
      throw new ErrorBancoPreguntas('acceso', 'No tienes permiso para consultar entregas.');
    }
    const sedeIds = actor.permiso === 'docente' ? null : this.sedesAdministrador(actor, sedeSolicitada, false);
    const docenteId = actor.permiso === 'docente' ? actor.id : undefined;
    const entregas = await this.repositorio.listar(sedeIds, simulacroId, docenteId);
    return { datos: await Promise.all(entregas.map(entrega => this.detalleVisible(actor, entrega))), pagina: 1, hayMas: false };
  }

  async consultar(actor: ActorBanco, id: string) {
    const entrega = await this.obtenerAutorizada(actor, id);
    return this.detalleVisible(actor, entrega);
  }

  async archivoOriginal(actor: ActorBanco, id: string) {
    const entrega = await this.obtenerAutorizada(actor, id);
    return { rutaAlmacenada: entrega.archivo, mime: entrega.mime };
  }

  async validar(actor: ActorBanco, entregaId: string, propuestaId: string, contenido: ContenidoPregunta) {
    const entrega = await this.obtenerAutorizada(actor, entregaId);
    if (actor.permiso !== 'docente' || entrega.docenteId !== actor.id) {
      throw new ErrorBancoPreguntas('acceso', 'Solo el docente responsable puede validar la clave de su pregunta.');
    }
    const preguntaId = this.generarId();
    await this.repositorio.validarPropuesta(entregaId, propuestaId, actor.id, contenido, preguntaId);
    return { propuestaId, preguntaId, estado: 'VALIDADA' as const };
  }

  async rechazar(actor: ActorBanco, entregaId: string, propuestaId: string) {
    const entrega = await this.obtenerAutorizada(actor, entregaId);
    if (actor.permiso !== 'docente' || entrega.docenteId !== actor.id) {
      throw new ErrorBancoPreguntas('acceso', 'Solo el docente responsable puede revisar esta entrega.');
    }
    await this.repositorio.rechazarPropuesta(entregaId, propuestaId, actor.id);
    return { propuestaId, estado: 'RECHAZADA' as const };
  }

  async crearVersion(actor: ActorBanco, preguntaId: string, contenido: ContenidoPregunta) {
    if (actor.permiso !== 'docente') throw new ErrorBancoPreguntas('acceso', 'Solo el docente responsable puede solicitar una nueva versión.');
    const actual = await this.repositorio.versionActualPregunta(preguntaId);
    if (!actual) throw new ErrorBancoPreguntas('no-encontrado', 'Pregunta no encontrada.');
    if (!actual.sedeId || !await this.titularVigente(actor.id, actual.sedeId, actual.cursoId)) {
      throw new ErrorBancoPreguntas('acceso', 'Se requiere una asignación titular vigente para esta pregunta.');
    }
    const version = crearVersionPregunta(actual, contenido, actor.id);
    await this.repositorio.guardarVersionNueva(version);
    return { preguntaId, numeroVersion: version.numeroVersion, estado: version.estado };
  }

  async validarVersion(actor: ActorBanco, preguntaId: string, numeroVersion: number) {
    if (actor.permiso !== 'docente') throw new ErrorBancoPreguntas('acceso', 'Solo el docente responsable puede validar una versión.');
    const actual = await this.repositorio.versionActualPregunta(preguntaId);
    if (!actual?.sedeId || !await this.titularVigente(actor.id, actual.sedeId, actual.cursoId)) {
      throw new ErrorBancoPreguntas('acceso', 'Se requiere una asignación titular vigente para esta pregunta.');
    }
    const validada = await this.repositorio.validarVersion(preguntaId, numeroVersion, actor.id, new Date());
    return { preguntaId, numeroVersion: validada.numeroVersion, estado: validada.estado };
  }

  async cantidad(actor: ActorBanco, sedeId: string, simulacroId: string, cursoId: string, cantidad: number) {
    this.sedeEscritura(actor, sedeId);
    await this.repositorio.configurarCantidad(sedeId, simulacroId, cursoId, cantidad);
    return { simulacroId, cursoId, cantidad };
  }

  async candidatas(actor: ActorBanco, simulacroId: string, cursoId: string) {
    const curso = await this.repositorio.prepararSeleccion(simulacroId, cursoId);
    this.sedesAdministrador(actor, curso.sedeId, true);
    return { cantidad: curso.cantidad, seleccion: curso.seleccion,
      preguntas: (await this.repositorio.listarCandidatas(curso.sedeId, cursoId)).map(({ correcta: _correcta, ...pregunta }) => pregunta) };
  }

  async seleccionar(actor: ActorBanco, simulacroId: string, cursoId: string, preguntaIds: string[]) {
    const curso = await this.repositorio.prepararSeleccion(simulacroId, cursoId);
    this.sedeEscritura(actor, curso.sedeId);
    await this.repositorio.guardarSeleccionCurso(curso, preguntaIds);
    return { simulacroId, cursoId, preguntas: preguntaIds };
  }

  async publicar(actor: ActorBanco, simulacroId: string) {
    const sedeId = await this.repositorio.sedeSimulacro(simulacroId);
    if (!sedeId) throw new ErrorBancoPreguntas('conflicto', 'El simulacro histórico no tiene sede clasificable.');
    this.sedeEscritura(actor, sedeId);
    await this.repositorio.publicar(simulacroId, actor.id);
    return { simulacroId, estado: 'PUBLICADO' as const };
  }

  private async obtenerAutorizada(actor: ActorBanco, id: string): Promise<EntregaPregunta> {
    const entrega = await this.repositorio.buscar(id);
    if (!entrega) throw new ErrorBancoPreguntas('no-encontrado', 'Entrega no encontrada.');
    if (actor.permiso === 'docente' && entrega.docenteId === actor.id) return entrega;
    if (actor.permiso === 'general') return entrega;
    if (actor.permiso === 'sede' && actor.sedeId === entrega.sedeId) return entrega;
    throw new ErrorBancoPreguntas('no-encontrado', 'Entrega no encontrada.');
  }

  private async detalleVisible(actor: ActorBanco, entrega: EntregaPregunta) {
    const propuestas = await this.repositorio.consultarPropuestas(entrega.id);
    return {
      id: entrega.id, sedeId: entrega.sedeId, cursoId: entrega.cursoId, simulacroId: entrega.simulacroId,
      docenteId: entrega.docenteId, mime: entrega.mime, estado: entrega.estado, motivoError: entrega.motivoError,
      ...(actor.permiso === 'docente' && entrega.docenteId === actor.id ? {
        propuestas: propuestas.map(({ id, estado, contenido }) => {
          const { correcta: _correcta, ...sinClave } = contenido;
          return { id, estado, contenido: sinClave };
        }),
      } : {}),
    };
  }

  private sedesAdministrador(actor: ActorBanco, solicitada: string | undefined, obligatoria: boolean): string[] | null {
    if (actor.permiso === 'general') {
      if (solicitada && !/^[1-9]\d*$/.test(solicitada)) throw new ErrorBancoPreguntas('validacion', 'Sede no válida.');
      if (obligatoria && !solicitada) throw new ErrorBancoPreguntas('validacion', 'Indica una sede válida.');
      return solicitada ? [solicitada] : null;
    }
    if (actor.permiso === 'sede' && actor.sedeId && (!solicitada || solicitada === actor.sedeId)) {
      return [actor.sedeId];
    }
    throw new ErrorBancoPreguntas('acceso', 'No tienes permiso para operar en esa sede.');
  }

  private sedeEscritura(actor: ActorBanco, sedeId: string): void {
    if (actor.permiso !== 'sede' || !actor.sedeId || actor.sedeId !== sedeId) {
      throw new ErrorBancoPreguntas('acceso', 'Solo el administrador de sede puede modificar simulacros de su sede.');
    }
  }
}
