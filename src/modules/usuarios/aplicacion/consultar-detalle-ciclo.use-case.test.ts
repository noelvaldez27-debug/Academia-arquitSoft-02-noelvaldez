import { AlcanceAdministrador, ErrorAccesoDenegado, ErrorNoEncontrado, ErrorValidacion, RolUsuario } from '../dominio';
import { ConsultarDetalleCicloUseCase, type ConsultarDetalleCicloPort, type DetalleCiclo } from './index';

describe('ConsultarDetalleCicloUseCase (CA-U22, CA-U23)', () => {
  const detalle: DetalleCiclo = {
    id: '11111111-1111-4111-8111-111111111111', nombre: 'Ciclo sintético', iniciaEl: '2026-01-01',
    terminaEl: '2026-06-30', cerradoEn: null,
    matricula: { total: 3, activos: 1, archivados: 1 },
    porSede: [{ sedeId: '2', sedeNombre: 'Hana', total: 2, activos: 1, archivados: 0 }],
    porCarrera: [{ carrera: 'MEDICINA', total: 2, activos: 1, archivados: 0 }],
  };
  let port: jest.Mocked<ConsultarDetalleCicloPort>;
  let caso: ConsultarDetalleCicloUseCase;

  beforeEach(() => {
    port = { consultar: jest.fn().mockResolvedValue(detalle) };
    caso = new ConsultarDetalleCicloUseCase(port);
  });

  it('permite al administrador general el consolidado global o por sede solicitada', async () => {
    const actor = { id: '1', rol: RolUsuario.Administrador, alcanceAdministrador: AlcanceAdministrador.General };
    await expect(caso.ejecutar({ id: detalle.id, ejecutor: actor })).resolves.toEqual(detalle);
    expect(port.consultar).toHaveBeenLastCalledWith(detalle.id, undefined);
    await caso.ejecutar({ id: detalle.id, sedeId: '3', ejecutor: actor });
    expect(port.consultar).toHaveBeenLastCalledWith(detalle.id, '3');
  });

  it('restringe al administrador de sede a la sede autenticada', async () => {
    await caso.ejecutar({ id: detalle.id, ejecutor: {
      id: '2', rol: RolUsuario.Administrador, alcanceAdministrador: AlcanceAdministrador.Sede, sedeId: '2',
    } });
    expect(port.consultar).toHaveBeenCalledWith(detalle.id, '2');
    await expect(caso.ejecutar({ id: detalle.id, sedeId: '3', ejecutor: {
      id: '2', rol: RolUsuario.Administrador, alcanceAdministrador: AlcanceAdministrador.Sede, sedeId: '2',
    } })).rejects.toBeInstanceOf(ErrorAccesoDenegado);
    expect(port.consultar).toHaveBeenCalledTimes(1);
  });

  it('deniega otros roles y administradores sin alcance o sede autorizada', async () => {
    await expect(caso.ejecutar({ id: detalle.id, ejecutor: { id: '3', rol: RolUsuario.Docente } }))
      .rejects.toBeInstanceOf(ErrorAccesoDenegado);
    await expect(caso.ejecutar({ id: detalle.id, ejecutor: { id: '4', rol: RolUsuario.Administrador } }))
      .rejects.toBeInstanceOf(ErrorAccesoDenegado);
    await expect(caso.ejecutar({ id: detalle.id, ejecutor: {
      id: '5', rol: RolUsuario.Administrador, alcanceAdministrador: AlcanceAdministrador.Sede,
    } })).rejects.toBeInstanceOf(ErrorAccesoDenegado);
    expect(port.consultar).not.toHaveBeenCalled();
  });

  it('valida el id de sede y reporta ciclo inexistente', async () => {
    const actor = { id: '1', rol: RolUsuario.Administrador, alcanceAdministrador: AlcanceAdministrador.General };
    await expect(caso.ejecutar({ id: detalle.id, sedeId: 'x', ejecutor: actor })).rejects.toBeInstanceOf(ErrorValidacion);
    port.consultar.mockResolvedValue(null);
    await expect(caso.ejecutar({ id: detalle.id, ejecutor: actor })).rejects.toBeInstanceOf(ErrorNoEncontrado);
  });
});
