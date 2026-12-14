import { Router } from 'express';
import { MiddlewareAutenticacion } from '../../usuarios';
import { ErrorBancoPreguntas } from '../dominio/errores';
import { PlanificacionAcademicaUseCase } from '../aplicacion/planificacion-academica.use-case';
import type { PlanificacionExcelPort } from '../aplicacion/planificacion-excel.port';
import { actorBanco } from './actor-banco';
import { responder } from './responder';
import multer from 'multer';
const excel = multer({ storage: multer.memoryStorage(), limits: { fileSize: 5 * 1024 * 1024, files: 1, fields: 1 } });

export function crearRutasPlanificacion(auth: MiddlewareAutenticacion, casos: PlanificacionAcademicaUseCase,
  listarCiclos: () => Promise<unknown>, planificacionExcel: PlanificacionExcelPort): Router {
  const r = Router(); r.use(auth.autenticar);
  r.get('/planificacion/ciclos', responder(async req => {
    const actor = actorBanco(req);
    if (!['general', 'sede', 'docente'].includes(actor.permiso)) throw new ErrorBancoPreguntas('acceso', 'Sin acceso.');
    return listarCiclos();
  }));
  r.get('/planificacion', responder(req => {
    const cicloId = String(req.query.cicloId ?? '');
    const sedeId = typeof req.query.sedeId === 'string' ? req.query.sedeId : undefined;
    const semana = req.query.semana === undefined ? undefined : Number(req.query.semana);
    const cursoId = typeof req.query.cursoId === 'string' ? req.query.cursoId : undefined;
    const q = typeof req.query.q === 'string' ? req.query.q.trim().slice(0, 160) : '';
    return casos.listar(actorBanco(req), cicloId, sedeId, semana, cursoId, q);
  }));
  r.post('/planificacion/temas', responder(req => casos.crearTema(actorBanco(req), req.body ?? {}), 201));
  r.put('/planificacion/temas/:id', responder(req => casos.editarTema(actorBanco(req), String(req.params.id), req.body?.nombre)));
  r.get('/planificacion/temas/:id/historial', responder(req => casos.historial(actorBanco(req), String(req.params.id))));
  r.put('/planificacion/limite', responder(req => casos.guardarLimite(actorBanco(req), req.body ?? {})));
  r.get('/planificacion/plantilla.xlsx', async (req, res) => {
    try {
      const { cursos, cantidadSemanas } = await casos.datosPlantilla(actorBanco(req), String(req.query.cicloId ?? ''));
      const archivo = await planificacionExcel.crearPlantilla(cursos, cantidadSemanas);
      res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
      res.setHeader('Content-Disposition', 'attachment; filename="plantilla-planificacion.xlsx"');
      res.setHeader('Cache-Control', 'no-store'); res.send(archivo);
    } catch (error) {
      if (error instanceof ErrorBancoPreguntas) { res.status(error.tipo === 'acceso' ? 403 : error.tipo === 'validacion' ? 400 : error.tipo === 'no-encontrado' ? 404 : 409).json({ error: error.message }); return; }
      res.status(500).json({ error: 'No se pudo generar la plantilla.' });
    }
  });
  r.post('/planificacion/excel/previsualizar', (req, res, next) => excel.single('archivo')(req, res, error => {
    if (error) { res.status(400).json({ error: error instanceof multer.MulterError && error.code === 'LIMIT_FILE_SIZE' ? 'El archivo supera 5 MB.' : 'No se pudo recibir el archivo Excel.' }); return; }
    next();
  }), responder(async req => {
    if (!req.file) throw new ErrorBancoPreguntas('validacion', 'Selecciona un archivo Excel .xlsx o .xls en el campo archivo.');
    if (!/\.(xlsx|xls)$/i.test(req.file.originalname)) throw new ErrorBancoPreguntas('validacion', 'La extensión debe ser .xlsx o .xls. Guarda una copia en uno de esos formatos.');
    const documento = await planificacionExcel.leer(req.file.buffer);
    return casos.previsualizarExcel(actorBanco(req), String(req.body?.cicloId ?? ''), documento);
  }));
  r.post('/planificacion/excel/:id/confirmar', responder(req => casos.confirmarExcel(actorBanco(req),
    String(req.params.id), String(req.body?.cicloId ?? ''))));
  return r;
}
