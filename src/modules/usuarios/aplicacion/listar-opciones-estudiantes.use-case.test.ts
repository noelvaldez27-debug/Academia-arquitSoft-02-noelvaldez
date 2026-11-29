import { AlcanceAdministrador, ErrorAccesoDenegado, RolUsuario } from '../dominio';
import { ListarOpcionesEstudiantesUseCase, type OpcionesEstudiantesPort } from './listar-opciones-estudiantes.use-case';

describe('ListarOpcionesEstudiantesUseCase', () => {
  const opciones = { carreras: ['MEDICINA'], ciclos: [{ id: 'ciclo-sintetico', nombre: 'Ciclo sintético' }] };
  let port: jest.Mocked<OpcionesEstudiantesPort>;
  let caso: ListarOpcionesEstudiantesUseCase;

  beforeEach(() => {
    port = { listar: jest.fn().mockResolvedValue(opciones) };
    caso = new ListarOpcionesEstudiantesUseCase(port);
  });

  it('consulta globalmente como administrador general', async () => {
    await expect(caso.ejecutar({ id: '1', rol: RolUsuario.Administrador,
      alcanceAdministrador: AlcanceAdministrador.General })).resolves.toEqual(opciones);
    expect(port.listar).toHaveBeenCalledWith();
  });

  it('impone la sede autenticada para el administrador de sede', async () => {
    await caso.ejecutar({ id: '2', rol: RolUsuario.Administrador, sedeId: '3',
      alcanceAdministrador: AlcanceAdministrador.Sede });
    expect(port.listar).toHaveBeenCalledWith('3');
  });

  it('niega el ámbito sede sin identificador de sede, sin consultar opciones globales', async () => {
    await expect(caso.ejecutar({ id: '5', rol: RolUsuario.Administrador,
      alcanceAdministrador: AlcanceAdministrador.Sede, sedeId: null })).rejects.toThrow(ErrorAccesoDenegado);
    expect(port.listar).not.toHaveBeenCalled();
  });

  it('deniega actores sin permisos o administradores sin sede asignada', async () => {
    await expect(caso.ejecutar({ id: '3', rol: RolUsuario.Docente })).rejects.toThrow(ErrorAccesoDenegado);
    await expect(caso.ejecutar({ id: '4', rol: RolUsuario.Administrador,
      alcanceAdministrador: AlcanceAdministrador.Sede })).rejects.toThrow(ErrorAccesoDenegado);
    expect(port.listar).not.toHaveBeenCalled();
  });
});
