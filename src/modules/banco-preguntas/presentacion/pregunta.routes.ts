import { Router } from 'express';
import { MiddlewareAutenticacion } from '../../usuarios';
import { ErrorBancoPreguntas } from '../dominio/errores';
import { GestionarPreguntasUseCase } from '../aplicacion/gestionar-preguntas.use-case';
import { actorBanco } from './actor-banco';
import { parametro, responder } from './responder';
import { paginaBanco } from './catalogos.routes';

export function crearRutasPreguntas(casos: GestionarPreguntasUseCase, auth: MiddlewareAutenticacion): Router {
  const router = Router();
  router.use(auth.autenticar);
  router.post('/cursos', responder(req => casos.guardarCurso(actorBanco(req), req.body?.nombre), 201));
  router.get('/cursos/:cursoId/preguntas', responder(req => {
    const temaId = req.query.temaId;
    const estado = req.query.habilitada;
    if ((temaId !== undefined && (typeof temaId !== 'string' || temaId.length > 160)) ||
        (estado !== undefined && estado !== 'true' && estado !== 'false')) {
      throw new ErrorBancoPreguntas('validacion', 'Los filtros de preguntas no son válidos.');
    }
    return casos.listar(actorBanco(req), parametro(req, 'cursoId'), {
      ...paginaBanco(req),
      ...(temaId ? { temaId } : {}),
      ...(estado !== undefined ? { habilitada: estado === 'true' } : {}),
    });
  }));
  router.post('/cursos/:cursoId/preguntas', responder(req => casos.crear(actorBanco(req), parametro(req, 'cursoId'), req.body), 201));
  router.put('/preguntas/:id', responder(req => casos.editar(actorBanco(req), parametro(req, 'id'), req.body ?? {})));
  return router;
}
