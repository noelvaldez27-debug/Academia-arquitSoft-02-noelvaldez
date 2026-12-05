import { Router } from 'express';
import multer from 'multer';
import { MiddlewareAutenticacion } from '../../usuarios';
import { AlmacenArchivos } from '../../../compartido/aplicacion/almacen-archivos';
import { SubirEntregaPreguntasUseCase } from '../aplicacion/subir-entrega-preguntas.use-case';
import { GestionarEntregasPreguntasUseCase } from '../aplicacion/gestionar-entregas-preguntas.use-case';
import { ErrorBancoPreguntas } from '../dominio/errores';
import { actorBanco } from './actor-banco';
import { parametro, responder } from './responder';
import { SubirEntregaAdministrativaPdfUseCase } from '../aplicacion/subir-entrega-administrativa-pdf.use-case';
import type { EntregaAdministrativaPdfRepository } from '../dominio/entrega-administrativa-pdf';
import { GestionarEntregaAdministrativaPdfUseCase } from '../aplicacion/gestionar-entrega-administrativa-pdf.use-case';
import { randomUUID } from 'node:crypto';

export function crearRutasEntregaAdministrativaPdf(subir: SubirEntregaAdministrativaPdfUseCase,
  repo: EntregaAdministrativaPdfRepository, maxBytes: number, auth: MiddlewareAutenticacion,
  almacen: AlmacenArchivos, gestionar = new GestionarEntregaAdministrativaPdfUseCase(repo, randomUUID),
  habilitada = process.env.ENTREGAS_ADMINISTRATIVAS_PDF_HABILITADAS === 'true') {
  const router=Router(); router.use(auth.autenticar);
  if (!habilitada) return router;
  const recibir=multer({storage:multer.memoryStorage(),limits:{fileSize:maxBytes,files:1,fields:2}}).single('archivo');
  router.post('/simulacros/:simulacroId/entregas-administrativas-pdf',(req,res,next)=>{
    const actor=actorBanco(req); if(actor.permiso!=='general'&&actor.permiso!=='sede') return res.status(403).json({error:'Solo administradores pueden registrar este documento.'});
    recibir(req,res,e=>e?res.status(400).json({error:'Adjunta un PDF válido dentro del límite permitido.'}):next());
  },responder(req=>{
    if(!req.file) throw new ErrorBancoPreguntas('validacion','Adjunta el documento PDF.');
    return subir.ejecutar(actorBanco(req),{simulacroId:parametro(req,'simulacroId'),sedeSolicitada:typeof req.body.sedeId==='string'?req.body.sedeId:undefined,
      nombre:req.file.originalname,archivo:req.file.buffer,clave:req.header('Idempotency-Key')??''}).then(resultado => ({
        id: resultado.entrega.datos.id, estado: resultado.entrega.estado, duplicada: resultado.duplicada,
      }));
  },202));
  router.get('/entregas-administrativas-pdf/:id',responder(req=>gestionar.consultar(actorBanco(req),parametro(req,'id'))));
  router.get('/entregas-administrativas-pdf/:id/archivo',responder(async(req,res)=>{
    const original=await gestionar.archivoOriginal(actorBanco(req),parametro(req,'id'));
    const contenido=await almacen.obtener(original.ruta);
    res.setHeader('Content-Type','application/pdf'); res.setHeader('Content-Disposition','attachment; filename="simulacro-original.pdf"');
    res.setHeader('Cache-Control','no-store'); res.send(contenido); return undefined;
  }));
  router.put('/entregas-administrativas-pdf/:id/propuestas/:propuestaId',responder(req=>{
    const body=req.body??{};
    return gestionar.validar(actorBanco(req),parametro(req,'id'),parametro(req,'propuestaId'),{
      cursoId:body.cursoId,enunciado:body.enunciado,alternativas:body.alternativas,correcta:body.correcta,visuales:body.visuales,
    });
  }));
  return router;
}

