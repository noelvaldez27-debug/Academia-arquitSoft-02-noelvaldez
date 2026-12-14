import { Router } from 'express';
import { GestionarSimulacrosUseCase } from '../aplicacion/gestionar-simulacros.use-case';
import { actorBanco } from './actor-banco';
import { parametro, responder } from './responder';
import { ProgramarSimulacroUseCase } from '../aplicacion/programar-simulacro.use-case';

export function crearRutasSimulacros(casos: GestionarSimulacrosUseCase, programar: ProgramarSimulacroUseCase): Router {
  const router = Router();
  router.post('/simulacros', responder(req => casos.guardar(actorBanco(req), req.body), 201));
  router.put('/simulacros/:id', responder(req => casos.guardar(actorBanco(req), req.body, parametro(req, 'id'))));
  router.put('/simulacros/:id/programacion', responder(req =>
    programar.ejecutar(actorBanco(req), parametro(req, 'id'), req.body)));
  router.get('/simulacros/:id', responder(req => {
    return casos.configuracion(actorBanco(req), parametro(req, 'id'));
  }));
  router.delete('/simulacros/:id', responder(req => casos.retirarBorrador(actorBanco(req), parametro(req, 'id'))));
  return router;
}
