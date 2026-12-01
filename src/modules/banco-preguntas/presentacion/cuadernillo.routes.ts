import { Router } from 'express';
import { MiddlewareAutenticacion } from '../../usuarios';
import { DescargarCuadernilloUseCase } from '../aplicacion/descargar-cuadernillo.use-case';
import { actorBanco } from './actor-banco';
import { parametro, responder } from './responder';

export function crearRutasCuadernillo(caso: DescargarCuadernilloUseCase, auth: MiddlewareAutenticacion): Router {
  const router = Router();
  router.use(auth.autenticar);
  router.get('/simulacros/:simulacroId/cuadernillo.pdf', responder(async (req, res) => {
    const pdf = await caso.ejecutar(actorBanco(req), parametro(req, 'simulacroId'));
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', 'attachment; filename="cuadernillo.pdf"');
    res.setHeader('Cache-Control', 'no-store');
    res.send(pdf);
    return undefined;
  }));
  return router;
}
