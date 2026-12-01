import { RolUsuario } from '../dominio';
import { ConsultarSedesDocenteUseCase } from './consultar-sedes-docente.use-case';

it('devuelve únicamente las sedes activas del docente autenticado', async () => {
  const sedes = [{ id: '2', nombre: 'Hana', tipoAsignacion: 'TITULAR_TEORIA' as const },
    { id: '3', nombre: 'Urin', tipoAsignacion: 'SEMINARIO_REFUERZO' as const }];
  const listar = jest.fn(async () => sedes);
  const caso = new ConsultarSedesDocenteUseCase({ listarSedesActivas: listar });
  await expect(caso.ejecutar({ id: '71', rol: RolUsuario.Docente })).resolves.toEqual(sedes);
  expect(listar).toHaveBeenCalledWith('71');
});

it('deniega a perfiles que no sean docentes', async () => {
  const listar = jest.fn();
  const caso = new ConsultarSedesDocenteUseCase({ listarSedesActivas: listar });
  expect(() => caso.ejecutar({ id: 'admin', rol: RolUsuario.Administrador })).toThrow('Solo el docente');
  expect(listar).not.toHaveBeenCalled();
});
