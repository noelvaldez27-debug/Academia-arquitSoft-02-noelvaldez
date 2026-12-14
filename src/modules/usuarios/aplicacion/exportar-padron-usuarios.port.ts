export interface FilaExportacionEstudiante {
  dni: string;
  nombre: string;
  carrera: string;
  sede: string;
  cicloAcademico: string;
  estado: string;
}

export interface FilaExportacionDocente {
  dni: string;
  nombre: string;
  curso: string;
  tipoAsignacion: string;
  sede: string;
  estado: string;
}

export interface GeneradorPadronExcelPort {
  estudiantes(filas: FilaExportacionEstudiante[]): Promise<Buffer>;
  docentes(filas: FilaExportacionDocente[]): Promise<Buffer>;
}
