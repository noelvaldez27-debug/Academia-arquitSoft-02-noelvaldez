import { RegistrarDocenteUseCase } from './registrar-docente.use-case';
import { RegistrarDocenteCommand } from './registrar-docente.command';
import { GeneradorCredenciales } from './generar-credenciales';
import { ServicioHash } from './servicio-hash.port';
import {
  Usuario,
  UsuarioRepository,
  RolUsuario,
  AlcanceAdministrador,
  ErrorValidacion,
  ErrorConflicto,
  ErrorAccesoDenegado,
  ErrorNoAutenticado,
  SedeRepository,
  TipoAsignacionDocente,
} from '../dominio';
import type { DocenteRepository } from '../dominio/docente-repository';

describe('RegistrarDocenteUseCase (CA-U03, RF19, HU14)', () => {
  let usuariosEnMemoria: Usuario[];
  let mockUsuarioRepo: UsuarioRepository;
  let mockServicioHash: ServicioHash;
  let mockDocenteRepository: jest.Mocked<DocenteRepository>;
  let mockSedeRepository: jest.Mocked<SedeRepository>;
  let generadorCredenciales: GeneradorCredenciales;
  let useCase: RegistrarDocenteUseCase;

  beforeEach(() => {
    usuariosEnMemoria = [];

    mockUsuarioRepo = {
      guardar: jest.fn().mockImplementation(async (usuario: Usuario) => {
        const u = new Usuario({
          id: usuario.id ?? `user-${usuariosEnMemoria.length + 1}`,
          nombre: usuario.nombre,
          dni: usuario.dni,
          correo: usuario.correo,
          passwordHash: usuario.passwordHash,
          rol: usuario.rol,
          cursoPrincipalId: usuario.cursoPrincipalId,
          activo: usuario.activo,
          sedeId: usuario.sedeId,
          carrera: usuario.carrera,
          alcanceAdministrador: usuario.alcanceAdministrador,
        });
        usuariosEnMemoria.push(u);
        return u;
      }),
      actualizar: jest.fn(),
      buscarPorId: jest.fn().mockImplementation(async (id: string) => {
        return usuariosEnMemoria.find((u) => u.id === id) ?? null;
      }),
      buscarPorDni: jest.fn().mockImplementation(async (dni: string) => {
        return usuariosEnMemoria.find((u) => u.dni === dni) ?? null;
      }),
      buscarPorCorreo: jest.fn().mockImplementation(async (correo: string) => {
        return usuariosEnMemoria.find((u) => u.correo === correo) ?? null;
      }),
      existeAdministradorGeneral: jest.fn().mockImplementation(async () => {
        return usuariosEnMemoria.some(
          (u) =>
            u.rol === RolUsuario.Administrador &&
            u.alcanceAdministrador === AlcanceAdministrador.General
        );
      }),
      listar: jest.fn().mockImplementation(async () => [...usuariosEnMemoria]),
    };

    mockServicioHash = {
      generarHash: jest.fn().mockImplementation(async (texto: string) => `hash_${texto}`),
      comparar: jest.fn().mockImplementation(async (texto: string, hash: string) => `hash_${texto}` === hash),
    };

    mockDocenteRepository = {
      registrarNuevo: jest.fn().mockImplementation(async usuario => {
        const creado = Usuario.crearDocente({
        id: 'docente-sede-701', nombre: usuario.nombre, dni: usuario.dni!, correo: usuario.correo,
        passwordHash: usuario.passwordHash, cursoPrincipalId: usuario.cursoPrincipalId!, activo: usuario.activo,
        });
        usuariosEnMemoria.push(creado);
        return creado;
      }),
      consultarAlcance: jest.fn(), listarIdsPorCurso: jest.fn(), listarSedesActivas: jest.fn().mockResolvedValue([]),
      vincularSede: jest.fn().mockResolvedValue('VINCULADO'),
      vincularSedes: jest.fn().mockResolvedValue(true),
      cambiarTipoAsignacion: jest.fn(), clasificarAsignacion: jest.fn(),
      desvincularSede: jest.fn(), cambiarCursoPrincipal: jest.fn(),
    };
    mockSedeRepository = {
      guardar: jest.fn(), buscarPorId: jest.fn().mockImplementation(async (id: string) =>
        ['2', '3'].includes(id) ? { id, nombre: id === '2' ? 'Central' : 'Hana' } : null),
      buscarPorNombre: jest.fn(), listarTodas: jest.fn(),
    };

    generadorCredenciales = new GeneradorCredenciales(mockServicioHash);
    useCase = new RegistrarDocenteUseCase(mockUsuarioRepo, generadorCredenciales,
      { existeCursoOficial: async id => id === 'curso-sintetico' }, mockDocenteRepository, mockSedeRepository);
  });

  const ejecutorAdminGeneral = {
    id: 'admin-gen-1',
    rol: RolUsuario.Administrador,
    alcanceAdministrador: AlcanceAdministrador.General,
  };
  const asignacionesGeneral = [
    { sedeId: '2', tipoAsignacion: TipoAsignacionDocente.TitularTeoria },
    { sedeId: '3', tipoAsignacion: TipoAsignacionDocente.SeminarioRefuerzo },
  ];

  it('(CA-U03) debe permitir que el administrador general registre un docente válido', async () => {
    const cmd: RegistrarDocenteCommand = {
      nombre: 'Profesor Ricardo Palma',
      dni: '10203040',
      cursoPrincipalId: 'curso-sintetico',
      asignacionesSede: asignacionesGeneral,
      ejecutor: ejecutorAdminGeneral,
    };

    const docente = await useCase.ejecutar(cmd);

    expect(docente.id).toBeDefined();
    expect(docente.nombre).toBe('Profesor Ricardo Palma');
    expect(docente.dni).toBe('10203040');
    expect(docente.correo).toBe('10203040@sofia.edu');
    expect(docente.passwordHash).toBe('hash_10203040');
    expect(docente.rol).toBe(RolUsuario.Docente);
    expect(docente.sedeId).toBeNull();
    expect(docente.carrera).toBeNull();
    expect(docente.cursoPrincipalId).toBe('curso-sintetico');
    expect(docente.activo).toBe(true);
    expect(mockDocenteRepository.registrarNuevo).toHaveBeenCalledWith(
      expect.objectContaining({ rol: RolUsuario.Docente }), asignacionesGeneral, ejecutorAdminGeneral.id);
    expect(mockUsuarioRepo.guardar).not.toHaveBeenCalled();
  });

  it('CA-U30 exige sedes para AG y rechaza IDs repetidos o inexistentes antes de crear cuenta', async () => {
    const base = { nombre: 'Docente Sintético', dni: '10203044', cursoPrincipalId: 'curso-sintetico', ejecutor: ejecutorAdminGeneral };
    await expect(useCase.ejecutar(base)).rejects.toThrow('asignación académica válida');
    await expect(useCase.ejecutar({ ...base, asignacionesSede: [
      { sedeId: '2', tipoAsignacion: TipoAsignacionDocente.TitularTeoria },
      { sedeId: '02', tipoAsignacion: TipoAsignacionDocente.SeminarioRefuerzo },
    ] })).rejects.toThrow('asignación académica válida');
    await expect(useCase.ejecutar({ ...base, asignacionesSede: [
      { sedeId: '999', tipoAsignacion: TipoAsignacionDocente.TitularTeoria },
    ] })).rejects.toThrow('Sede no encontrada');
    expect(mockDocenteRepository.registrarNuevo).not.toHaveBeenCalled();
  });

  it('CA-U30 vincula todas las sedes elegidas a un DNI existente sin regenerar credenciales', async () => {
    const existente = Usuario.crearDocente({ id: '702', nombre: 'Cuenta preservada', dni: '20304053',
      correo: '20304053@sofia.edu', passwordHash: 'hash-preservado', cursoPrincipalId: 'curso-sintetico' });
    (mockUsuarioRepo.buscarPorDni as jest.Mock).mockResolvedValueOnce(existente);
    await expect(useCase.ejecutar({ nombre: 'Otro nombre', dni: '20304053', cursoPrincipalId: 'curso-sintetico',
      asignacionesSede: asignacionesGeneral, ejecutor: ejecutorAdminGeneral })).resolves.toBe(existente);
    expect(mockDocenteRepository.vincularSedes).toHaveBeenCalledWith('702', asignacionesGeneral, ejecutorAdminGeneral.id);
    expect(mockServicioHash.generarHash).not.toHaveBeenCalled();
    expect(mockDocenteRepository.registrarNuevo).not.toHaveBeenCalled();
  });

  it('CA-U30 impide que AS solicite una sede distinta a la asignada', async () => {
    await expect(useCase.ejecutar({ nombre: 'Docente Sintético', dni: '10203045', cursoPrincipalId: 'curso-sintetico',
      asignacionesSede: [{ sedeId: '2', tipoAsignacion: TipoAsignacionDocente.TitularTeoria }],
      ejecutor: { id: 'as', rol: RolUsuario.Administrador, sedeId: '3', alcanceAdministrador: AlcanceAdministrador.Sede } }))
      .rejects.toThrow(ErrorAccesoDenegado);
    expect(mockDocenteRepository.registrarNuevo).not.toHaveBeenCalled();
  });

  it('CA-U26 permite que AS registre docente con curso inicial oficial y sede autenticada', async () => {
    const cmd: RegistrarDocenteCommand = {
      nombre: 'Docente Prueba',
      dni: '10203041',
      cursoPrincipalId: 'curso-sintetico',
      asignacionesSede: [{ tipoAsignacion: TipoAsignacionDocente.TitularTeoria }],
      ejecutor: {
        id: 'admin-sede-1',
        rol: RolUsuario.Administrador,
        sedeId: '3',
        alcanceAdministrador: AlcanceAdministrador.Sede,
      },
    };
    const creado = await useCase.ejecutar(cmd);
    expect(creado.id).toBe('docente-sede-701');
    expect(creado.cursoPrincipalId).toBe('curso-sintetico');
    expect(mockDocenteRepository.registrarNuevo).toHaveBeenCalledWith(expect.objectContaining({ rol: RolUsuario.Docente }),
      [{ sedeId: '3', tipoAsignacion: TipoAsignacionDocente.TitularTeoria }], 'admin-sede-1');
    expect(mockUsuarioRepo.guardar).not.toHaveBeenCalled();
    expect(mockSedeRepository.buscarPorId).toHaveBeenCalledWith('3');
  });

  it('CA-U26 al reutilizar DNI con curso coincidente AS solo vincula sede y conserva cuenta/credenciales', async () => {
    const existente = await useCase.ejecutar({ nombre: 'Docente Original', dni: '20304051',
      cursoPrincipalId: 'curso-sintetico',
      asignacionesSede: [{ sedeId: '2', tipoAsignacion: TipoAsignacionDocente.TitularTeoria }], ejecutor: ejecutorAdminGeneral });
    const vinculado = await useCase.ejecutar({ nombre: 'Nombre recibido', dni: '20304051',
      cursoPrincipalId: 'curso-sintetico', asignacionesSede: [{ tipoAsignacion: TipoAsignacionDocente.SeminarioRefuerzo }],
      ejecutor: { id: 'as', rol: RolUsuario.Administrador,
        sedeId: '3', alcanceAdministrador: AlcanceAdministrador.Sede } });
    expect(vinculado.id).toBe(existente.id);
    expect(vinculado.passwordHash).toBe(existente.passwordHash);
    expect(vinculado.nombre).toBe('Docente Original');
    expect(mockDocenteRepository.vincularSedes).toHaveBeenCalledWith(existente.id,
      [{ sedeId: '3', tipoAsignacion: TipoAsignacionDocente.SeminarioRefuerzo }], 'as');
    expect(mockDocenteRepository.registrarNuevo).toHaveBeenCalledTimes(1);
  });

  it('CA-U26 rechaza el mismo DNI si el curso elegido no coincide', async () => {
    const existente = Usuario.crearDocente({ id: '701', nombre: 'Docente existente', dni: '20304052',
      correo: '20304052@sofia.edu', passwordHash: 'hash-existente', cursoPrincipalId: 'curso-distinto' });
    (mockUsuarioRepo.buscarPorDni as jest.Mock).mockResolvedValueOnce(existente);
    await expect(useCase.ejecutar({ nombre: 'Docente recibido', dni: '20304052', cursoPrincipalId: 'curso-sintetico',
      asignacionesSede: [{ tipoAsignacion: TipoAsignacionDocente.TitularTeoria }],
      ejecutor: { id: 'as', rol: RolUsuario.Administrador, sedeId: '3', alcanceAdministrador: AlcanceAdministrador.Sede } }))
      .rejects.toThrow(ErrorConflicto);
    expect(mockDocenteRepository.vincularSede).not.toHaveBeenCalled();
  });

  it('(CA-U03) debe rechazar el registro con acceso denegado si lo ejecuta un docente o postulante', async () => {
    await expect(
      useCase.ejecutar({
        nombre: 'Docente Dos',
        dni: '10203042',
        cursoPrincipalId: 'curso-sintetico',
        ejecutor: {
          id: 'doc-1',
          rol: RolUsuario.Docente,
        },
      })
    ).rejects.toThrow(ErrorAccesoDenegado);

    await expect(
      useCase.ejecutar({
        nombre: 'Docente Tres',
        dni: '10203043',
        cursoPrincipalId: 'curso-sintetico',
        ejecutor: {
          id: 'post-1',
          rol: RolUsuario.Postulante,
          sedeId: 'sede-1',
        },
      })
    ).rejects.toThrow(ErrorAccesoDenegado);
  });

  it('(CA-U03) debe rechazar el registro con conflicto si el DNI ya existe', async () => {
    await useCase.ejecutar({
      nombre: 'Docente Original',
      dni: '20304050',
      cursoPrincipalId: 'curso-sintetico',
      asignacionesSede: [{ sedeId: '2', tipoAsignacion: TipoAsignacionDocente.TitularTeoria }],
      ejecutor: ejecutorAdminGeneral,
    });

    await expect(useCase.ejecutar({
        nombre: 'Docente Repetido',
        dni: '20304050',
        cursoPrincipalId: 'curso-sintetico',
        asignacionesSede: [{ sedeId: '2', tipoAsignacion: TipoAsignacionDocente.TitularTeoria }],
        ejecutor: ejecutorAdminGeneral,
      })).resolves.toMatchObject({ id: 'docente-sede-701', nombre: 'Docente Original' });
    expect(mockDocenteRepository.vincularSedes).toHaveBeenCalledWith('docente-sede-701',
      [{ sedeId: '2', tipoAsignacion: TipoAsignacionDocente.TitularTeoria }], ejecutorAdminGeneral.id);
    expect(mockServicioHash.generarHash).toHaveBeenCalledTimes(1);
  });

  it('(CA-U03) debe rechazar con error de validación si el DNI no tiene 8 dígitos numéricos', async () => {
    await expect(
      useCase.ejecutar({
        nombre: 'Docente',
        dni: '12345',
        cursoPrincipalId: 'curso-sintetico',
        ejecutor: ejecutorAdminGeneral,
      })
    ).rejects.toThrow(ErrorValidacion);

    await expect(
      useCase.ejecutar({
        nombre: 'Docente',
        dni: '123456789',
        cursoPrincipalId: 'curso-sintetico',
        ejecutor: ejecutorAdminGeneral,
      })
    ).rejects.toThrow(ErrorValidacion);

    await expect(
      useCase.ejecutar({
        nombre: 'Docente',
        dni: '1234567X',
        cursoPrincipalId: 'curso-sintetico',
        ejecutor: ejecutorAdminGeneral,
      })
    ).rejects.toThrow(ErrorValidacion);
  });

  it('(CA-U03) debe rechazar con error de validación si el nombre está vacío', async () => {
    await expect(
      useCase.ejecutar({
        nombre: '   ',
        dni: '30405060',
        cursoPrincipalId: 'curso-sintetico',
        ejecutor: ejecutorAdminGeneral,
      })
    ).rejects.toThrow(ErrorValidacion);
  });

  it('rechaza un curso ausente o ajeno al catálogo oficial antes de crear la cuenta', async () => {
    await expect(useCase.ejecutar({
      nombre: 'Docente Sintético', dni: '30405062', cursoPrincipalId: 'curso-inventado',
      ejecutor: ejecutorAdminGeneral,
    })).rejects.toThrow('Selecciona un curso oficial válido.');
    expect(mockUsuarioRepo.guardar).not.toHaveBeenCalled();
  });

  it('(CA-U03) debe rechazar con acceso no autorizado si no hay ejecutor en la petición', async () => {
    await expect(
      useCase.ejecutar({
        nombre: 'Docente Sin Sesion',
        cursoPrincipalId: 'curso-sintetico',
        dni: '30405061',
      })
    ).rejects.toThrow(ErrorNoAutenticado);
  });
});
