import { ConfiguracionSimulacro, Curso, Pregunta } from './pregunta';

export interface PreguntaRepository {
  curso(id: string): Promise<Curso | null>;
  guardarCurso(curso: Curso): Promise<void>;
  buscar(id: string): Promise<Pregunta | null>;
  listar(cursoId: string, filtros?: FiltrosListadoPreguntas): Promise<ListadoPreguntas>;
  guardar(pregunta: Pregunta): Promise<void>;
  guardarSimulacro(configuracion: ConfiguracionSimulacro): Promise<void>;
  buscarSimulacro(id: string): Promise<ConfiguracionSimulacro | null>;
}

export interface FiltrosListadoPreguntas {
  sedeId?: string;
  pagina: number;
  limite: number;
  q: string;
  temaId?: string;
  habilitada?: boolean;
}

export interface ListadoPreguntas {
  datos: Pregunta[];
  pagina: number;
  limite: number;
  total: number;
  hayMas: boolean;
}
