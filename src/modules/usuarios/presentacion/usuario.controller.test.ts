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
