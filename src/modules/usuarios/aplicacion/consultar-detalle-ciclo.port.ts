export interface ConteoCiclo {
  total: number;
  activos: number;
  archivados: number;
}

export interface ConteoCicloPorSede extends ConteoCiclo {
  sedeId: string;
  sedeNombre: string;
}

export interface ConteoCicloPorCarrera extends ConteoCiclo {
  carrera: string;
}

export interface DetalleCiclo {
  id: string;
  nombre: string;
  iniciaEl: string;
  terminaEl: string;
  cerradoEn: string | null;
  matricula: ConteoCiclo;
  porSede: ConteoCicloPorSede[];
  porCarrera: ConteoCicloPorCarrera[];
}

export interface ConsultarDetalleCicloPort {
  consultar(id: string, sedeId?: string): Promise<DetalleCiclo | null>;
}
