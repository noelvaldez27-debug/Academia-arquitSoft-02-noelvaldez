import { Router, type Request, type Response } from 'express';
import { AlcanceAdministrador, ErrorAccesoDenegado, ErrorNoEncontrado, ErrorValidacion, RolUsuario } from '../dominio';
import type { ListarUsuariosQuery } from '../aplicacion/listar-usuarios.use-case';
import type { ExportarPadronUsuariosUseCase } from '../aplicacion/exportar-padron-usuarios.use-case';
import type { MiddlewareAutenticacion } from './autenticacion.middleware';

const tipoMimePadronExcel = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

export function crearRutasExportacionPadrones(uc: ExportarPadronUsuariosUseCase, auth: MiddlewareAutenticacion): Router {
  const router = Router();
  const admin = auth.requerirRol(RolUsuario.Administrador);
  const exportar = (tipo: 'ESTUDIANTES' | 'DOCENTES') => async (req: Request, res: Response) => {
    try {
      if (!req.usuario) throw new ErrorAccesoDenegado('La sesión administrativa no es válida.');
      const query = filtros(req.query, req.usuario);
      const archivo = await uc.ejecutar(tipo, query);
      const nombre = tipo === 'ESTUDIANTES' ? 'padron-estudiantes.xlsx' : 'padron-docentes.xlsx';
      res.status(200).set({ 'Content-Type': tipoMimePadronExcel, 'Content-Disposition': `attachment; filename="${nombre}"`, 'Cache-Control': 'private, no-store' }).send(archivo);
    } catch (error) { responder(res, error); }
  };
  router.get('/exportaciones/estudiantes.xlsx', auth.autenticar, admin, exportar('ESTUDIANTES'));
  router.get('/exportaciones/docentes.xlsx', auth.autenticar, admin, exportar('DOCENTES'));
  return router;
}

function filtros(q: Request['query'], actor: NonNullable<Request['usuario']>): Omit<ListarUsuariosQuery, 'rol'> {
  const texto = (nombre: string, max: number) => {
    const valor = q[nombre];
    if (valor === undefined) return undefined;
    if (typeof valor !== 'string' || valor.trim().length > max) throw new ErrorValidacion(`El filtro ${nombre} no es válido.`);
    return valor.trim() || undefined;
  };
  const sedeId = texto('sedeId', 20);
  if (sedeId && (!/^\d+$/.test(sedeId) || !Number.isSafeInteger(Number(sedeId)) || Number(sedeId) < 1)) throw new ErrorValidacion('La sede solicitada no es válida.');
  if (actor.alcanceAdministrador === AlcanceAdministrador.Sede && sedeId && sedeId !== String(actor.sedeId)) {
    throw new ErrorAccesoDenegado('El administrador de sede solo puede exportar sus propios registros.');
  }
  const estado = texto('estado', 20);
  if (estado && !['ACTIVO', 'ARCHIVADO', 'INACTIVO'].includes(estado)) throw new ErrorValidacion('El estado solicitado no es válido.');
  const tipo = texto('tipoAsignacion', 40);
  if (tipo && !['TITULAR_TEORIA', 'SEMINARIO_REFUERZO', 'PENDIENTE_CLASIFICACION'].includes(tipo)) throw new ErrorValidacion('El tipo de asignación no es válido.');
  const cicloId = texto('cicloId', 36);
  if (cicloId && !/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(cicloId)) throw new ErrorValidacion('El ciclo académico no es válido.');
  return {
    ejecutor: { id: actor.id, rol: actor.rol, sedeId: actor.sedeId, alcanceAdministrador: actor.alcanceAdministrador },
    ...(sedeId && { sedeId }), ...(texto('q', 160) && { q: texto('q', 160) }),
    ...(texto('carrera', 100) && { carrera: texto('carrera', 100) }), ...(cicloId && { cicloId }),
    ...(estado && { estado: estado as ListarUsuariosQuery['estado'] }),
    ...(texto('cursoPrincipalId', 100) && { cursoPrincipalId: texto('cursoPrincipalId', 100) }),
    ...(tipo && { tipoAsignacion: tipo as ListarUsuariosQuery['tipoAsignacion'] }),
  };
}

function responder(res: Response, error: unknown): void {
  if (error instanceof ErrorValidacion) res.status(400).json({ error: error.message });
  else if (error instanceof ErrorAccesoDenegado) res.status(403).json({ error: error.message });
  else if (error instanceof ErrorNoEncontrado) res.status(404).json({ error: error.message });
  else res.status(500).json({ error: 'No se pudo exportar el padrón en este momento.' });
}
