import type { ContenidoPregunta } from '../dominio/pregunta';

export interface PreguntaTextoSimulacro {
  orden: number;
  categoriaId: string;
  contenido: ContenidoPregunta;
  revisionExplicita: true;
  actualidad?: { fuenteUrl: string; publicadaEn: Date; sustento: string };
}

export interface CargaTextoSimulacroPort {
  cargar(input: { simulacroId: string; sedeId: string; actorId: string; preguntas: PreguntaTextoSimulacro[] }):
    Promise<{ total: 100; duracionMinutos: number; preguntaIds: string[]; duplicada: boolean }>;
}