export function crearRutasEntregas(
  subir: SubirEntregaPreguntasUseCase,
  gestionar: GestionarEntregasPreguntasUseCase,
  maxBytes: number,
  auth: MiddlewareAutenticacion,
  almacen: AlmacenArchivos,
): Router {
  const router = Router();
  router.use(auth.autenticar);
  const recibir = multer({ storage: multer.memoryStorage(), limits: { fileSize: maxBytes, fields: 3, files: 1 } })
    .single('archivo');

  router.post('/entregas', (req, res, next) => {
    const actor = actorBanco(req);
    if (actor.permiso !== 'docente') return res.status(403).json({ error: 'Solo un docente titular puede enviar preguntas.' });
    recibir(req, res, error => error
      ? res.status(400).json({ error: 'Adjunta un documento DOCX o PDF dentro del límite permitido.' })
      : next());
  }, responder(req => {
    if (!req.file) throw new ErrorBancoPreguntas('validacion', 'Adjunta un documento en el campo archivo.');
    const clave = req.header('Idempotency-Key') ?? '';
    return subir.ejecutar(actorBanco(req), {
      sedeId: String(req.body.sedeId ?? ''), cursoId: String(req.body.cursoId ?? ''),
      simulacroId: String(req.body.simulacroId ?? ''), claveIdempotencia: clave,
      nombreArchivo: req.file.originalname, contenido: req.file.buffer,
    });
  }, 202));

  router.get('/simulacros/:simulacroId/entregas', responder(req =>
    gestionar.listar(actorBanco(req), parametro(req, 'simulacroId'),
      typeof req.query.sedeId === 'string' ? req.query.sedeId : undefined)));
  router.get('/entregas/:id', responder(req => gestionar.consultar(actorBanco(req), parametro(req, 'id'))));
  router.get('/entregas/:id/archivo', responder(async (req, res) => {
    const original = await gestionar.archivoOriginal(actorBanco(req), parametro(req, 'id'));
    const contenido = await almacen.obtener(original.rutaAlmacenada);
    res.setHeader('Content-Type', original.mime);
    res.setHeader('Content-Disposition', 'attachment; filename="entrega-docente"');
    res.setHeader('Cache-Control', 'no-store');
    res.send(contenido);
    return undefined;
  }));
  router.get('/mi-curso/sedes', responder(req => gestionar.sedesDocente(actorBanco(req))));
  router.get('/mi-curso/simulacros', responder(req => {
    if (typeof req.query.sedeId !== 'string') throw new ErrorBancoPreguntas('validacion', 'Selecciona una sede titular.');
    return gestionar.simulacrosDocente(actorBanco(req), req.query.sedeId);
  }));
  router.post('/entregas/:id/propuestas/:propuestaId/validar', responder(req => {
    const body = req.body ?? {};
    return gestionar.validar(actorBanco(req), parametro(req, 'id'), parametro(req, 'propuestaId'), {
      enunciado: body.enunciado,
      alternativas: body.alternativas,
      correcta: body.correcta,
      temaId: body.temaId,
      visuales: body.visuales,
    });
  }, 201));
  router.post('/entregas/:id/propuestas/:propuestaId/rechazar', responder(req =>
    gestionar.rechazar(actorBanco(req), parametro(req, 'id'), parametro(req, 'propuestaId'))));
  router.post('/preguntas/:id/versiones', responder(req => {
    const body = req.body ?? {};
    return gestionar.crearVersion(actorBanco(req), parametro(req, 'id'), {
      enunciado: body.enunciado, alternativas: body.alternativas, correcta: body.correcta, temaId: body.temaId,
      visuales: body.visuales,
    });
  }, 201));
  router.post('/preguntas/:id/versiones/:numero/validar', responder(req => {
    const numero = parametro(req, 'numero');
    if (!/^[1-9]\d*$/.test(numero)) throw new ErrorBancoPreguntas('validacion', 'Número de versión no válido.');
    return gestionar.validarVersion(actorBanco(req), parametro(req, 'id'), Number(numero));
  }));

  router.put('/simulacros/:simulacroId/cursos/:cursoId/cantidad', responder(req =>
    gestionar.cantidad(actorBanco(req), String(req.body?.sedeId ?? ''), parametro(req, 'simulacroId'),
      parametro(req, 'cursoId'), Number(req.body?.cantidad))));
  router.get('/simulacros/:simulacroId/cursos/:cursoId/candidatas', responder(req =>
    gestionar.candidatas(actorBanco(req), parametro(req, 'simulacroId'), parametro(req, 'cursoId'))));
  router.put('/simulacros/:simulacroId/cursos/:cursoId/seleccion', responder(req => {
    const ids = req.body?.preguntaIds;
    if (!Array.isArray(ids) || ids.some((id: unknown) => typeof id !== 'string')) {
      throw new ErrorBancoPreguntas('validacion', 'Indica una lista válida de preguntas.');
    }
    return gestionar.seleccionar(actorBanco(req), parametro(req, 'simulacroId'), parametro(req, 'cursoId'), ids);
  }));
  router.post('/simulacros/:simulacroId/publicar', responder(req =>
    gestionar.publicar(actorBanco(req), parametro(req, 'simulacroId'))));
  return router;
}
