import type { Request, Response } from 'express';
import { UsuarioController } from './usuario.controller';

test('rechaza entrada manual de condición en alta individual antes de invocar el caso de uso', async () => {
  const ejecutarEstudiante = jest.fn();
  const controlador = new UsuarioController(
    { ejecutar: ejecutarEstudiante } as never,
    {} as never, {} as never, {} as never, {} as never, {} as never,
    {} as never, {} as never, {} as never, {} as never, {} as never,
  );
  const res = {
    status: jest.fn().mockReturnThis(),
    json: jest.fn(),
  } as unknown as Response;

  await controlador.registrarEstudiante({ body: { condicion: 'LIBRE' } } as Request, res);

  expect(res.status).toHaveBeenCalledWith(400);
  expect(res.json).toHaveBeenCalledWith({
    error: 'La condición académica se deriva del ciclo y no se ingresa manualmente.',
  });
  expect(ejecutarEstudiante).not.toHaveBeenCalled();
});

test('pasa los filtros de curso y estado del listado docente al caso de uso', async () => {
  const ejecutarListado = jest.fn().mockResolvedValue({ usuarios: [], total: 0, pagina: 1, limite: 15 });
  const controlador = new UsuarioController(
    {} as never, {} as never, {} as never, {} as never, {} as never,
    { ejecutar: ejecutarListado } as never,
    {} as never, {} as never, {} as never, {} as never, {} as never,
  );
  const res = { status: jest.fn().mockReturnThis(), json: jest.fn() } as unknown as Response;
  const actor = { id: 'admin-sintetico', rol: 'ADMINISTRADOR', alcanceAdministrador: 'SEDE', sedeId: '2' };
  await controlador.listarUsuarios({ query: {
    rol: 'DOCENTE', cursoPrincipalId: 'biologia', estado: 'ACTIVO', q: 'Profesor sintético',
  }, usuario: actor } as unknown as Request, res);
  expect(ejecutarListado).toHaveBeenCalledWith(expect.objectContaining({
    rol: 'DOCENTE', cursoPrincipalId: 'biologia', estado: 'ACTIVO', q: 'Profesor sintético',
    ejecutor: expect.objectContaining({ sedeId: '2', alcanceAdministrador: 'SEDE' }),
  }));
  expect(res.status).toHaveBeenCalledWith(200);
});
