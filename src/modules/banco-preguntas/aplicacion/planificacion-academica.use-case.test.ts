import { PlanificacionAcademicaUseCase, validarCiclo, type PlanificacionRepository } from './planificacion-academica.use-case';
import type { ActorBanco } from './actor-banco';

const ciclo = { id: '11111111-1111-4111-8111-111111111111', nombre: 'Ciclo sintético', iniciaEl: '2026-12-07', terminaEl: '2026-12-26', cerradoEn: null };
const admin: ActorBanco = { id: '10', permiso: 'sede', sedeId: '3' };
const general: ActorBanco = { id: '1', permiso: 'general' };
describe('planificación académica semanal', () => {
  const repo = { listar: jest.fn(), crearTema: jest.fn(), editarTema: jest.fn(), cicloTema: jest.fn(), historialTema: jest.fn(), guardarLimite: jest.fn(),
    resolverCurso: jest.fn(), crearPreview: jest.fn(), confirmarPreview: jest.fn(), listarCursosOficiales: jest.fn() } as unknown as jest.Mocked<PlanificacionRepository>;
  const caso = new PlanificacionAcademicaUseCase(repo, {
    ciclo: async id => id === ciclo.id ? ciclo : null, curso: async id => id === 'algebra',
    alcanceDocente: async () => ({ activo: true, cursoPrincipalId: 'algebra', sedesActivas: [{ id: '3' }] }),
  }, () => 'synthetic-id');
  beforeEach(() => jest.clearAllMocks());

  it('acepta únicamente ciclos lunes-sábado de semanas completas', () => {
    expect(validarCiclo('2026-12-07', '2026-12-26')).toBe(true);
    expect(validarCiclo('2026-12-08', '2026-12-26')).toBe(false);
    expect(validarCiclo('2026-12-07', '2026-12-18')).toBe(false);
  });
  it('calcula dinámicamente las 11 semanas del ciclo de enero a marzo de 2027', async () => {
    const cicloVerano = { ...ciclo, id: '22222222-2222-4222-8222-222222222222', iniciaEl: '2027-01-04', terminaEl: '2027-03-20' };
    const contexto = { ciclo: async (id: string) => id === cicloVerano.id ? cicloVerano : ciclo, curso: async () => true,
      alcanceDocente: async () => ({ activo: true, cursoPrincipalId: 'algebra', sedesActivas: [{ id: '3' }] }) };
    const casoVerano = new PlanificacionAcademicaUseCase(repo, contexto, () => 'preview-verano');
    repo.listarCursosOficiales.mockResolvedValue(Array.from({ length: 17 }, (_, i) => ({ id: `c${i}`, nombre: `Curso ${i}` })));
    repo.crearPreview.mockResolvedValue({ id: 'preview-verano' });
    await expect(casoVerano.datosPlantilla(general, cicloVerano.id)).resolves.toMatchObject({ cantidadSemanas: 11, cursos: expect.arrayContaining([{ id: 'c0', nombre: 'Curso 0' }]) });
    expect(repo.crearPreview).not.toHaveBeenCalled();
    const semanas = Array.from({ length: 11 }, (_, i) => i + 1);
    const filas = Array.from({ length: 17 }, (_, c) => semanas.map(semana => ({ fila: c + 2, celdaOrigen: `${String.fromCharCode(66 + semana - 1)}${c + 2}`,
      semana, curso: `Curso ${c}`, tema: `Tema sintético ${c}-${semana}` }))).flat();
    await casoVerano.previsualizarExcel(general, cicloVerano.id, { semanas, filas, errores: [] });
    expect(repo.crearPreview).toHaveBeenCalledWith('preview-verano', '1', cicloVerano.id,
      expect.arrayContaining([expect.objectContaining({ cursoNombre: 'Curso 0', semana: 1, estado: 'NUEVO' })]), semanas, []);
    expect(repo.crearPreview.mock.calls.at(-1)?.[3]).toHaveLength(187);
  });
  it('permite solo al administrador general crear temas comunes en semanas/cursos válidos', async () => {
    repo.crearTema.mockResolvedValue({ id: 'tema-sintetico' });
    await caso.crearTema(general, { cicloId: ciclo.id, semana: 2, cursoId: 'algebra', nombre: 'Funciones' });
    expect(repo.crearTema).toHaveBeenCalledWith('1', ciclo.id, 2, 'algebra', 'Funciones', '2026-12-14', '2026-12-19');
    await expect(caso.crearTema(admin, { cicloId: ciclo.id, semana: 1, cursoId: 'algebra', nombre: 'Tema' })).rejects.toThrow('Solo el administrador general');
    await expect(caso.crearTema(general, { cicloId: ciclo.id, semana: 4, cursoId: 'algebra', nombre: 'Tema' })).rejects.toThrow('no pertenece');
  });
  it('permite al administrador general mutar el temario común y reserva el límite al administrador de sede', async () => {
    repo.listar.mockResolvedValue([]);
    await expect(caso.listar(general, ciclo.id)).resolves.toEqual([]);
    await expect(caso.listar(general, ciclo.id, '3')).rejects.toThrow('no se filtra por sede');
    repo.crearTema.mockResolvedValue({ id: 'tema-sintetico' });
    await expect(caso.crearTema(general, { cicloId: ciclo.id, semana: 1, cursoId: 'algebra', nombre: 'Funciones' })).resolves.toBeDefined();
    repo.cicloTema.mockResolvedValue(ciclo.id);
    repo.editarTema.mockResolvedValue({ id: 'tema-sintetico' });
    await expect(caso.editarTema(general, 'tema-sintetico', 'Funciones 2')).resolves.toBeDefined();
    await expect(caso.guardarLimite(general, { sedeId: '3', cicloId: ciclo.id, semana: 1, fechaHora: '2026-12-11T17:30' })).rejects.toThrow('Solo el administrador de sede');
    repo.crearPreview.mockResolvedValue({ id: 'preview-sintetico' });
    repo.confirmarPreview.mockResolvedValue({ creadas: 0 });
    await expect(caso.previsualizarExcel(general, ciclo.id, { semanas: [1,2,3], filas: [], errores: [] })).resolves.toBeDefined();
    await expect(caso.confirmarExcel(general, 'preview-sintetico', ciclo.id)).resolves.toBeDefined();
    expect(repo.crearTema).toHaveBeenCalled();
    expect(repo.editarTema).toHaveBeenCalled();
    expect(repo.guardarLimite).not.toHaveBeenCalled();
    expect(repo.crearPreview).toHaveBeenCalledTimes(1);
    expect(repo.confirmarPreview).toHaveBeenCalledWith('preview-sintetico', '1', ciclo.id);
  });
  it('permite al docente leer únicamente curso y sede de asignación vigente', async () => {
    repo.listar.mockResolvedValue([]);
    await caso.listar({ id: '20', permiso: 'docente', sedeId: '3' }, ciclo.id);
    expect(repo.listar).toHaveBeenCalledWith(ciclo.id, '3', undefined, 'algebra', '');
    await expect(caso.listar({ id: '20', permiso: 'docente', sedeId: '4' }, ciclo.id)).rejects.toThrow();
  });
  it('permite a AS leer el temario común y solo asociar la fecha límite con su sede autenticada', async () => {
    repo.listar.mockResolvedValue([]); repo.guardarLimite.mockResolvedValue({});
    await caso.listar(admin,ciclo.id);
    expect(repo.listar).toHaveBeenCalledWith(ciclo.id,'3',undefined,undefined,'');
    await caso.guardarLimite(admin,{cicloId:ciclo.id,semana:1,fechaHora:'2026-12-11T17:00'});
    expect(repo.guardarLimite).toHaveBeenCalledWith('10','3',ciclo.id,1,expect.any(Date),'2026-12-07','2026-12-12');
    await expect(caso.guardarLimite({...admin,sedeId:'4'},{sedeId:'3',cicloId:ciclo.id,semana:1,fechaHora:'2026-12-11T17:00'})).rejects.toThrow('fuera de tu alcance');
  });
  it('valida límite local Lima dentro de la semana y entrega el instante UTC equivalente', async () => {
    repo.guardarLimite.mockResolvedValue({});
    await caso.guardarLimite(admin, { cicloId: ciclo.id, semana: 1, fechaHora: '2026-12-11T17:30' });
    expect(repo.guardarLimite.mock.calls[0][4].toISOString()).toBe('2026-12-11T22:30:00.000Z');
    await expect(caso.guardarLimite(admin, { cicloId: ciclo.id, semana: 1, fechaHora: '2026-12-13T10:00' })).rejects.toThrow('lunes a sábado');
  });
  it('previsualiza Excel con filas duplicadas e inválidas y confirma solo el administrador general', async () => {
    repo.listarCursosOficiales.mockResolvedValue([{ id: 'algebra', nombre: 'Álgebra' }]);
    repo.crearPreview.mockImplementation(async (_id, _actor, _ciclo, filas) => ({ filas }));
    const r = await caso.previsualizarExcel(general, ciclo.id, { semanas: [1, 2, 3], errores: [], filas: [
      { fila: 4, celdaOrigen: 'B4', semana: 1, curso: 'Algebra', tema: 'Funciones' },
      { fila: 5, celdaOrigen: 'B5', semana: 1, curso: 'Álgebra', tema: 'Funciones' },
      { fila: 6, celdaOrigen: 'D6', semana: 3, curso: 'Álgebra', tema: '' },
    ] }) as { filas: { estado: string }[] };
    expect(r.filas.map(f => f.estado)).toEqual(['NUEVO', 'DUPLICADO', 'INVALIDO']);
    repo.confirmarPreview.mockResolvedValue({ creadas: 1 });
    await caso.confirmarExcel(general, 'preview-sintetico', ciclo.id);
    expect(repo.confirmarPreview).toHaveBeenCalledWith('preview-sintetico', '1', ciclo.id);
    await expect(caso.previsualizarExcel(admin, ciclo.id, { semanas: [1, 2, 3], filas: [], errores: [] })).rejects.toThrow('Solo el administrador general');
  });
  it('requiere una matriz con el mismo número de semanas completas y niega importar a un administrador de sede', async () => {
    await expect(caso.previsualizarExcel(general, ciclo.id, { semanas: [1, 2], filas: [], errores: [] }))
      .rejects.toThrow('3 semanas del ciclo');
    await expect(caso.previsualizarExcel(admin, ciclo.id, { semanas: [1, 2, 3], filas: [], errores: [] }))
      .rejects.toThrow('Solo el administrador general');
    expect(repo.crearPreview).not.toHaveBeenCalled();
  });
});
