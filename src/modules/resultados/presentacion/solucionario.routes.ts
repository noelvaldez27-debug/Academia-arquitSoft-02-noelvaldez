import { RequestHandler, Router } from 'express';
import { ConsultarSolucionarioUseCase, ErrorSolucionario } from '../aplicacion/consultar-solucionario.use-case';
import { GenerarSolucionarioPdfUseCase } from '../aplicacion/generar-solucionario-pdf.use-case';

export function crearRutasSolucionario(consultar: ConsultarSolucionarioUseCase, autenticar: RequestHandler,
  generarPdf?: GenerarSolucionarioPdfUseCase) {
  const router = Router();
  router.get('/simulacros/:id/solucionario', autenticar, async (req, res) => {
    res.setHeader('Cache-Control', 'no-store, private');
    try {
      const solucionario = await consultar.ejecutar(String(req.params.id), {
        id: req.usuario!.id, rol: req.usuario!.rol,
        alcanceAdministrador: req.usuario!.alcanceAdministrador, sedeId: req.usuario!.sedeId,
      });
      res.status(200).json(solucionario);
    } catch (error) {
      if (error instanceof ErrorSolucionario) {
        const status = error.codigo === 'no-encontrado' ? 404 : error.codigo === 'acceso' ? 403 : 409;
        res.status(status).json({ error: error.message });
        return;
      }
      res.status(503).json({ error: 'El solucionario no está disponible temporalmente.' });
    }
  });
  if (generarPdf) router.get('/simulacros/:id/solucionario/pdf', autenticar, async (req, res) => {
    res.setHeader('Cache-Control', 'no-store, private');
    try {
      const stream = await generarPdf.ejecutar(String(req.params.id), {
        id: req.usuario!.id, rol: req.usuario!.rol,
        alcanceAdministrador: req.usuario!.alcanceAdministrador, sedeId: req.usuario!.sedeId,
      });
      res.status(200).setHeader('Content-Type', 'application/pdf');
      res.setHeader('Content-Disposition', `attachment; filename="solucionario-${String(req.params.id).replace(/[^a-zA-Z0-9_-]/g, '')}.pdf"`);
      stream.on('error', () => { if (!res.headersSent) res.status(503); res.destroy(); });
      stream.pipe(res);
    } catch (error) {
      if (error instanceof ErrorSolucionario) {
        const status = error.codigo === 'no-encontrado' ? 404 : error.codigo === 'acceso' ? 403 : 409;
        res.status(status).json({ error: error.message });
        return;
      }
      res.status(503).json({ error: 'El solucionario PDF no está disponible temporalmente.' });
    }
  });
  return router;
}
