import type { ClaveAlternativa, ContenidoPregunta } from '../dominio/pregunta';

export interface IncorporarCandidataMaterialEntrada {
  materialId: string;
  candidataId: string;
  sedeId: string;
  administradorId: string;
  claveConfirmada: ClaveAlternativa;
  preguntaId: string;
}

export interface IncorporarCandidataMaterialResultado {
  candidataId: string;
  materialId: string;
  preguntaId: string;
  numeroVersion: 1;
  pagina: number | null;
  contenido: ContenidoPregunta;
  duplicada: boolean;
}

export interface IncorporarCandidataMaterialRepository {
  incorporar(entrada: IncorporarCandidataMaterialEntrada): Promise<IncorporarCandidataMaterialResultado>;
}
