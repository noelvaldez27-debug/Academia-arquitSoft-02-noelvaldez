export interface PreguntaCuadernillo {
  enunciado: string;
  alternativas: Record<'A' | 'B' | 'C' | 'D' | 'E', string>;
  tema?: string | null;
}

export interface CursoCuadernillo {
  id: string;
  nombre: string;
  preguntas: PreguntaCuadernillo[];
}

export interface Cuadernillo {
  simulacroId: string;
  nombre: string;
  sedeId: string;
  publicado: boolean;
  cursos: CursoCuadernillo[];
}

export interface RepositorioCuadernillo {
  consultar(simulacroId: string, sedeId?: string): Promise<Cuadernillo | null>;
}

export interface GeneradorCuadernillo {
  generar(cuadernillo: Cuadernillo): Promise<Buffer>;
}
