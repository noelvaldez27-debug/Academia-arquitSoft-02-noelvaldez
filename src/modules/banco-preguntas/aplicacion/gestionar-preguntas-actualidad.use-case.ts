import { ActorBanco } from './actor-banco';
import { PreguntaActualidadRepository } from './pregunta-actualidad.port';
import { AmbitoActualidad, crearPreguntaActualidad, DatosPreguntaActualidad, validarAmbitoActualidad, validarSeleccionActualidad } from '../dominio/pregunta-actualidad';
import { ErrorBancoPreguntas } from '../dominio/errores';

export class GestionarPreguntasActualidadUseCase {
  constructor(
    private readonly repositorio: PreguntaActualidadRepository,
    private readonly generarId: () => string,
    private readonly ahora: () => Date = () => new Date(),
    private readonly demoHabilitado = false,
  ) {}

  async registrar(actor: ActorBanco, simulacroId: string, datos: Omit<DatosPreguntaActualidad, 'sedeId'>) {
    const contexto = await this.contexto(actor, simulacroId, true);
    const pregunta = crearPreguntaActualidad({ ...datos, sedeId: contexto.sedeId }, this.generarId(), this.ahora());
    await this.repositorio.registrarPreguntaActualidad(pregunta,actor.id,contexto.esDemostracion);
    return { id: pregunta.id, categoriaId: 'actualidad' as const, sedeId: pregunta.sedeId, estado: pregunta.estado };
  }

  async registrarDemostracion(actor:ActorBanco,simulacroId:string,datos:Omit<DatosPreguntaActualidad,'sedeId'>) {
    if(!this.demoHabilitado) throw new ErrorBancoPreguntas('acceso','El registro de Actualidad de demostración está deshabilitado.');
    if(actor.permiso!=='sede') throw new ErrorBancoPreguntas('acceso','Solo el administrador de sede puede registrar Actualidad de demostración.');
    const contexto=await this.contexto(actor,simulacroId,true);
    if(!contexto.esDemostracion) throw new ErrorBancoPreguntas('conflicto','Las preguntas demo solo se registran en un simulacro marcado como demostración.');
    const pregunta=crearPreguntaActualidad({...datos,sedeId:contexto.sedeId},this.generarId(),this.ahora());
    await this.repositorio.registrarPreguntaActualidad(pregunta,actor.id,true);
    return {id:pregunta.id,categoriaId:'actualidad' as const,sedeId:pregunta.sedeId,estado:pregunta.estado,esDemostracion:true};
  }

  async listar(actor: ActorBanco, simulacroId: string) {
    const contexto = await this.contexto(actor, simulacroId, false);
    return { categoriaId: 'actualidad' as const, preguntas: await this.repositorio.listarPreguntasActualidad(contexto.sedeId) };
  }

  async seleccionar(actor: ActorBanco, simulacroId: string, ids: string[]) {
    const contexto = await this.contexto(actor, simulacroId, true);
    validarSeleccionActualidad(ids);
    await this.repositorio.guardarSeleccionActualidad(simulacroId, contexto.sedeId, ids);
    return { simulacroId, categoriaId: 'actualidad' as const, preguntas: ids };
  }

  async clasificar(actor: ActorBanco, preguntaId: string, ambito: unknown) {
    if (actor.permiso !== 'sede' || !actor.sedeId) {
      throw new ErrorBancoPreguntas('acceso', 'Solo el administrador de sede puede clasificar Actualidad en su sede.');
    }
    const ambitoValidado: AmbitoActualidad | null = validarAmbitoActualidad(ambito);
    await this.repositorio.clasificarPreguntaActualidad(actor.sedeId, preguntaId, ambitoValidado);
    return { preguntaId, ambito: ambitoValidado };
  }

  private async contexto(actor: ActorBanco, simulacroId: string, editable: boolean) {
    if (actor.permiso !== 'general' && actor.permiso !== 'sede') {
      throw new ErrorBancoPreguntas('acceso', 'Solo los administradores pueden gestionar preguntas de Actualidad.');
    }
    const contexto = await this.repositorio.contextoSimulacro(simulacroId);
    if (!contexto) throw new ErrorBancoPreguntas('no-encontrado', 'Simulacro no encontrado.');
    if (actor.permiso === 'sede' && actor.sedeId !== contexto.sedeId) {
      throw new ErrorBancoPreguntas('no-encontrado', 'Simulacro no encontrado.');
    }
    // RF52/CA-BP20 reserva la preparación y publicación a AS; AG supervisa
    // globalmente en modo lectura.
    if (editable && actor.permiso !== 'sede') {
      throw new ErrorBancoPreguntas('acceso', 'Solo el administrador de sede puede modificar Actualidad.');
    }
    if (editable && contexto.publicado) throw new ErrorBancoPreguntas('conflicto', 'El simulacro publicado no admite cambios.');
    return contexto;
  }
}
