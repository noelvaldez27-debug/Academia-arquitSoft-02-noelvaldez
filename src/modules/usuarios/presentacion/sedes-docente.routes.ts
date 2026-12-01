import { Router } from 'express';
import type { MiddlewareAutenticacion } from './autenticacion.middleware';
import { ErrorAccesoDenegado, RolUsuario } from '../dominio';
import type { ConsultarSedesDocenteUseCase } from '../aplicacion/consultar-sedes-docente.use-case';

export function crearRutasSedesDocente(middleware: MiddlewareAutenticacion, caso: ConsultarSedesDocenteUseCase) {
  const router = Router();
  router.get('/docentes/mis-sedes', middleware.autenticar, async (req, res, next) => {
    try {
      const usuario = req.usuario;
      if (!usuario) { res.status(401).json({ error: 'Acceso no autorizado.' }); return; }
      res.status(200).json(await caso.ejecutar({ id: usuario.id, rol: usuario.rol ?? RolUsuario.Postulante }));
    } catch (error) {
      if (error instanceof ErrorAccesoDenegado) res.status(403).json({ error: error.message });
      else next(error);
    }
  });
  return router;
}
