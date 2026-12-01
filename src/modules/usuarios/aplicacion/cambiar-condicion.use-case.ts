import { AlcanceAdministrador, RolUsuario } from '../dominio';
import { EjecutorAccion } from './registrar-estudiante.command';

export class CambiarCondicionUseCase {
  ejecutar(actor: EjecutorAccion | undefined) {
    if (actor?.rol !== RolUsuario.Administrador ||
      (actor.alcanceAdministrador !== AlcanceAdministrador.General &&
        (actor.alcanceAdministrador !== AlcanceAdministrador.Sede || !actor.sedeId))) return 403;
    return 409;
  }
}
