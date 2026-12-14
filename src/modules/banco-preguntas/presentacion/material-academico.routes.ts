import { Router } from 'express';
import multer from 'multer';
import type { MiddlewareAutenticacion } from '../../usuarios';
import { MaterialAcademicoUseCase } from '../aplicacion/material-academico.use-case';
import { GestionExtraccionMaterialUseCase } from '../aplicacion/gestion-extraccion-material.use-case';
import { IncorporarCandidataMaterialUseCase } from '../aplicacion/incorporar-candidata-material.use-case';
import { ErrorBancoPreguntas } from '../dominio/errores';
import { actorBanco, } from '../presentacion/actor-banco';
import { responder } from './responder';
import { parametro } from './responder';

const cargar = multer({ storage: multer.memoryStorage(), limits: { fileSize: 20 * 1024 * 1024, files: 1, fields: 5, fieldSize: 512 } });
const queryTexto = (v: unknown, max=120) => typeof v === 'string' ? v.trim().slice(0,max) : undefined;
const semana = (v: unknown) => v === undefined ? undefined : typeof v === 'string' && /^[1-9]\d?$/.test(v) ? Number(v) : NaN;
const fechaQuery = (v:unknown) => v===undefined?undefined:typeof v==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&!Number.isNaN(Date.parse(v))?v:(()=>{throw new ErrorBancoPreguntas('validacion','La fecha debe tener formato AAAA-MM-DD.');})();

