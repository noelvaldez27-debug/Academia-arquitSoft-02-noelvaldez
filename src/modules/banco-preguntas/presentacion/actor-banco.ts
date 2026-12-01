import { Request } from 'express';
import { AlcanceAdministrador, RolUsuario } from '../../usuarios';
import { ActorBanco } from '../aplicacion/actor-banco';

export function actorBanco(req: Request): ActorBanco {
  const usuario = req.usuario;
  if (usuario?.rol === RolUsuario.Administrador && usuario.alcanceAdministrador === AlcanceAdministrador.General) {
    return { id: usuario.id, permiso: 'general', sedeId: usuario.sedeId };
  }
  if (usuario?.rol === RolUsuario.Administrador && usuario.alcanceAdministrador === AlcanceAdministrador.Sede) {
    return { id: usuario.id, permiso: 'sede', sedeId: usuario.sedeId };
  }
  if (usuario?.rol === RolUsuario.Docente) return { id: usuario.id, permiso: 'docente', sedeId: usuario.sedeId };
  return { id: usuario?.id ?? '', permiso: 'ninguno', sedeId: usuario?.sedeId ?? null };
}
