import { actorBanco } from './actor-banco';
import { AlcanceAdministrador, RolUsuario } from '../../usuarios';

test('clasifica administrador de sede con acceso de lectura del catálogo compartido', () => {
  const actor = actorBanco({ usuario: {
    id: 'sede-sintetica', rol: RolUsuario.Administrador,
    alcanceAdministrador: AlcanceAdministrador.Sede,
  } } as never);
  expect(actor).toEqual({ id: 'sede-sintetica', permiso: 'sede' });
});
