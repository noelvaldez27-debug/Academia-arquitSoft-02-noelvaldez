import { ErrorBancoPreguntas } from '../dominio/errores';
import { ActorBanco } from './actor-banco';
import { ModoSeleccionSimulacro, SeleccionSimulacroRepository } from './seleccion-simulacro.port';
import { ContenidoPregunta } from '../dominio/pregunta';
import { DatosPreguntaActualidad } from '../dominio/pregunta-actualidad';

export class GestionarSeleccionSimulacroUseCase {
  constructor(private readonly repo: SeleccionSimulacroRepository,private readonly demoHabilitado=false) {}

  async marcarDemostracion(actor:ActorBanco,simulacroId:string,motivo:unknown) {
    if(!this.demoHabilitado) throw new ErrorBancoPreguntas('acceso','La clasificación de simulacros demo está deshabilitada.');
    const sedeId=this.adminEscritura(actor);
    if(typeof motivo!=='string'||motivo.trim().length<10||motivo.trim().length>500)
      throw new ErrorBancoPreguntas('validacion','Indica un motivo de demostración de 10 a 500 caracteres.');
    if(!this.repo.marcarBorradorDemostracion) throw new ErrorBancoPreguntas('conflicto','La clasificación demo no está disponible.');
    return {simulacroId,...await this.repo.marcarBorradorDemostracion(simulacroId,sedeId,actor.id,motivo)};
  }

  async configurarAmbito(actor: ActorBanco, simulacroId: string, sedeId: string, cicloId: string, semana: number) {
    this.adminEscritura(actor, sedeId);
    if (!/^[1-9]\d*$/.test(sedeId) || !/^[0-9a-f-]{36}$/i.test(cicloId) || !Number.isInteger(semana) || semana < 1 || semana > 60) {
      throw new ErrorBancoPreguntas('validacion', 'Sede, ciclo o semana inválidos.');
    }
    await this.repo.configurarAmbito(simulacroId, sedeId, cicloId, semana);
    return { simulacroId, sedeId, cicloId, semana };
  }

  async diagnostico(actor: ActorBanco, simulacroId: string, sedeId: string) {
    this.adminLectura(actor, sedeId);
    return this.repo.diagnostico(simulacroId, sedeId);
  }

  async solicitar(actor: ActorBanco, simulacroId: string, sedeId: string, claveIdempotencia: string,
    modo: ModoSeleccionSimulacro = 'DETERMINISTA') {
    this.adminEscritura(actor, sedeId);
    if (typeof claveIdempotencia !== 'string' || !claveIdempotencia.trim() || claveIdempotencia.length > 128) {
      throw new ErrorBancoPreguntas('validacion', 'Se requiere una clave de idempotencia válida.');
    }
    if (modo !== 'IA' && modo !== 'DETERMINISTA') {
      throw new ErrorBancoPreguntas('validacion', 'El modo de selección debe ser IA o DETERMINISTA.');
    }
    return this.repo.solicitar(simulacroId, sedeId, claveIdempotencia.trim(), modo);
  }

  async estado(actor: ActorBanco, simulacroId: string, sedeId: string, solicitudId: string) {
    this.adminLectura(actor, sedeId);
    return this.repo.estado(simulacroId, sedeId, solicitudId);
  }

  async revision(actor: ActorBanco, simulacroId: string, sedeId?: string) {
    this.adminLectura(actor, sedeId);
    return this.repo.revision(simulacroId, actor.permiso === 'sede' ? actor.sedeId! : sedeId);
  }

  async corregirPregunta(actor: ActorBanco, simulacroId: string, preguntaId: string, contenido: ContenidoPregunta) {
    const sedeId = this.adminEscritura(actor);
    const resultado = await this.repo.corregirPregunta(simulacroId, sedeId, preguntaId, contenido, actor.id);
    return { simulacroId, preguntaId, ...resultado, estado: 'PENDIENTE_VALIDACION' as const };
  }

  async aprobarPregunta(actor: ActorBanco, simulacroId: string, preguntaId: string, numeroVersion: number) {
    const sedeId = this.adminEscritura(actor);
    if (!Number.isSafeInteger(numeroVersion) || numeroVersion < 1) throw new ErrorBancoPreguntas('validacion', 'La versión indicada no es válida.');
    await this.repo.aprobarPregunta(simulacroId, sedeId, preguntaId, numeroVersion, actor.id);
    return { simulacroId, preguntaId, numeroVersion, estado: 'VALIDADA' as const };
  }

  async reemplazarPregunta(actor: ActorBanco, simulacroId: string, preguntaId: string, reemplazoId: string) {
    const sedeId = this.adminEscritura(actor);
    if (typeof reemplazoId !== 'string' || !reemplazoId.trim()) throw new ErrorBancoPreguntas('validacion','Indica una pregunta de reemplazo válida.');
    await this.repo.reemplazarPregunta(simulacroId, sedeId, preguntaId, reemplazoId, actor.id);
    return { simulacroId, preguntaId, reemplazoId, reemplazada: true };
  }

  async corregirActualidad(actor: ActorBanco, simulacroId: string, preguntaId: string, datos: Omit<DatosPreguntaActualidad, 'sedeId'>) {
    const sedeId = this.adminEscritura(actor);
    const resultado = await this.repo.corregirActualidad(simulacroId, sedeId, preguntaId, datos, actor.id);
    return { simulacroId, ...resultado, estado: 'PENDIENTE_VALIDACION' as const };
  }

  async aprobarActualidad(actor: ActorBanco, simulacroId: string, preguntaId: string) {
    const sedeId = this.adminEscritura(actor);
    await this.repo.aprobarActualidad(simulacroId, sedeId, preguntaId, actor.id);
    return { simulacroId, preguntaId, estado: 'VALIDADA' as const };
  }

  async reemplazarActualidad(actor: ActorBanco, simulacroId: string, preguntaId: string, reemplazoId: string) {
    const sedeId = this.adminEscritura(actor);
    if (typeof reemplazoId !== 'string' || !reemplazoId.trim()) throw new ErrorBancoPreguntas('validacion','Indica una pregunta de reemplazo válida.');
    await this.repo.reemplazarActualidad(simulacroId, sedeId, preguntaId, reemplazoId, actor.id);
    return { simulacroId, preguntaId, reemplazoId, reemplazada: true };
  }

  private adminLectura(actor: ActorBanco, sedeId?: string) {
    if (actor.permiso === 'sede' && actor.sedeId && (!sedeId || actor.sedeId === sedeId)) return;
    if (actor.permiso === 'general' && (!sedeId || /^[1-9]\d*$/.test(sedeId))) return;
    throw new ErrorBancoPreguntas('acceso', 'No tienes permiso para consultar el borrador fuera de tu ámbito.');
  }

  private adminEscritura(actor: ActorBanco, sedeId?: string): string {
    if (actor.permiso !== 'sede' || !actor.sedeId || (sedeId && actor.sedeId !== sedeId)) {
      throw new ErrorBancoPreguntas('acceso', 'Solo el administrador de sede puede modificar el borrador de su sede.');
    }
    return actor.sedeId;
  }
}
