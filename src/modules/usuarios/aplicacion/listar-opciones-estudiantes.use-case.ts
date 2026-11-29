import { AlcanceAdministrador, ErrorAccesoDenegado, RolUsuario } from '../dominio';
import type { EjecutorListado } from './listar-usuarios.use-case';

export interface OpcionesEstudiantes {
  carreras: string[];
  ciclos: { id: string; nombre: string }[];
}

export interface OpcionesEstudiantesPort {
  listar(sedeId?: string): Promise<OpcionesEstudiantes>;
}

export class ListarOpcionesEstudiantesUseCase {
  constructor(private readonly port: OpcionesEstudiantesPort) {}

  async ejecutar(ejecutor?: EjecutorListado): Promise<OpcionesEstudiantes> {
    if (ejecutor?.rol !== RolUsuario.Administrador) {
      throw new ErrorAccesoDenegado('Acceso denegado: solo los administradores pueden consultar opciones de estudiantes.');
    }
    if (ejecutor.alcanceAdministrador === AlcanceAdministrador.General) return this.port.listar();
    if (ejecutor.alcanceAdministrador === AlcanceAdministrador.Sede && ejecutor.sedeId) {
      return this.port.listar(ejecutor.sedeId);
    }
    throw new ErrorAccesoDenegado('El administrador no tiene una sede autorizada.');
  }
}
