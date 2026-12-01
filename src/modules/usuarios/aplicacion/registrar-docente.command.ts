import { EjecutorAccion } from './registrar-estudiante.command';
import type { AsignacionDocenteSedeSolicitud } from '../dominio/docente-repository';

export interface RegistrarDocenteCommand {
  nombre: string;
  dni: string;
  cursoPrincipalId: string;
  asignacionesSede?: AsignacionDocenteSedeSolicitud[];
  ejecutor?: EjecutorAccion;
}
