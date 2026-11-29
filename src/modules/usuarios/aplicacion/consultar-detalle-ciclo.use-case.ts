import { AlcanceAdministrador, ErrorAccesoDenegado, ErrorNoEncontrado, ErrorValidacion, RolUsuario } from '../dominio';
import type { EjecutorListado } from './listar-usuarios.use-case';
import type { ConsultarDetalleCicloPort, DetalleCiclo } from './consultar-detalle-ciclo.port';

export interface ConsultarDetalleCicloQuery {
  id: string;
  sedeId?: string;
  ejecutor?: EjecutorListado;
}

export class ConsultarDetalleCicloUseCase {
  constructor(private readonly port: ConsultarDetalleCicloPort) {}

  async ejecutar(query: ConsultarDetalleCicloQuery): Promise<DetalleCiclo> {
    const actor = query.ejecutor;
    if (actor?.rol !== RolUsuario.Administrador) {
      throw new ErrorAccesoDenegado('Acceso denegado: solo administradores pueden consultar ciclos.');
    }

    let sedeId: string | undefined;
    if (actor.alcanceAdministrador === AlcanceAdministrador.General) {
      sedeId = query.sedeId;
    } else if (actor.alcanceAdministrador === AlcanceAdministrador.Sede && actor.sedeId) {
      if (query.sedeId && String(query.sedeId) !== String(actor.sedeId)) {
        throw new ErrorAccesoDenegado('Acceso denegado: solo puede consultar los datos de su sede.');
      }
      sedeId = actor.sedeId;
    } else {
      throw new ErrorAccesoDenegado('El administrador no tiene un alcance de sede válido.');
    }

    if (sedeId !== undefined && (!/^\d+$/.test(sedeId) || !Number.isSafeInteger(Number(sedeId)) || Number(sedeId) < 1)) {
      throw new ErrorValidacion('La sede solicitada no es válida.');
    }

    const detalle = await this.port.consultar(query.id, sedeId);
    if (!detalle) throw new ErrorNoEncontrado('Ciclo académico no encontrado.');
    return detalle;
  }
}
