import { EjecutorAccion } from './registrar-estudiante.command';

export interface RegistrarDocenteCommand {
  nombre: string;
  dni: string;
  cursoPrincipalId: string;
  sedeIds?: string[];
  ejecutor?: EjecutorAccion;
}
