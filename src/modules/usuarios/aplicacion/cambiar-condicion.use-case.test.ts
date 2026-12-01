import { AlcanceAdministrador, RolUsuario } from '../dominio';
import { CambiarCondicionUseCase } from './cambiar-condicion.use-case';

it('CA-U28 rechaza la mutación manual para administradores y deniega otros perfiles', () => {
  const caso = new CambiarCondicionUseCase();
  const sede = { id: '7', rol: RolUsuario.Administrador, alcanceAdministrador: AlcanceAdministrador.Sede, sedeId: '2' };
  const general = { id: '1', rol: RolUsuario.Administrador, alcanceAdministrador: AlcanceAdministrador.General };
  expect(caso.ejecutar({ id: '3', rol: RolUsuario.Docente })).toBe(403);
  expect(caso.ejecutar(sede)).toBe(409);
  expect(caso.ejecutar(general)).toBe(409);
  expect(caso.ejecutar(undefined)).toBe(403);
});
