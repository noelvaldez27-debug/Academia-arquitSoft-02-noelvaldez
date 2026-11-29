import { Router } from 'express';
import type { MiddlewareAutenticacion } from './autenticacion.middleware';
import { ErrorAccesoDenegado, ErrorValidacion, RolUsuario } from '../dominio';
import type { ListarOpcionesEstudiantesUseCase } from '../aplicacion/listar-opciones-estudiantes.use-case';

export function crearRutasOpcionesEstudiantes(
  middleware: MiddlewareAutenticacion,
  caso: ListarOpcionesEstudiantesUseCase,
): Router {
  const router = Router();
  router.get('/estudiantes/opciones', middleware.autenticar,
    middleware.requerirRol(RolUsuario.Administrador), async (req, res) => {
      try {
        const usuario = req.usuario;
        const resultado = await caso.ejecutar(usuario && {
          id: usuario.id,
          rol: usuario.rol,
          sedeId: usuario.sedeId,
          alcanceAdministrador: usuario.alcanceAdministrador,
        });
        res.status(200).json(resultado);
      } catch (error) {
        if (error instanceof ErrorAccesoDenegado) res.status(403).json({ error: error.message });
        else if (error instanceof ErrorValidacion) res.status(400).json({ error: error.message });
        else res.status(500).json({ error: 'Error interno del servidor.' });
      }
    });
  return router;
}
