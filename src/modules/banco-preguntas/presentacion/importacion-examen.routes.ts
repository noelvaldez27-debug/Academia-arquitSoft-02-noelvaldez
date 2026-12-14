import { Router } from 'express';
import multer from 'multer';
import type { MiddlewareAutenticacion } from '../../usuarios';
import type { AlmacenArchivos } from '../../../compartido/aplicacion/almacen-archivos';
import type { SubirEntregaAdministrativaPdfUseCase } from '../aplicacion/subir-entrega-administrativa-pdf.use-case';
import type { GestionarEntregaAdministrativaPdfUseCase } from '../aplicacion/gestionar-entrega-administrativa-pdf.use-case';
import type { ConfirmarImportacionExamenUseCase } from '../aplicacion/confirmar-importacion-examen.use-case';
import type { ImportacionExamenPort } from '../aplicacion/confirmar-importacion-examen.port';
import { actorBanco } from './actor-banco';
import { ErrorBancoPreguntas } from '../dominio/errores';
import { responder,parametro } from './responder';

const archivo=multer({storage:multer.memoryStorage(),limits:{fileSize:20*1024*1024,files:1,fields:0}}).single('archivo');
const uuid=(v:string)=>/^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i.test(v);

/** Modalidad independiente de materiales semanales; comparte extracción/outbox administrativo existentes. */
export function crearRutasImportacionExamen(auth:MiddlewareAutenticacion,subir:SubirEntregaAdministrativaPdfUseCase,
  gestionar:GestionarEntregaAdministrativaPdfUseCase,repo:ImportacionExamenPort,
  confirmar:ConfirmarImportacionExamenUseCase,almacen:AlmacenArchivos,habilitada=false):Router {
  const r=Router();r.use(auth.autenticar);
  if(!habilitada)return r;
  r.post('/simulacros/:simulacroId/importaciones-examen-pdf',(req,res,next)=>archivo(req,res,e=>{
    if(e){const excedido=e instanceof multer.MulterError&&e.code==='LIMIT_FILE_SIZE';
      res.status(400).json({error:excedido?'El PDF supera el límite de 20 MiB.':'Adjunta un PDF válido dentro del límite de 20 MiB.'});return;}next();
  }),responder(async req=>{
    const actor=actorBanco(req);
    if(actor.permiso!=='sede'||!actor.sedeId)throw new ErrorBancoPreguntas('acceso','Solo el administrador de sede puede importar un examen en su sede.');
    if(!req.file)throw new ErrorBancoPreguntas('validacion','Adjunta el examen integral PDF.');
    const resultado=await subir.ejecutar(actor,{simulacroId:parametro(req,'simulacroId'),nombre:req.file.originalname,
      archivo:req.file.buffer,clave:req.header('Idempotency-Key')??''});
    const registro=await repo.registrar({entregaId:resultado.entrega.datos.id,simulacroId:resultado.entrega.datos.simulacroId,
      sedeId:actor.sedeId,administradorId:actor.id,sha256:resultado.entrega.datos.sha256,versionExtractor:'pdf-spatial-2'});
    return {id:registro.id,estado:resultado.entrega.estado,duplicada:resultado.duplicada||registro.duplicada};
  },202));
  r.get('/importaciones-examen-pdf/:id',responder(async req=>{
    const actor=actorBanco(req);if(actor.permiso!=='sede'&&actor.permiso!=='general')throw new ErrorBancoPreguntas('acceso','Solo administración puede consultar importaciones.');
    const item=await repo.consultar(parametro(req,'id'),actor.permiso==='sede'&&actor.sedeId?[actor.sedeId]:null);
    if(!item)throw new ErrorBancoPreguntas('no-encontrado','Importación no encontrada.');
    // Nunca exponer la clave detectada/confirmada por esta consulta.
    return {...item,propuestas:item.propuestas.map((p:any)=>{const {correcta,...contenido}=p.contenido as any;return {...p,
      claveDetectada:p.claveDetectada??correcta??null,contenido};})};
  }));
  r.put('/importaciones-examen-pdf/:id/revision',responder(req=>{
    const actor=actorBanco(req);if(actor.permiso!=='sede'||!actor.sedeId)
      throw new ErrorBancoPreguntas('acceso','Solo AS puede guardar revisión en su sede.');
    const entrada=req.body?.preguntas;
    if(!Array.isArray(entrada)||entrada.length>500)throw new ErrorBancoPreguntas('validacion','Envía hasta 500 revisiones de propuestas.');
    if(new Set(entrada.map((p:any)=>p?.propuestaId)).size!==entrada.length)
      throw new ErrorBancoPreguntas('validacion','No repitas propuestas en el lote de revisión.');
    const preguntas=entrada.map((p:any)=>{
      if(!p||typeof p.propuestaId!=='string'||typeof p.categoriaId!=='string'||!Number.isInteger(p.orden)||typeof p.revisionExplicita!=='boolean'||typeof p.advertenciasResueltas!=='boolean'||
        (p.claveConfirmada!=null&&!['A','B','C','D','E'].includes(p.claveConfirmada))||!p.contenido||typeof p.contenido!=='object')
        throw new ErrorBancoPreguntas('validacion','Cada revisión requiere candidata, categoría, posición y contenido.');
      return {propuestaId:p.propuestaId,categoriaId:p.categoriaId,orden:p.orden,claveConfirmada:p.claveConfirmada??null,contenido:p.contenido,
        revisionExplicita:p.revisionExplicita,advertenciasResueltas:p.advertenciasResueltas};
    });
    return repo.guardarRevision({importacionId:parametro(req,'id'),sedeId:actor.sedeId,actorId:actor.id,preguntas});
  }));
  r.delete('/importaciones-examen-pdf/:id/propuestas',responder(req=>{
    const actor=actorBanco(req);if(actor.permiso!=='sede'||!actor.sedeId)
      throw new ErrorBancoPreguntas('acceso','Solo AS puede descartar propuestas en su sede.');
    const propuestaIds=req.body?.propuestaIds;
    if(!Array.isArray(propuestaIds)||propuestaIds.length<1||propuestaIds.length>500||propuestaIds.some((id:any)=>typeof id!=='string'))
      throw new ErrorBancoPreguntas('validacion','Indica entre 1 y 500 propuestas para descartar.');
    return repo.descartarPropuestas({importacionId:parametro(req,'id'),sedeId:actor.sedeId,actorId:actor.id,propuestaIds});
  }));
  r.delete('/importaciones-examen-pdf/:id',responder(req=>{
    const actor=actorBanco(req);if(actor.permiso!=='sede'||!actor.sedeId)
      throw new ErrorBancoPreguntas('acceso','Solo AS puede cancelar una importación de su sede.');
    return repo.cancelar({importacionId:parametro(req,'id'),sedeId:actor.sedeId,actorId:actor.id});
  }));
  r.post('/importaciones-examen-pdf/:id/reprocesar',responder(req=>{
    const actor=actorBanco(req);if(actor.permiso!=='sede'||!actor.sedeId)
      throw new ErrorBancoPreguntas('acceso','Solo el administrador de sede puede solicitar un reprocesamiento.');
    return repo.reprocesar({importacionId:parametro(req,'id'),sedeId:actor.sedeId,actorId:actor.id,versionExtractor:'pdf-spatial-3'});
  },202));
  r.get('/importaciones-examen-pdf/:id/archivo',responder(async(req,res)=>{
    const actor=actorBanco(req);if(actor.permiso!=='sede'&&actor.permiso!=='general')throw new ErrorBancoPreguntas('acceso','Solo administración puede consultar el original.');
    const imp=await repo.consultar(parametro(req,'id'),actor.permiso==='sede'&&actor.sedeId?[actor.sedeId]:null);
    if(!imp)throw new ErrorBancoPreguntas('no-encontrado','Importación no encontrada.');
    const original=await gestionar.archivoOriginal(actor,imp.entregaId);
    const contenido=await almacen.obtener(original.ruta);
    res.type('application/pdf').setHeader('Cache-Control','private, no-store').setHeader('X-Content-Type-Options','nosniff').send(contenido);
    return undefined;
  }));
  r.post('/importaciones-examen-pdf/:id/confirmar',responder(req=>{
    const entrada=req.body?.preguntas;
    if(!Array.isArray(entrada))throw new ErrorBancoPreguntas('validacion','Envía la revisión agrupada de las 100 preguntas.');
    const seleccion=entrada.map((p:any)=>{
      if(!p||typeof p.propuestaId!=='string'||!Number.isInteger(p.orden)||typeof p.categoriaId!=='string'||
        !['A','B','C','D','E'].includes(p.claveConfirmada))
        throw new ErrorBancoPreguntas('validacion','Cada pregunta requiere propuesta, posición, categoría y clave confirmada A–E.');
      return {propuestaId:p.propuestaId,orden:p.orden,categoriaId:p.categoriaId,claveConfirmada:p.claveConfirmada};
    });
    const actor=actorBanco(req);
    if(actor.permiso!=='sede'||!actor.sedeId)throw new ErrorBancoPreguntas('acceso','Solo el administrador de sede puede confirmar una importación.');
    return repo.consultar(parametro(req,'id'),[actor.sedeId]).then(item=>{
      if(!item)throw new ErrorBancoPreguntas('no-encontrado','Importación no encontrada.');
      const preguntas=seleccion.map(p=>{
        const guardada=item.propuestas.find((x:any)=>x.id===p.propuestaId);
        if(!guardada||guardada.orden!==p.orden||guardada.categoriaId!==p.categoriaId||guardada.claveConfirmadaBorrador!==p.claveConfirmada)
          throw new ErrorBancoPreguntas('conflicto','La revisión persistida cambió; vuelve a cargar el borrador antes de confirmar.');
        return {propuestaId:p.propuestaId,orden:p.orden,categoriaId:p.categoriaId,revisionExplicita:Boolean(guardada.revisionExplicita),
          advertenciasResueltas:Boolean(guardada.advertenciasResueltas),contenido:{...guardada.contenido,correcta:p.claveConfirmada}};
      });
      return confirmar.ejecutar(actor,parametro(req,'id'),item.simulacroId,preguntas);
    });
  },201));
  return r;
}
