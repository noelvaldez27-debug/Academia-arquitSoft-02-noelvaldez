import { ErrorBancoPreguntas } from '../dominio/errores';
import { ClaveAlternativa, ConfiguracionSimulacro, VisualesPregunta } from '../dominio/pregunta';
import { PreguntaRepository } from '../dominio/pregunta-repository';
import { ActorBanco } from './actor-banco';

export interface SimulacroParaRendicion {
  id: string;
  nombre: string;
  duracionMinutos: number;
  sedeId: string | null;
  inicioProgramado: Date | null;
  finProgramado: Date | null;
  preguntas: { id: string; cursoId: string; enunciado: string; alternativas: Record<ClaveAlternativa, string>; visuales?: VisualesPregunta }[];
}

export interface ConsultaSimulacros {
  consultar(id: string): Promise<SimulacroParaRendicion>;
}

export interface ConsultaClavesSimulacro {
  clave(id: string): Promise<{ preguntaId: string; correcta: ClaveAlternativa }[]>;
}

export type ResultadoEdicionBorrador = 'actualizado' | 'no-encontrado' | 'conflicto';
export interface GestionBorradoresSimulacro {
  actualizar(entrada: { id: string; sedeId: string; actorId: string; nombre: string; duracionMinutos: number }): Promise<ResultadoEdicionBorrador>;
  retirar(entrada: { id: string; sedeId: string; actorId: string }): Promise<ResultadoEdicionBorrador>;
}

export class GestionarSimulacrosUseCase implements ConsultaSimulacros, ConsultaClavesSimulacro {
  constructor(private readonly banco: PreguntaRepository, private readonly generarId: () => string,
    private readonly gestionBorradores?: GestionBorradoresSimulacro) {}

  async guardar(actor: ActorBanco, entrada: Omit<ConfiguracionSimulacro, 'id' | 'preguntas'> & { preguntas?: string[] }, id?: string) {
    const sede = actor.permiso === 'sede' && actor.sedeId &&
      (!entrada.sedeId || entrada.sedeId === actor.sedeId) ? actor.sedeId : undefined;
    if (!sede) throw new ErrorBancoPreguntas('acceso', 'Solo el administrador de sede puede configurar simulacros de su sede.');
    const sedeId = sede;
    if (sedeId !== undefined && (typeof sedeId !== 'string' || !/^[1-9]\d*$/.test(sedeId))) {
      throw new ErrorBancoPreguntas('validacion', 'Sede no válida.');
    }
    const nombre = typeof entrada?.nombre === 'string' ? entrada.nombre.trim() : '';
    const duracionMinutos = entrada?.duracionMinutos;
    const preguntasEntrada = entrada?.preguntas;
    const preguntas = Array.isArray(preguntasEntrada) ? preguntasEntrada : [];
    if (!nombre || !Number.isSafeInteger(duracionMinutos) || duracionMinutos <= 0 || duracionMinutos > 2147483647 ||
        (!id && !Array.isArray(preguntasEntrada)) || (preguntasEntrada !== undefined && !Array.isArray(preguntasEntrada)) ||
        (!preguntas.length && !sedeId) ||
        preguntas.some(pregunta => typeof pregunta !== 'string' || !pregunta.trim()) ||
        new Set(preguntas).size !== preguntas.length) {
      throw new ErrorBancoPreguntas('validacion', 'Indica un nombre, una duración positiva y preguntas distintas en el orden deseado.');
    }
    if (id) {
      const existente = await this.banco.buscarSimulacro(id);
      if (!existente) throw new ErrorBancoPreguntas('no-encontrado', 'Simulacro no encontrado.');
      if (existente.sedeId && sedeId && existente.sedeId !== sedeId) {
        throw new ErrorBancoPreguntas('conflicto', 'No se puede mover un simulacro entre sedes.');
      }
      if (!this.gestionBorradores) throw new ErrorBancoPreguntas('conflicto', 'La edición segura de borradores no está disponible.');
      const resultado = await this.gestionBorradores.actualizar({ id, sedeId, actorId: actor.id, nombre, duracionMinutos });
      this.validarResultadoBorrador(resultado);
      return { ...existente, nombre, duracionMinutos, sedeId };
    }
    const configuracion = { id: this.generarId(), nombre, duracionMinutos, preguntas: [...preguntas], sedeId };
    if (preguntas.length) await this.preguntasDisponibles(configuracion);
    await this.banco.guardarSimulacro(configuracion);
    return configuracion;
  }

