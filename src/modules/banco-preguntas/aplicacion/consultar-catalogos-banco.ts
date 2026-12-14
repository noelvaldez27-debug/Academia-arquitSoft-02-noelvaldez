import type { ActorBanco } from './actor-banco';
import { requerirGeneral } from './gestionar-preguntas.use-case';
import { ErrorBancoPreguntas } from '../dominio/errores';

export interface OpcionesPagina { pagina: number; limite: number; q: string }
export interface ResumenSeparata { id: string; cursoId: string; estado: string; mime: string }
export interface CursoAsignadoDocente { id: string; nombre: string }

export class ConsultarCatalogosBanco {
  constructor(private readonly consultas: {
    separatas(docenteId: string | null, cursoId: string, estado: string, opciones: OpcionesPagina): Promise<ResumenSeparata[]>;
    cursos(opciones: OpcionesPagina): Promise<{ id: string; nombre: string }[]>;
    simulacros(opciones: OpcionesPagina): Promise<{ id: string; nombre: string; duracionMinutos: number;
      preguntas: string[]; sedeId?: string | null; inicioProgramado?: Date | null; finProgramado?: Date | null }[]>;
    simulacrosDocente?(cursoId: string, opciones: OpcionesPagina): Promise<{
      id: string; nombre: string; duracionMinutos: number; cantidadPreguntas: number;
    }[]>;
    simulacrosOpciones?(opciones: OpcionesPagina, sedeId?: string): Promise<{
      id: string; nombre: string; duracionMinutos: number; cantidadPreguntas: number; sedeId: string;
      inicioProgramado: Date | null; finProgramado: Date | null; cicloId: string | null; semana: number | null;
      puedeEditar: boolean; puedeEliminar: boolean;
    }[]>;
    temasDocente?(cursoId: string): Promise<{ id: string; nombre: string }[]>;
    preguntasDocente?(cursoId: string): Promise<{ id: string; enunciado: string; temaId: string | null }[]>;
    docentes(curso: string, opciones: OpcionesPagina): Promise<{ id: string }[]>;
  }, private readonly accesoDocente: (docenteId: string, cursoId?: string) => Promise<boolean> = async () => false,
  private readonly consultarCursoDocente: (docenteId: string) => Promise<CursoAsignadoDocente | null> = async () => null) {}

  cursos(actor: ActorBanco, opciones: OpcionesPagina) {
    if (actor.permiso === 'ninguno') throw new ErrorBancoPreguntas('acceso', 'Se requiere un administrador o docente.');
    return this.pagina(this.consultas.cursos(opciones), opciones);
  }

  simulacros(actor: ActorBanco, opciones: OpcionesPagina) {
    requerirGeneral(actor);
    return this.pagina(this.consultas.simulacros(opciones), opciones);
  }

  simulacrosOpciones(actor: ActorBanco, opciones: OpcionesPagina) {
    if (actor.permiso !== 'general' && actor.permiso !== 'sede') {
      throw new ErrorBancoPreguntas('acceso', 'Se requiere un administrador para consultar opciones de simulacros.');
    }
    if (!this.consultas.simulacrosOpciones) {
      throw new ErrorBancoPreguntas('acceso', 'Las opciones de simulacro no están disponibles.');
    }
    if (actor.permiso === 'sede' && !actor.sedeId) {
      throw new ErrorBancoPreguntas('acceso', 'La sesión no tiene una sede vigente.');
    }
    return this.pagina(this.consultas.simulacrosOpciones(opciones,
      actor.permiso === 'sede' ? actor.sedeId! : undefined), opciones);
  }

  async simulacrosDocente(actor: ActorBanco, opciones: OpcionesPagina) {
    if (actor.permiso !== 'docente') throw new ErrorBancoPreguntas('acceso', 'Solo el docente puede consultar simulacros de su curso.');
    const curso = await this.consultarCursoDocente(actor.id);
    if (!curso || !this.consultas.simulacrosDocente) {
      throw new ErrorBancoPreguntas('acceso', 'No tienes un curso y vínculo de sede activos.');
    }
    return this.pagina(this.consultas.simulacrosDocente(curso.id, opciones), opciones);
  }

  async temasDocente(actor: ActorBanco) {
    const curso = await this.cursoActivoDocente(actor);
    if (!this.consultas.temasDocente) throw new ErrorBancoPreguntas('acceso', 'Los temas del curso no están disponibles.');
    return this.consultas.temasDocente(curso.id);
  }

  async preguntasDocente(actor: ActorBanco) {
    const curso = await this.cursoActivoDocente(actor);
    if (!this.consultas.preguntasDocente) throw new ErrorBancoPreguntas('acceso', 'Las preguntas del curso no están disponibles.');
    return this.consultas.preguntasDocente(curso.id);
  }

  private async cursoActivoDocente(actor: ActorBanco): Promise<CursoAsignadoDocente> {
    if (actor.permiso !== 'docente') throw new ErrorBancoPreguntas('acceso', 'Solo el docente puede consultar opciones de su curso.');
    const curso = await this.consultarCursoDocente(actor.id);
    if (!curso) throw new ErrorBancoPreguntas('acceso', 'No tienes un curso y vínculo de sede activos.');
    return curso;
  }

  docentes(actor: ActorBanco, curso: string, opciones: OpcionesPagina) {
    requerirGeneral(actor);
    return this.pagina(this.consultas.docentes(curso, opciones), opciones);
  }

  async miCurso(actor: ActorBanco): Promise<CursoAsignadoDocente> {
    if (actor.permiso !== 'docente') throw new ErrorBancoPreguntas('acceso', 'Solo docentes pueden consultar su curso asignado.');
    const curso = await this.consultarCursoDocente(actor.id);
    if (!curso) throw new ErrorBancoPreguntas('acceso', 'No tienes un curso activo asignado.');
    return curso;
  }

  async separatas(actor: ActorBanco, cursoId: string, estado: string, opciones: OpcionesPagina) {
    if (actor.permiso === 'ninguno' || actor.permiso === 'sede') throw new ErrorBancoPreguntas('acceso', 'No puedes consultar separatas.');
    if (actor.permiso === 'docente' && !await this.accesoDocente(actor.id, cursoId || undefined)) {
      throw new ErrorBancoPreguntas('acceso', 'Se requiere un vínculo docente activo.');
    }
    return this.pagina(this.consultas.separatas(actor.permiso === 'docente' ? actor.id : null, cursoId, estado, opciones), opciones);
  }

  private async pagina<T>(consulta: Promise<T[]>, { pagina, limite }: OpcionesPagina) {
    const filas = await consulta;
    return { datos: filas.slice(0, limite), pagina, hayMas: filas.length > limite };
  }
}
