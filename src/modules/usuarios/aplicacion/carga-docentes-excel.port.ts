export type CategoriaDocenteExcel = 'NUEVO' | 'VINCULACION' | 'EXISTENTE_SIN_CAMBIOS' | 'CONFLICTO' | 'ERROR';
export type EstadoFilaDocenteExcel = 'PREPARADA' | 'PENDIENTE' | 'PROCESADA' | 'CONFLICTO' | 'ERROR';

export interface FilaDocenteExcel {
  numeroFila: number;
  nombre?: string;
  dni?: string;
  cursoPrincipalId?: string;
  cursoNombre?: string;
  tipoAsignacion?: 'TITULAR_TEORIA' | 'SEMINARIO_REFUERZO';
  sedeId?: string;
  sedeNombre?: string;
  categoriaPrevia: CategoriaDocenteExcel;
  estado: EstadoFilaDocenteExcel;
  resultado?: string;
  detalle?: string;
}

export interface CargaDocentesExcel {
  id: string;
  administradorId: string;
  sedeAlcanceId: string | null;
  estado: 'PREPARADA' | 'PENDIENTE' | 'PROCESANDO' | 'COMPLETADA' | 'FALLIDA';
  expiraEn: string;
  totalFilas: number;
}

export interface PersistenciaCargaDocentesExcel {
  crear(id: string, administradorId: string, sedeAlcanceId: string | null, expiraEn: Date, filas: FilaDocenteExcel[]): Promise<void>;
  buscar(id: string): Promise<CargaDocentesExcel | null>;
  filas(id: string, pagina?: number, limite?: number): Promise<{ datos: FilaDocenteExcel[]; total: number }>;
  todas(id: string): Promise<FilaDocenteExcel[]>;
  revalidar(id: string, filas: FilaDocenteExcel[]): Promise<void>;
  confirmar(id: string): Promise<CargaDocentesExcel>;
  reclamar(id: string): Promise<boolean>;
  marcarFila(id: string, numeroFila: number, estado: EstadoFilaDocenteExcel, resultado?: string, detalle?: string): Promise<void>;
  completar(id: string, estado?: 'COMPLETADA' | 'FALLIDA'): Promise<void>;
  listarEnviosPendientes(): Promise<string[]>;
  marcarPublicado(id: string): Promise<void>;
  resumen(id: string, pagina?: number, limite?: number): Promise<Record<string, unknown> | null>;
}

export interface FilaCrudaDocenteExcel { numeroFila: number; dni: string; nombre: string; curso: string; tipo: string; sede?: string }
export interface ResultadoLecturaDocentesExcel { filas: FilaCrudaDocenteExcel[]; errores: Array<{ numeroFila: number; detalle: string }> }
export type LectorDocentesExcel = (archivo: Buffer, opciones?: { sedeObligatoria?: boolean; maxFilas?: number; maxBytes?: number }) => Promise<ResultadoLecturaDocentesExcel>;

export interface EjecutorCargaDocentes { id: string; activo: boolean; rol: string; sedeId: string | null; alcanceAdministrador: string | null }
