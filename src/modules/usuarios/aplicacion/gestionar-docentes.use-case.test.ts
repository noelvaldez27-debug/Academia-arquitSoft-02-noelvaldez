import { AlcanceAdministrador, RolUsuario, Usuario, TipoAsignacionDocente } from '../dominio';
import { GestionarDocentesUseCase } from './gestionar-docentes.use-case';

const general = { id: '1', rol: RolUsuario.Administrador, alcanceAdministrador: AlcanceAdministrador.General } as const;
const sede = { id: '2', rol: RolUsuario.Administrador, alcanceAdministrador: AlcanceAdministrador.Sede, sedeId: '3' } as const;
const docente = Usuario.crearDocente({ id: '701', nombre: 'Docente Sintético', dni: '70000001',
  correo: '70000001@sofia.edu', passwordHash: 'hash-ficticio', cursoPrincipalId: 'algebra' });

function preparar() {
  const repo = {
    registrarNuevo: jest.fn(), consultarAlcance: jest.fn(), listarIdsPorCurso: jest.fn(), listarSedesActivas: jest.fn(),
    vincularSede: jest.fn().mockResolvedValue('VINCULADO'),
    vincularSedes: jest.fn().mockResolvedValue(true),
    cambiarTipoAsignacion: jest.fn().mockResolvedValue(true),
    clasificarAsignacion: jest.fn().mockResolvedValue(true),
    desvincularSede: jest.fn().mockResolvedValue(true), cambiarCursoPrincipal: jest.fn().mockResolvedValue(true),
  };
  const usuarios = { buscarPorId: jest.fn().mockResolvedValue(docente) };
  const sedes = { buscarPorId: jest.fn().mockResolvedValue({ id: '3', nombre: 'Hana' }) };
  const catalogo = { existeCursoOficial: jest.fn().mockResolvedValue(true) };
  return { caso: new GestionarDocentesUseCase(repo, usuarios as never, sedes as never, catalogo), repo, usuarios, sedes, catalogo };
}

test('CA-U26 el administrador de sede vincula solo su sede autenticada', async () => {
  const { caso, repo } = preparar();
  await expect(caso.vincularSede('701', undefined, TipoAsignacionDocente.TitularTeoria, sede)).resolves.toEqual({
    docenteId: '701', sedeId: '3', resultado: 'VINCULADO',
  });
  expect(repo.vincularSede).toHaveBeenCalledWith('701', '3', TipoAsignacionDocente.TitularTeoria, '2');
  await expect(caso.vincularSede('701', '4', TipoAsignacionDocente.TitularTeoria, sede)).rejects.toMatchObject({ name: 'ErrorAccesoDenegado' });
  expect(repo.vincularSede).toHaveBeenCalledTimes(1);
});

test('CA-U26 el administrador general indica una sede existente al vincular', async () => {
  const { caso, repo, sedes } = preparar();
  await expect(caso.vincularSede('701', '3', TipoAsignacionDocente.SeminarioRefuerzo, general)).resolves.toMatchObject({ sedeId: '3' });
  expect(sedes.buscarPorId).toHaveBeenCalledWith('3');
  expect(repo.vincularSede).toHaveBeenCalledWith('701', '3', TipoAsignacionDocente.SeminarioRefuerzo, '1');
  await expect(caso.vincularSede('701', undefined, TipoAsignacionDocente.TitularTeoria, general)).rejects.toMatchObject({ name: 'ErrorValidacion' });
});

test('CA-U26 el administrador de sede solo desvincula su relación local y se conserva la autorización del repositorio', async () => {
  const { caso, repo } = preparar();
  await expect(caso.desvincularSede('701', '3', sede)).resolves.toMatchObject({ desvinculado: true, sedeId: '3' });
  expect(repo.desvincularSede).toHaveBeenCalledWith('701', '3', '2');
  await expect(caso.desvincularSede('701', '4', sede)).rejects.toMatchObject({ name: 'ErrorAccesoDenegado' });
});

test('CA-U26 solo AG cambia el curso principal y se valida en el catálogo oficial', async () => {
  const { caso, repo, catalogo } = preparar();
  await expect(caso.cambiarCursoPrincipal('701', 'fisica', general)).resolves.toEqual({
    docenteId: '701', cursoPrincipalId: 'fisica',
  });
  expect(catalogo.existeCursoOficial).toHaveBeenCalledWith('fisica');
  expect(repo.cambiarCursoPrincipal).toHaveBeenCalledWith('701', 'fisica');
  await expect(caso.cambiarCursoPrincipal('701', 'fisica', sede)).rejects.toMatchObject({ name: 'ErrorAccesoDenegado' });
  catalogo.existeCursoOficial.mockResolvedValueOnce(false);
  await expect(caso.cambiarCursoPrincipal('701', 'inexistente', general)).rejects.toMatchObject({ name: 'ErrorValidacion' });
});

test('CA-U26 oculta cuentas no docentes y no acepta actores sin permiso', async () => {
  const { caso, usuarios, repo } = preparar();
  usuarios.buscarPorId.mockResolvedValueOnce(null);
  await expect(caso.vincularSede('999', '3', TipoAsignacionDocente.TitularTeoria, general)).rejects.toMatchObject({ name: 'ErrorNoEncontrado' });
  usuarios.buscarPorId.mockResolvedValueOnce({ ...docente, rol: RolUsuario.Postulante });
  await expect(caso.desvincularSede('702', '3', general)).rejects.toMatchObject({ name: 'ErrorNoEncontrado' });
  await expect(caso.vincularSede('701', '3', TipoAsignacionDocente.TitularTeoria, { id: '5', rol: RolUsuario.Docente })).rejects.toMatchObject({
    name: 'ErrorAccesoDenegado',
  });
  expect(repo.vincularSede).not.toHaveBeenCalled();
});

test('CA-U31/32 valida tipo activo y limita cambio/clasificación de relación al ámbito del administrador', async () => {
  const { caso, repo } = preparar();
  await expect(caso.vincularSede('701', '3', 'INVENTADO', general)).rejects.toMatchObject({ name: 'ErrorValidacion' });
  await expect(caso.cambiarTipoAsignacion('701', '4', TipoAsignacionDocente.SeminarioRefuerzo, sede))
    .rejects.toMatchObject({ name: 'ErrorAccesoDenegado' });
  await expect(caso.clasificarAsignacion('701', undefined, TipoAsignacionDocente.TitularTeoria, sede))
    .resolves.toMatchObject({ sedeId: '3', tipoAsignacion: TipoAsignacionDocente.TitularTeoria });
  expect(repo.clasificarAsignacion).toHaveBeenCalledWith('701', '3', TipoAsignacionDocente.TitularTeoria, '2');
  await expect(caso.cambiarTipoAsignacion('701', '3', TipoAsignacionDocente.SeminarioRefuerzo, general))
    .resolves.toMatchObject({ tipoAsignacion: TipoAsignacionDocente.SeminarioRefuerzo });
  expect(repo.cambiarTipoAsignacion).toHaveBeenCalledWith('701', '3', TipoAsignacionDocente.SeminarioRefuerzo, '1');
});
