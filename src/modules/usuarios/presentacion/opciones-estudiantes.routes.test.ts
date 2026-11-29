import type { Request, Response, NextFunction } from 'express';
import { AlcanceAdministrador, RolUsuario } from '../dominio';
import type { MiddlewareAutenticacion } from './autenticacion.middleware';
import type { ListarOpcionesEstudiantesUseCase } from '../aplicacion/listar-opciones-estudiantes.use-case';
import { crearRutasOpcionesEstudiantes } from './opciones-estudiantes.routes';

it('registra solo tipo y código del fallo interno y conserva el mensaje genérico al cliente', async () => {
  const error = Object.assign(new Error('detalle SQL y dato sintético confidencial'), { code: '42P10' });
  const ejecutar = jest.fn().mockRejectedValue(error);
  const middleware = {
    autenticar: (req: Request, _res: Response, next: NextFunction) => {
      req.usuario = { id: '1', nombre: 'Admin sintético', correo: 'admin@example.test', rol: RolUsuario.Administrador,
        activo: true, sedeId: null, carrera: null, alcanceAdministrador: AlcanceAdministrador.General };
      next();
    },
    requerirRol: () => (_req: Request, _res: Response, next: NextFunction) => next(),
  } as unknown as MiddlewareAutenticacion;
  const router = crearRutasOpcionesEstudiantes(middleware, { ejecutar } as unknown as ListarOpcionesEstudiantesUseCase);
  const registro = jest.spyOn(console, 'error').mockImplementation(() => undefined);

  try {
    const estructura = router as unknown as { stack: { route?: { path: string; stack: { handle: (req: Request, res: Response, next: NextFunction) => unknown }[] } }[] };
    const controlador = estructura.stack.find(capa => capa.route?.path === '/estudiantes/opciones')?.route?.stack.at(-1)?.handle;
    if (!controlador) throw new Error('No se encontró el controlador de opciones.');
    const respuesta = { status: jest.fn().mockReturnThis(), json: jest.fn() } as unknown as Response;
    await controlador({} as Request, respuesta, jest.fn());
    expect(respuesta.status).toHaveBeenCalledWith(500);
    expect(respuesta.json).toHaveBeenCalledWith({ error: 'Error interno del servidor.' });
    expect(JSON.stringify(jest.mocked(respuesta.json).mock.calls)).not.toContain('dato sintético confidencial');
    expect(registro).toHaveBeenCalledWith(
      '[usuarios] Error interno al consultar opciones de estudiantes',
      { tipo: 'Error', codigo: '42P10' },
    );
  } finally {
    registro.mockRestore();
  }
});
