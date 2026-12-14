import { Router } from 'express';
import { MiddlewareAutenticacion } from '../../usuarios';
import { GestionarSeleccionSimulacroUseCase } from '../aplicacion/gestionar-seleccion-simulacro.use-case';
import { ErrorBancoPreguntas } from '../dominio/errores';
import { actorBanco } from './actor-banco';
import { parametro, responder } from './responder';
import type { CargarPreguntasTextoSimulacroUseCase } from '../aplicacion/cargar-preguntas-texto-simulacro.use-case';

export function crearRutasSeleccionSimulacro(auth: MiddlewareAutenticacion, casos: GestionarSeleccionSimulacroUseCase,demoHabilitado=false,
  cargaTexto?: CargarPreguntasTextoSimulacroUseCase) {
  const router = Router();
  router.use(auth.autenticar);
  router.put('/simulacros/:simulacroId/ambito-academico', responder(req => {
    const body = req.body ?? {};
    return casos.configurarAmbito(actorBanco(req), parametro(req, 'simulacroId'), body.sedeId, body.cicloId, body.semana);
  }));
  router.post('/simulacros/:simulacroId/demostracion',(req,res,next)=>{
    if(!demoHabilitado) { res.sendStatus(404); return; }
    next();
  },responder(req=>casos.marcarDemostracion(actorBanco(req),parametro(req,'simulacroId'),req.body?.motivo)));
  router.get('/simulacros/:simulacroId/borrador', responder(req =>
    casos.diagnostico(actorBanco(req), parametro(req, 'simulacroId'), String(req.query.sedeId ?? ''))));
  router.get('/simulacros/:simulacroId/borrador/revision', responder(req =>
    casos.revision(actorBanco(req), parametro(req, 'simulacroId'), typeof req.query.sedeId === 'string' ? req.query.sedeId : undefined)));
  if (cargaTexto) router.post('/simulacros/:simulacroId/preguntas-texto', responder(req => {
    const entrada = req.body?.preguntas;
    if (Array.isArray(entrada)) {
      for (const pregunta of entrada) {
        if (pregunta?.actualidad?.publicadaEn && typeof pregunta.actualidad.publicadaEn === 'string') {
          pregunta.actualidad.publicadaEn = new Date(pregunta.actualidad.publicadaEn);
        }
      }
    }
    return cargaTexto.ejecutar(actorBanco(req), parametro(req, 'simulacroId'), entrada);
  }, 201));
  router.put('/simulacros/:simulacroId/borrador/preguntas/:preguntaId', responder(req => casos.corregirPregunta(
    actorBanco(req), parametro(req, 'simulacroId'), parametro(req, 'preguntaId'), req.body?.contenido ?? req.body)));
  router.post('/simulacros/:simulacroId/borrador/preguntas/:preguntaId/versiones/:numero/aprobar', responder(req => {
    const numero=parametro(req,'numero');
    if(!/^[1-9]\d*$/.test(numero)) throw new ErrorBancoPreguntas('validacion','Número de versión no válido.');
    return casos.aprobarPregunta(actorBanco(req),parametro(req,'simulacroId'),parametro(req,'preguntaId'),Number(numero));
  }));
  router.put('/simulacros/:simulacroId/borrador/preguntas/:preguntaId/reemplazo', responder(req =>
    casos.reemplazarPregunta(actorBanco(req),parametro(req,'simulacroId'),parametro(req,'preguntaId'),req.body?.reemplazoId)));
  router.put('/simulacros/:simulacroId/borrador/actualidad/:preguntaId', responder(req => {
    const body=req.body??{};
    return casos.corregirActualidad(actorBanco(req),parametro(req,'simulacroId'),parametro(req,'preguntaId'),{
      enunciado:body.enunciado,alternativas:body.alternativas,correcta:body.correcta,visuales:body.visuales,
      fuenteUrl:body.fuenteUrl,publicadaEn:typeof body.publicadaEn==='string'?new Date(body.publicadaEn):new Date(Number.NaN),sustento:body.sustento,
    });
  }));
  router.post('/simulacros/:simulacroId/borrador/actualidad/:preguntaId/aprobar', responder(req =>
    casos.aprobarActualidad(actorBanco(req),parametro(req,'simulacroId'),parametro(req,'preguntaId'))));
  router.put('/simulacros/:simulacroId/borrador/actualidad/:preguntaId/reemplazo', responder(req =>
    casos.reemplazarActualidad(actorBanco(req),parametro(req,'simulacroId'),parametro(req,'preguntaId'),req.body?.reemplazoId)));
  router.post('/simulacros/:simulacroId/seleccion-automatica', responder(req => {
    const key = req.get('Idempotency-Key');
    if (!key) throw new ErrorBancoPreguntas('validacion', 'Falta el encabezado Idempotency-Key.');
    return casos.solicitar(actorBanco(req), parametro(req, 'simulacroId'), req.body?.sedeId, key,
      req.body?.modo ?? 'DETERMINISTA');
  }, 202));
  router.get('/simulacros/:simulacroId/seleccion-automatica/:solicitudId', responder(req =>
    casos.estado(actorBanco(req), parametro(req, 'simulacroId'), String(req.query.sedeId ?? ''), parametro(req, 'solicitudId'))));
  return router;
}
