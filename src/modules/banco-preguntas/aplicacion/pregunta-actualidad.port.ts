import { AmbitoActualidad, PreguntaActualidad } from '../dominio/pregunta-actualidad';

export interface PreguntaActualidadRepository {
  contextoSimulacro(simulacroId: string): Promise<{ sedeId: string; publicado: boolean; esDemostracion:boolean } | null>;
  registrarPreguntaActualidad(pregunta: PreguntaActualidad, actorId?:string, esDemostracion?:boolean): Promise<void>;
  listarPreguntasActualidad(sedeId: string): Promise<PreguntaActualidad[]>;
  clasificarPreguntaActualidad(sedeId: string, preguntaId: string, ambito: AmbitoActualidad | null): Promise<void>;
  guardarSeleccionActualidad(simulacroId: string, sedeId: string, ids: string[]): Promise<void>;
}
