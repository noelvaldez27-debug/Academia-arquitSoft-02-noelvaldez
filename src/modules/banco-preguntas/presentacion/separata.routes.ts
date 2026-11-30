import { Router } from 'express';
import multer from 'multer';
import { SubirSeparataUseCase } from '../aplicacion/subir-separata.use-case';
import { ErrorBancoPreguntas } from '../dominio/errores';
import { actorBanco } from './actor-banco';
import { parametro, responder } from './responder';

export function crearRutasSeparata(subir: SubirSeparataUseCase, maxBytes: number,
  accesoDocente: (docenteId: string, cursoId: string) => Promise<boolean> = async () => false): Router {
  const router = Router();
  const recibir = multer({ storage: multer.memoryStorage(), limits: { fileSize: maxBytes, fields: 0, files: 1 } })
    .single('archivo');
  router.post('/cursos/:cursoId/separatas', async (req, res, next) => {
    const actor = actorBanco(req);
    if (actor.permiso !== 'docente') {
      res.status(403).json({ error: 'Se requiere un docente.' });
      return;
    }
    try {
      if (!await accesoDocente(actor.id, parametro(req, 'cursoId'))) {
        res.status(403).json({ error: 'El docente no tiene un vínculo activo para ese curso.' });
        return;
      }
      recibir(req, res, error => {
        if (error) res.status(400).json({ error: 'Adjunta un archivo dentro del límite permitido.' });
        else next();
      });
    } catch {
      res.status(503).json({ error: 'La autorización académica no está disponible.' });
    }
  }, responder(req => {
    if (!req.file) throw new ErrorBancoPreguntas('validacion', 'Adjunta la separata en el campo archivo.');
    return subir.ejecutar(actorBanco(req), parametro(req, 'cursoId'), req.file.originalname, req.file.buffer);
  }, 202));
  return router;
}
