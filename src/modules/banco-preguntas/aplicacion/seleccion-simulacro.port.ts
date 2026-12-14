import { diagnosticarBorradorIntegral } from '../dominio/distribucion-simulacro-integral';
import { ContenidoPregunta } from '../dominio/pregunta';
import { DatosPreguntaActualidad } from '../dominio/pregunta-actualidad';

export type DiagnosticoBorrador = ReturnType<typeof diagnosticarBorradorIntegral> & {
  simulacroId: string;
  sedeId: string;
  cicloId: string | null;
  semana: number | null;
  ambitoConfigurado: boolean;
  cuotasConfiguradas: boolean;
  seleccionesFueraDeSemana: number;
  publicable: boolean;
};

export type ModoSeleccionSimulacro = 'IA' | 'DETERMINISTA';

export interface SeleccionSimulacroRepository {
  marcarBorradorDemostracion?(simulacroId:string,sedeId:string,actorId:string,motivo:string):Promise<{esDemostracion:true;yaMarcado:boolean}>;
  configurarAmbito(simulacroId: string, sedeId: string, cicloId: string, semana: number): Promise<void>;
  diagnostico(simulacroId: string, sedeId: string): Promise<DiagnosticoBorrador>;
  solicitar(simulacroId: string, sedeId: string, claveIdempotencia: string, modo?: ModoSeleccionSimulacro): Promise<{ solicitudId: string; estado: string; duplicada: boolean; modo?: ModoSeleccionSimulacro }>;
  estado(simulacroId: string, sedeId: string, solicitudId: string): Promise<unknown>;
  revision(simulacroId: string, sedeId?: string): Promise<unknown>;
  corregirPregunta(simulacroId: string, sedeId: string, preguntaId: string, contenido: ContenidoPregunta, actorId: string): Promise<{ numeroVersion: number }>;
  aprobarPregunta(simulacroId: string, sedeId: string, preguntaId: string, numeroVersion: number, actorId: string): Promise<void>;
  reemplazarPregunta(simulacroId: string, sedeId: string, preguntaId: string, reemplazoId: string, actorId: string): Promise<void>;
  corregirActualidad(simulacroId: string, sedeId: string, preguntaId: string, datos: Omit<DatosPreguntaActualidad, 'sedeId'>, actorId: string): Promise<{ preguntaId: string; numeroVersion: number }>;
  aprobarActualidad(simulacroId: string, sedeId: string, preguntaId: string, actorId: string): Promise<void>;
  reemplazarActualidad(simulacroId: string, sedeId: string, preguntaId: string, reemplazoId: string, actorId: string): Promise<void>;
}