export function crearRutasMaterialAcademico(auth: MiddlewareAutenticacion, casos: MaterialAcademicoUseCase,
  extracciones?: GestionExtraccionMaterialUseCase, incorporaciones?: IncorporarCandidataMaterialUseCase,
  demoHabilitado=false): Router {
  const r=Router(); r.use(auth.autenticar);
  const recibir=(req:any)=>{ if(!req.file) throw new ErrorBancoPreguntas('validacion','Adjunta un archivo PDF, DOCX, JPG o PNG.'); return { nombre:req.file.originalname,contenido:req.file.buffer }; };
  r.post('/materiales', (req,res,next)=>cargar.single('archivo')(req,res,e=>{
    if(e) { res.status(400).json({error:e instanceof multer.MulterError&&e.code==='LIMIT_FILE_SIZE'?'El archivo supera el límite de 20 MB.':'No se pudo recibir el archivo.'}); return; } next();
  }), responder(req=>casos.registrar(actorBanco(req),{
    sedeId:String(req.body?.sedeId??''),cicloId:String(req.body?.cicloId??''),semana:Number(req.body?.semana),temaId:String(req.body?.temaId??''),
  },recibir(req)),201));
  r.post('/materiales/demostracion', (req,res,next)=>{
    if(!demoHabilitado) { res.sendStatus(404); return; }
    cargar.single('archivo')(req,res,e=>{
      if(e) { res.status(400).json({error:e instanceof multer.MulterError&&e.code==='LIMIT_FILE_SIZE'?'El archivo supera el límite de 20 MB.':'No se pudo recibir el archivo.'}); return; } next();
    });
  }, responder(req=>casos.registrarDemostracion(actorBanco(req),{
    cicloId:String(req.body?.cicloId??''),semana:Number(req.body?.semana),temaId:String(req.body?.temaId??''),
  },recibir(req)),201));
  r.get('/materiales',responder(req=>{
    const w=semana(req.query.semana); if(Number.isNaN(w)) throw new ErrorBancoPreguntas('validacion','La semana no es válida.');
    const tipo=queryTexto(req.query.tipoAsignacion,30);
    if(tipo && tipo!=='TITULAR_TEORIA' && tipo!=='SEMINARIO_REFUERZO') throw new ErrorBancoPreguntas('validacion','El tipo de asignación no es válido.');
    const estado=queryTexto(req.query.estado,20);
    if(estado && !['PUBLICADO','REEMPLAZADO','OCULTO','RETIRADO'].includes(estado)) throw new ErrorBancoPreguntas('validacion','El estado no es válido.');
    return casos.listar(actorBanco(req),{cicloId:String(req.query.cicloId??''),sedeId:queryTexto(req.query.sedeId,16),semana:w,
      cursoId:queryTexto(req.query.cursoId,80),docenteId:queryTexto(req.query.docenteId,16),tipoAsignacion:tipo as 'TITULAR_TEORIA'|'SEMINARIO_REFUERZO'|undefined,
      estado,desde:fechaQuery(req.query.desde),hasta:fechaQuery(req.query.hasta),q:queryTexto(req.query.q,100)});
  }));
  r.get('/materiales/seguimiento',responder(req=>{
    const w=semana(req.query.semana); if(Number.isNaN(w)) throw new ErrorBancoPreguntas('validacion','La semana no es válida.');
    const tipo=queryTexto(req.query.tipoAsignacion,30);
    if(tipo&&tipo!=='TITULAR_TEORIA'&&tipo!=='SEMINARIO_REFUERZO') throw new ErrorBancoPreguntas('validacion','El tipo de asignación no es válido.');
    return casos.seguimiento(actorBanco(req),{cicloId:String(req.query.cicloId??''),sedeId:queryTexto(req.query.sedeId,16),semana:w,
      cursoId:queryTexto(req.query.cursoId,80),docenteId:queryTexto(req.query.docenteId,16),tipoAsignacion:tipo as 'TITULAR_TEORIA'|'SEMINARIO_REFUERZO'|undefined,
      estado:queryTexto(req.query.estado,40),desde:fechaQuery(req.query.desde),hasta:fechaQuery(req.query.hasta),q:queryTexto(req.query.q,100)});
  }));
  r.get('/materiales/sede-asignada',responder(req=>casos.sedeAsignada(actorBanco(req))));
  if(extracciones){
    r.get('/materiales/extracciones',responder(req=>{
      const w=semana(req.query.semana);if(Number.isNaN(w))throw new ErrorBancoPreguntas('validacion','La semana no es válida.');
      const estado=queryTexto(req.query.estado,24);
      if(estado&&!['PENDIENTE','PROCESANDO','PROCESADO','CON_OBSERVACIONES','ERROR'].includes(estado))throw new ErrorBancoPreguntas('validacion','El estado de extracción no es válido.');
      return extracciones.listar(actorBanco(req),{sedeId:queryTexto(req.query.sedeId,16),cicloId:queryTexto(req.query.cicloId,64),semana:w,
        cursoId:queryTexto(req.query.cursoId,80),estado});
    }));
    r.get('/materiales/:id/extraccion',responder(req=>extracciones.detalle(actorBanco(req),parametro(req,'id'))));
    r.post('/materiales/:id/extraccion/reintentar',responder(req=>extracciones.reintentar(actorBanco(req),parametro(req,'id'))));
    if(incorporaciones){
      r.post('/materiales/:id/extraccion/candidatas/:candidataId/incorporar',responder(req=>
        incorporaciones.ejecutar(actorBanco(req),parametro(req,'id'),parametro(req,'candidataId'),req.body?.claveConfirmada),201));
    }
  }
  r.get('/materiales/:id/vista-texto',responder(req=>casos.obtenerTextoDocx(actorBanco(req),parametro(req,'id'))));
  r.get('/materiales/:id/archivo',responder(async(req,res)=>{
    const a=await casos.obtenerArchivo(actorBanco(req),parametro(req,'id'));
    const inline=a.mime==='application/pdf'||a.mime==='image/jpeg'||a.mime==='image/png';
    const nombre=encodeURIComponent(a.nombre).replace(/['()]/g,escape);
    res.status(200).setHeader('Content-Type',a.mime).setHeader('Content-Length',String(a.contenido.length))
      .setHeader('Content-Disposition',`${inline?'inline':'attachment'}; filename*=UTF-8''${nombre}`)
      .setHeader('Cache-Control','private, no-store').setHeader('X-Content-Type-Options','nosniff').send(a.contenido);
    return undefined;
  }));
  r.post('/materiales/:id/reemplazo',(req,res,next)=>cargar.single('archivo')(req,res,e=>{
    if(e){res.status(400).json({error:e instanceof multer.MulterError&&e.code==='LIMIT_FILE_SIZE'?'El archivo supera el límite de 20 MB.':'No se pudo recibir el archivo.'});return;}next();
  }),responder(req=>casos.reemplazar(actorBanco(req),parametro(req,'id'),recibir(req)),201));
  r.post('/materiales/:id/preguntas/:preguntaId/versiones/:numero/fuente',responder(req=>{
    const numero=parametro(req,'numero');
    if(!/^[1-9]\d*$/.test(numero))throw new ErrorBancoPreguntas('validacion','Número de versión no válido.');
    return casos.vincularFuentePregunta(actorBanco(req),parametro(req,'id'),parametro(req,'preguntaId'),Number(numero));
  },201));
  r.post('/materiales/:id/ocultar',responder(req=>casos.cambiarEstado(actorBanco(req),parametro(req,'id'),'OCULTO')));
  r.post('/materiales/:id/publicar',responder(req=>casos.cambiarEstado(actorBanco(req),parametro(req,'id'),'PUBLICADO')));
  r.delete('/materiales/:id',responder(req=>casos.cambiarEstado(actorBanco(req),parametro(req,'id'),'RETIRADO')));
  return r;
}
