import { EstadoEntregaPregunta } from './version-pregunta';
import { CandidataSeleccion, CursoSimulacroBanco, VersionPregunta } from './version-pregunta';

export type MimeEntregaPregunta =
  | 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
  | 'application/pdf';

export interface EntregaPregunta {
  id: string;
  sedeId: string;
  cursoId: string;
  simulacroId: string;
  docenteId: string;
  archivo: string;
  mime: MimeEntregaPregunta;
  claveIdempotencia: string;
  huellaSha256: string;
  estado: EstadoEntregaPregunta['estado'];
  motivoError: string | null;
}

export interface PropuestaEntregaPregunta {
  id: string;
  /** Número leído del documento de origen; no equivale a una clave confirmada ni a una posición RF50. */
  numeroDocumento?: number;
  claveDetectada?: 'A' | 'B' | 'C' | 'D' | 'E' | null;
  contenido: Record<string, unknown>;
  estado: 'PENDIENTE_VALIDACION' | 'VALIDADA' | 'RECHAZADA';
}

export interface EntregaPreguntasRepository {
  permiteEntrega(sedeId: string, cursoId: string, simulacroId: string): Promise<boolean>;
  buscarPorClave(sedeId: string, claveIdempotencia: string): Promise<EntregaPregunta | null>;
  registrar(entrega: EntregaPregunta): Promise<{ entrega: EntregaPregunta; duplicada: boolean }>;
  buscar(id: string): Promise<EntregaPregunta | null>;
  listar(sedeIds: string[] | null, simulacroId: string, docenteId?: string): Promise<EntregaPregunta[]>;
  configurarCantidad(sedeId: string, simulacroId: string, cursoId: string, cantidad: number): Promise<void>;
  prepararSeleccion(simulacroId: string, cursoId: string): Promise<CursoSimulacroBanco>;
  sedeSimulacro(simulacroId: string): Promise<string | null>;
  consultarPropuestas(entregaId: string): Promise<PropuestaEntregaPregunta[]>;
  validarPropuesta(entregaId: string, propuestaId: string, docenteId: string, contenido: import('./pregunta').ContenidoPregunta, preguntaId: string): Promise<void>;
  rechazarPropuesta(entregaId: string, propuestaId: string, docenteId: string): Promise<void>;
  reclamarParaProceso(id: string): Promise<EntregaPregunta | null>;
  guardarPropuestas(id: string, propuestas: PropuestaEntregaPregunta[], textoExtraido?: string): Promise<void>;
  marcarError(id: string, motivoSeguro: string): Promise<void>;
  guardarVersionNueva(version: VersionPregunta): Promise<void>;
  validarVersion(preguntaId: string, numeroVersion: number, docenteId: string, fecha: Date): Promise<VersionPregunta>;
  guardarSeleccionCurso(curso: CursoSimulacroBanco, ids: string[]): Promise<void>;
  publicar(simulacroId: string, administradorId?: string): Promise<void>;
  listarCandidatas(sedeId: string, cursoId: string): Promise<CandidataSeleccion[]>;
  versionActualPregunta(id: string): Promise<VersionPregunta | null>;
  simulacrosDisponibles(sedeId: string, cursoId: string): Promise<{ id: string; nombre: string; duracionMinutos: number; cantidadPreguntas: number }[]>;
}
