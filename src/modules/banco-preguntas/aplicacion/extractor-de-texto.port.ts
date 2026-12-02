export interface ExtractorDeTextoPort {
  extraer(contenido: Buffer): Promise<string>;
  /** Estructura determinista reservada al flujo confidencial de preguntas. */
  extraerParaPreguntas?(contenido: Buffer): Promise<string>;
}
