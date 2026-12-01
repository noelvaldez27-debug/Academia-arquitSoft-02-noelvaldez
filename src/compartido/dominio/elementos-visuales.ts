export type ClaveVisual = 'A' | 'B' | 'C' | 'D' | 'E';

export type ElementoVisualPregunta =
  | { tipo: 'formula' | 'diagrama-textual'; texto: string }
  | { tipo: 'tabla'; filas: string[][] }
  | { tipo: 'imagen' | 'diagrama'; mime: 'image/png' | 'image/jpeg'; datos: string; textoAlternativo: string };

export interface VisualesPregunta {
  enunciado?: ElementoVisualPregunta[];
  alternativas?: Partial<Record<ClaveVisual, ElementoVisualPregunta[]>>;
}
