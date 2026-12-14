import { Router } from 'express';
import { MiddlewareAutenticacion } from '../../usuarios';
import { GestionarPreguntasActualidadUseCase } from '../aplicacion/gestionar-preguntas-actualidad.use-case';
import { actorBanco } from './actor-banco';
import { parametro, responder } from './responder';
import { ErrorBancoPreguntas } from '../dominio/errores';

export function crearRutasActualidad(auth: MiddlewareAutenticacion, casos: GestionarPreguntasActualidadUseCase,demoHabilitado=false) {
  const router = Router();
  router.use(auth.autenticar);
  router.post('/simulacros/:simulacroId/actualidad/preguntas', responder(req => {
    const body = req.body ?? {};
    return casos.registrar(actorBanco(req), parametro(req, 'simulacroId'), {
      enunciado: body.enunciado, alternativas: body.alternativas, correcta: body.correcta,
      visuales: body.visuales, fuenteUrl: body.fuenteUrl,
      ambito: body.ambito,
      publicadaEn: typeof body.publicadaEn === 'string' ? new Date(body.publicadaEn) : new Date(Number.NaN),
      sustento: body.sustento,
    });
  }, 201));
  router.post('/simulacros/:simulacroId/actualidad/preguntas/demostracion',(req,res,next)=>{
    if(!demoHabilitado) { res.sendStatus(404); return; }
    next();
  },responder(req=>{
    const body=req.body??{};
    return casos.registrarDemostracion(actorBanco(req),parametro(req,'simulacroId'),{
      enunciado:body.enunciado,alternativas:body.alternativas,correcta:body.correcta,visuales:body.visuales,
      fuenteUrl:body.fuenteUrl,ambito:body.ambito,
      publicadaEn:typeof body.publicadaEn==='string'?new Date(body.publicadaEn):new Date(Number.NaN),sustento:body.sustento,
    });
  },201));
  router.get('/simulacros/:simulacroId/actualidad/preguntas', responder(req =>
    casos.listar(actorBanco(req), parametro(req, 'simulacroId'))));
  router.put('/actualidad/preguntas/:preguntaId/ambito', responder(req =>
    casos.clasificar(actorBanco(req), parametro(req, 'preguntaId'), req.body?.ambito)));
  router.put('/simulacros/:simulacroId/actualidad/seleccion', responder(req => {
    const ids = req.body?.preguntaIds;
    if (!Array.isArray(ids) || ids.some((id: unknown) => typeof id !== 'string')) {
      throw new ErrorBancoPreguntas('validacion', 'Indica una lista válida de preguntas de Actualidad.');
    }
    return casos.seleccionar(actorBanco(req), parametro(req, 'simulacroId'), ids);
  }));
  return router;
}
