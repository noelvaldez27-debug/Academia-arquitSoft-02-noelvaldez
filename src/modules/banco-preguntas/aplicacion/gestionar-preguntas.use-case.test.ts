import { PreguntaRepository } from '../dominio/pregunta-repository';
import { ActorBanco } from './actor-banco';
import { GestionarPreguntasUseCase } from './gestionar-preguntas.use-case';

const general: ActorBanco = { id: 'a', permiso: 'general' };
const contenido = {
  enunciado: ' Pregunta ', correcta: 'B' as const,
  alternativas: { A: 'uno', B: 'dos', C: 'tres', D: 'cuatro', E: 'cinco' },
};

test('CA-BP01 restringe el alta directa al administrador general', async () => {
  const guardar = jest.fn();
  const casos = new GestionarPreguntasUseCase({ guardar } as unknown as PreguntaRepository, () => 'p');
  await expect(casos.crear({ id: 'd', permiso: 'docente' }, 'c', contenido)).rejects.toThrow('administrador general');
  expect(guardar).not.toHaveBeenCalled();
});

test('CA-BP01 registra una pregunta validada en el curso', async () => {
  const guardar = jest.fn();
  const repositorio = { curso: async () => ({ id: 'c', nombre: 'Matemática' }), guardar };
  const casos = new GestionarPreguntasUseCase(repositorio as unknown as PreguntaRepository, () => 'p');
  await expect(casos.crear(general, 'c', contenido)).resolves.toMatchObject({
    id: 'p', cursoId: 'c', enunciado: 'Pregunta', correcta: 'B', habilitada: true,
  });
  expect(guardar).toHaveBeenCalledTimes(1);
});

test('CA-BP05 protege la revisión docente de una edición directa', async () => {
  const guardar = jest.fn();
  const casos = new GestionarPreguntasUseCase({
    guardar, buscar: async () => ({ ...contenido, propuestaId: 'propuesta' }),
  } as unknown as PreguntaRepository, () => 'p');
  await expect(casos.editar(general, 'p', contenido)).rejects.toThrow('validación docente');
  expect(guardar).not.toHaveBeenCalled();
});

test('CA-BP01 edita preguntas manuales y mantiene el curso y el estado si se omite el indicador', async () => {
  const guardar = jest.fn();
  const actual = { ...contenido, id: 'p', cursoId: 'c', propuestaId: null, habilitada: false };
  const repo = {
    guardar, buscar: async (id: string) => id === 'p' ? actual : null,
    listar: async () => ({ datos: [actual], pagina: 1, limite: 20, total: 1, hayMas: false }),
    curso: async () => null,
  } as unknown as PreguntaRepository;
  const casos = new GestionarPreguntasUseCase(repo, () => 'p');
  await expect(casos.editar(general, 'p', { ...contenido, correcta: 'C' }))
    .resolves.toMatchObject({ cursoId: 'c', correcta: 'C', habilitada: false });
  await expect(casos.editar(general, 'p', { ...contenido, habilitada: true }))
    .resolves.toMatchObject({ habilitada: true });
  await expect(casos.editar(general, 'ausente', contenido)).rejects.toThrow('no encontrada');
  await expect(casos.crear(general, 'ausente', contenido)).rejects.toThrow('Curso no encontrado');
  await expect(casos.listar(general, 'c', { pagina: 1, limite: 20, q: '' })).resolves.toMatchObject({ datos: [actual], total: 1 });
  expect(guardar).toHaveBeenCalledTimes(2);
});

test('RF41/CA-BP10 aplica la sede autenticada al listado AS y conserva AG global y docente restringido', async () => {
  const listar = jest.fn().mockResolvedValue({ datos: [], pagina: 1, limite: 20, total: 0, hayMas: false });
  const casos = new GestionarPreguntasUseCase({ listar } as unknown as PreguntaRepository, () => 'p');
  const filtros = { pagina: 2, limite: 10, q: 'fracción', temaId: 'tema-1', habilitada: true };
  await casos.listar({ id: 'as', permiso: 'sede', sedeId: '4' }, 'aritmetica', filtros);
  expect(listar).toHaveBeenCalledWith('aritmetica', { ...filtros, sedeId: '4' });
  await casos.listar(general, 'aritmetica', filtros);
  expect(listar).toHaveBeenLastCalledWith('aritmetica', filtros);
  await expect(casos.listar({ id: 'as', permiso: 'sede' }, 'aritmetica', filtros)).rejects.toMatchObject({ tipo: 'acceso' });
  await expect(casos.listar({ id: 'docente', permiso: 'docente' }, 'aritmetica', filtros)).rejects.toMatchObject({ tipo: 'acceso' });
  expect(listar).toHaveBeenCalledTimes(2);
});

test('la edición heredada no puede sobrescribir una pregunta versionada por sede', async () => {
  const guardar = jest.fn();
  const casos = new GestionarPreguntasUseCase({ buscar: async () => ({
    ...contenido, id: 'p', cursoId: 'c', sedeId: '4', propuestaId: null, habilitada: true,
  }), guardar } as unknown as PreguntaRepository, () => 'p');
  await expect(casos.editar(general, 'p', { ...contenido, enunciado: 'cambio' }))
    .rejects.toThrow('nueva versión validada por el docente');
  expect(guardar).not.toHaveBeenCalled();
});

test('CA-BP01 exige un nombre de curso y conserva el identificador generado', async () => {
  const guardarCurso = jest.fn();
  const casos = new GestionarPreguntasUseCase({ guardarCurso } as unknown as PreguntaRepository, () => 'c');
  await expect(casos.guardarCurso(general, ' ')).rejects.toThrow('nombre');
  await expect(casos.guardarCurso(general, ' Matemática ')).resolves.toEqual({ id: 'c', nombre: 'Matemática' });
  expect(guardarCurso).toHaveBeenCalledTimes(1);
});
