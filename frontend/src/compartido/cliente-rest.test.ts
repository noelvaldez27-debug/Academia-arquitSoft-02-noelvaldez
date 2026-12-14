import { ErrorApi, solicitarApi } from './cliente-rest';

it('envía Bearer en consultas privadas y notifica el 401 sin propagar respuesta del servidor', async () => {
  const fetchSimulado = jest.fn().mockResolvedValue({ ok: false, status: 401 });
  Object.defineProperty(globalThis, 'fetch', { configurable: true, value: fetchSimulado });
  const alVencer = jest.fn();
  await expect(solicitarApi('/api/usuarios/sedes', { sesion: { token: 'sintetico', alVencer } }))
    .rejects.toMatchObject({ estado: 401, message: 'Tu sesión terminó. Vuelve a ingresar.' });
  expect(fetchSimulado.mock.calls[0][1].headers.get('Authorization')).toBe('Bearer sintetico');
  expect(alVencer).toHaveBeenCalledTimes(1);
});

it('distingue un fallo de red de un error HTTP', async () => {
  const fetchSimulado = jest.fn().mockRejectedValue(new TypeError());
  Object.defineProperty(globalThis, 'fetch', { configurable: true, value: fetchSimulado });
  await expect(solicitarApi('/api/usuarios/sedes')).rejects.toBeInstanceOf(ErrorApi);
  await expect(solicitarApi('/api/usuarios/sedes')).rejects.toMatchObject({ estado: 0 });
});

it('explica el límite de 20 MiB cuando el proxy rechaza una carga grande', async () => {
  const fetchSimulado = jest.fn().mockResolvedValue({ ok: false, status: 413 });
  Object.defineProperty(globalThis, 'fetch', { configurable: true, value: fetchSimulado });
  await expect(solicitarApi('/api/banco-preguntas/simulacros/sintetico/importaciones-examen-pdf'))
    .rejects.toMatchObject({ estado: 413, message: 'El archivo supera el límite de 20 MiB.' });
});

it('permite mostrar una validación segura solo cuando la operación lo solicita', async () => {
  const fetchSimulado = jest.fn().mockResolvedValue({
    ok: false, status: 400,
    clone: () => ({ json: async () => ({ error: 'No se reconocen los encabezados obligatorios.' }) }),
  });
  Object.defineProperty(globalThis, 'fetch', { configurable: true, value: fetchSimulado });
  await expect(solicitarApi('/api/usuarios/cargas-masivas', { mensajeValidacionSeguro: true }))
    .rejects.toMatchObject({ estado: 400, message: 'No se reconocen los encabezados obligatorios.' });
  await expect(solicitarApi('/api/usuarios/cargas-masivas'))
    .rejects.toMatchObject({ estado: 400, message: 'Revisa los datos ingresados.' });
});

it('no muestra mensajes de validación que puedan contener datos sensibles', async () => {
  const fetchSimulado = jest.fn().mockResolvedValue({
    ok: false, status: 422,
    clone: () => ({ json: async () => ({ error: 'Token inválido para usuario' }) }),
  });
  Object.defineProperty(globalThis, 'fetch', { configurable: true, value: fetchSimulado });
  await expect(solicitarApi('/api/usuarios/cargas-masivas', { mensajeValidacionSeguro: true }))
    .rejects.toMatchObject({ estado: 422, message: 'Revisa los datos ingresados.' });
});

it('solo expone conflictos seguros cuando la operación lo habilita expresamente', async () => {
  const fetchSimulado = jest.fn().mockResolvedValue({
    ok: false, status: 409,
    clone: () => ({ json: async () => ({ error: 'El DNI ya pertenece a otro curso principal.' }) }),
  });
  Object.defineProperty(globalThis, 'fetch', { configurable: true, value: fetchSimulado });
  await expect(solicitarApi('/api/usuarios/docentes', { mensajeConflictoSeguro: true }))
    .rejects.toMatchObject({ estado: 409, message: 'El DNI ya pertenece a otro curso principal.' });
  await expect(solicitarApi('/api/usuarios/docentes'))
    .rejects.toMatchObject({ estado: 409, message: 'La información cambió. Vuelve a consultarla.' });
});

it('expone un mensaje seguro 404 solo para la exportación que lo habilita', async () => {
  const fetchSimulado = jest.fn().mockResolvedValue({
    ok: false, status: 404,
    clone: () => ({ json: async () => ({ error: 'No hay estudiantes que coincidan con los filtros seleccionados.' }) }),
  });
  Object.defineProperty(globalThis, 'fetch', { configurable: true, value: fetchSimulado });
  await expect(solicitarApi('/api/usuarios/exportaciones/estudiantes.xlsx', { mensajeNoEncontradoSeguro: true }))
    .rejects.toMatchObject({ estado: 404, message: 'No hay estudiantes que coincidan con los filtros seleccionados.' });
  await expect(solicitarApi('/api/usuarios/exportaciones/estudiantes.xlsx'))
    .rejects.toMatchObject({ estado: 404, message: 'El recurso no está disponible.' });
});

it('filtra un conflicto que contenga un secreto incluso con la opción de mensaje seguro', async () => {
  const fetchSimulado = jest.fn().mockResolvedValue({
    ok: false, status: 409,
    clone: () => ({ json: async () => ({ error: 'Error al comprobar password_hash interno.' }) }),
  });
  Object.defineProperty(globalThis, 'fetch', { configurable: true, value: fetchSimulado });
  await expect(solicitarApi('/api/usuarios/docentes', { mensajeConflictoSeguro: true }))
    .rejects.toMatchObject({ estado: 409, message: 'La información cambió. Vuelve a consultarla.' });
});
