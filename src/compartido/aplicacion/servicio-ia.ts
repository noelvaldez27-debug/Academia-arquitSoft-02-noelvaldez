/**
 * Alternativa de una pregunta propuesta por IA.
 */
export interface AlternativaPropuesta {
  texto: string;
  esCorrecta: boolean;
}

/**
 * Pregunta propuesta generada por IA a partir de una separata.
 * Referencia: ADR-010, ADR-011, patrones-de-diseno.md.
 */
export interface PreguntaPropuesta {
  enunciado: string;
  alternativas: AlternativaPropuesta[];
  explicacion?: string;
}

/**
 * Puerto compartido para el servicio de inteligencia artificial.
 * Referencia: ADR-010, ADR-011, DA11.
 */
export interface AdjuntoLecturaIA {
  mime: 'image/jpeg' | 'image/png' | 'application/pdf';
  contenido: Uint8Array;
}

/** Datos mínimos de una candidata elegible. Nunca incluye alternativas ni clave. */
export interface CandidataSeleccionIA {
  referencia: string;
  enunciado: string;
  tema: string;
  dificultad?: string;
  /** Fecha pública de publicación, solo para priorizar actualidad cuando está disponible. */
  fechaPublicacion?: string;
  /** Clasificación explícita de una pregunta de Actualidad; ausente significa desconocido. */
  ambito?: 'REGIONAL' | 'NACIONAL' | 'INTERNACIONAL';
}

export interface SolicitudSeleccionIA {
  curso: string;
  temasPlanificados: string[];
  cantidad: number;
  candidatas: CandidataSeleccionIA[];
}

export interface ServicioIA {
  leerAdjunto(adjunto: AdjuntoLecturaIA): Promise<string>;
  proponer(texto: string, curso: string): Promise<PreguntaPropuesta[]>;
  seleccionarIdentificadores(solicitud: SolicitudSeleccionIA): Promise<string[]>;
  recomendar(cursosDebiles: string[], contexto?: { desempeno: number; temas: string[] }[]): Promise<string>;
}