  async consultar(id: string): Promise<SimulacroParaRendicion> {
    const configuracion = await this.obtener(id);
    const preguntas = await this.preguntasDisponibles(configuracion);
    return {
      id, nombre: configuracion.nombre, duracionMinutos: configuracion.duracionMinutos,
      sedeId: configuracion.sedeId ?? null, inicioProgramado: configuracion.inicioProgramado ?? null,
      finProgramado: configuracion.finProgramado ?? null,
      preguntas: preguntas.map(({ id: preguntaId, cursoId, enunciado, alternativas, visuales }) => ({
        id: preguntaId, cursoId, enunciado, alternativas, ...(visuales && { visuales }),
      })),
    };
  }

  async configuracion(actor: ActorBanco, id: string): Promise<ConfiguracionSimulacro> {
    const configuracion = await this.obtener(id);
    if (actor.permiso === 'general') return configuracion;
    if (actor.permiso === 'sede' && actor.sedeId && configuracion.sedeId === actor.sedeId) return configuracion;
    if (actor.permiso === 'sede') throw new ErrorBancoPreguntas('no-encontrado', 'Simulacro no encontrado.');
    throw new ErrorBancoPreguntas('acceso', 'Solo administradores pueden consultar la configuración del simulacro.');
  }

  async retirarBorrador(actor: ActorBanco, id: string) {
    const sedeId = actor.permiso === 'sede' && actor.sedeId ? actor.sedeId : undefined;
    if (!sedeId || !/^\d+$/.test(sedeId) || !/^\d+$/.test(actor.id)) {
      throw new ErrorBancoPreguntas('acceso', 'Solo el administrador de sede puede retirar borradores de su sede.');
    }
    if (!this.gestionBorradores) throw new ErrorBancoPreguntas('conflicto', 'El retiro seguro de borradores no está disponible.');
    const resultado = await this.gestionBorradores.retirar({ id, sedeId, actorId: actor.id });
    this.validarResultadoBorrador(resultado);
    return { id, eliminado: true };
  }

  private validarResultadoBorrador(resultado: ResultadoEdicionBorrador): void {
    if (resultado === 'no-encontrado') throw new ErrorBancoPreguntas('no-encontrado', 'Simulacro no encontrado.');
    if (resultado === 'conflicto') throw new ErrorBancoPreguntas('conflicto',
      'El simulacro no se puede editar o retirar porque está publicado, tiene intentos/resultados o mantiene una operación activa.');
  }

  async clave(id: string) {
    const preguntas = await this.preguntasDisponibles(await this.obtener(id));
    return preguntas.map(({ id: preguntaId, correcta }) => ({ preguntaId, correcta }));
  }

  private async obtener(id: string): Promise<ConfiguracionSimulacro> {
    const configuracion = await this.banco.buscarSimulacro(id);
    if (!configuracion) throw new ErrorBancoPreguntas('no-encontrado', 'Simulacro no encontrado.');
    return configuracion;
  }

  private async preguntasDisponibles(configuracion: ConfiguracionSimulacro) {
    const preguntas = await Promise.all(configuracion.preguntas.map(id => this.banco.buscar(id)));
    return preguntas.map(pregunta => {
      if (!pregunta?.habilitada) {
        throw new ErrorBancoPreguntas('conflicto', 'La selección incluye preguntas que no están aprobadas y habilitadas.');
      }
      if (configuracion.sedeId && pregunta.sedeId !== configuracion.sedeId) {
        throw new ErrorBancoPreguntas('conflicto', 'La selección incluye preguntas de otra sede o sin clasificación.');
      }
      return pregunta;
    });
  }
}
