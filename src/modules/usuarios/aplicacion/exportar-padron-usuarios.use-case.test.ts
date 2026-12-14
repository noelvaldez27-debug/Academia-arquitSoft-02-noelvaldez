import { AlcanceAdministrador, RolUsuario } from '../dominio';
import type { UsuarioRepository, SedeRepository } from '../dominio';
import { ListarUsuariosUseCase } from './listar-usuarios.use-case';
import { ExportarPadronUsuariosUseCase } from './exportar-padron-usuarios.use-case';

describe('ExportarPadronUsuariosUseCase', () => {
  it('exporta todas las coincidencias y limita al administrador de sede a sus vínculos', async () => {
    const usuario = { id: '14', nombre: 'Docente Sintético', dni: '00123456', correo: 'docente@example.test', rol: RolUsuario.Docente,
      activo: true, sedeId: null, carrera: null, condicion: null, estado: 'ACTIVO' as const, ciclos: [], cursoPrincipalId: 'algebra',
      sedes: [{ id: '2', nombre: 'Central', tipoAsignacion: 'TITULAR_TEORIA' as const }, { id: '3', nombre: 'Urin', tipoAsignacion: 'SEMINARIO_REFUERZO' as const }] };
    const repo = { listar: jest.fn().mockResolvedValue({ usuarios: [usuario], total: 1, pagina: 1, limite: 15 }) } as unknown as UsuarioRepository;
    const sedes = { buscarPorId: jest.fn(), listarTodas: jest.fn() } as unknown as SedeRepository;
    const generador = { estudiantes: jest.fn(), docentes: jest.fn().mockResolvedValue(Buffer.from('xlsx')) };
    const caso = new ExportarPadronUsuariosUseCase(new ListarUsuariosUseCase(repo), sedes,
      { existeCursoOficial: jest.fn(), listarCursosOficiales: async () => [{ id: 'algebra', nombre: 'Álgebra' }] }, generador);

    await caso.ejecutar('DOCENTES', { ejecutor: { id: '9', rol: RolUsuario.Administrador, sedeId: '2', alcanceAdministrador: AlcanceAdministrador.Sede } });

    expect(repo.listar).toHaveBeenCalledWith(expect.objectContaining({ rol: RolUsuario.Docente, sedeId: '2', sedeVinculadaSoloId: '2', sinPaginacion: true }));
    expect(generador.docentes).toHaveBeenCalledWith([expect.objectContaining({ dni: '00123456', curso: 'Álgebra', sede: 'Central' })]);
    expect(generador.docentes.mock.calls[0][0]).toHaveLength(1);
  });
});
