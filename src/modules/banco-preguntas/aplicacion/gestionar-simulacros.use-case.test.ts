import { Pregunta } from '../dominio/pregunta';
import { PreguntaRepository } from '../dominio/pregunta-repository';
import { GestionarSimulacrosUseCase } from './gestionar-simulacros.use-case';

const general = { id: 'a', permiso: 'general' as const };
const sede = { id: 'as', permiso: 'sede' as const, sedeId: '2' };
const pregunta: Pregunta = {
  id: 'p1', cursoId: 'c', propuestaId: null, habilitada: true, enunciado: 'Pregunta',
  alternativas: { A: '1', B: '2', C: '3', D: '4', E: '5' }, correcta: 'A',
};
const configuracion = { id: 's', nombre: 'Simulacro sintético', duracionMinutos: 25, preguntas: ['p2', 'p1'] };

test('CA-BP06 conserva el orden y entrega las claves por un contrato separado', async () => {
  const guardarSimulacro = jest.fn();
  const banco = {
    buscar: async (id: string) => ({ ...pregunta, id, sedeId:'2' }),
    buscarSimulacro: async () => configuracion,
    guardarSimulacro,
  } as unknown as PreguntaRepository;
  const casos = new GestionarSimulacrosUseCase(banco, () => 's');
  await casos.guardar(sede, { ...configuracion, sedeId:'2' });
  expect(guardarSimulacro).toHaveBeenCalledWith({ ...configuracion, sedeId:'2' });
  const paraRendicion = await casos.consultar('s');
  expect(paraRendicion.preguntas.map(p => p.id)).toEqual(['p2', 'p1']);
  expect(paraRendicion.preguntas[0]).not.toHaveProperty('correcta');
  expect(await casos.clave('s')).toEqual([{ preguntaId: 'p2', correcta: 'A' }, { preguntaId: 'p1', correcta: 'A' }]);
});

test('CA-BP06 rechaza preguntas inhabilitadas y evita guardar la configuración', async () => {
  const guardarSimulacro = jest.fn();
  const banco = { buscar: async () => ({ ...pregunta, habilitada: false }), guardarSimulacro } as unknown as PreguntaRepository;
  const casos = new GestionarSimulacrosUseCase(banco, () => 's');
  await expect(casos.guardar(sede, { ...configuracion, sedeId:'2' })).rejects.toThrow('habilitadas');
  expect(guardarSimulacro).not.toHaveBeenCalled();
});

test('CA-BP06 distingue una selección inválida de una configuración inexistente', async () => {
  const guardarSimulacro = jest.fn();
  const casos = new GestionarSimulacrosUseCase({
    buscarSimulacro: async () => null, guardarSimulacro,
  } as unknown as PreguntaRepository, () => 's');
  await expect(casos.guardar(sede, { nombre: 'Simulacro', duracionMinutos: 5, preguntas: ['p1', 'p1'], sedeId:'2' })).rejects.toThrow('distintas');
  await expect(casos.guardar(sede, { nombre: 'Simulacro', duracionMinutos: 0, preguntas: ['p1'], sedeId:'2' })).rejects.toThrow('duración');
  await expect(casos.guardar(sede, { ...configuracion, sedeId:'2' }, 'ausente')).rejects.toThrow('Simulacro no encontrado');
  await expect(casos.clave('ausente')).rejects.toThrow('Simulacro no encontrado');
  expect(guardarSimulacro).not.toHaveBeenCalled();
});

test('CA-BP09 requiere un nombre no vacío y normaliza espacios externos', async () => {
  const guardarSimulacro = jest.fn();
  const banco = { buscar: async (id: string) => ({ ...pregunta, id, sedeId:'2' }), guardarSimulacro } as unknown as PreguntaRepository;
  const casos = new GestionarSimulacrosUseCase(banco, () => 's-nuevo');
  await expect(casos.guardar(sede, { nombre: '   ', duracionMinutos: 20, preguntas: ['p1'], sedeId:'2' }))
    .rejects.toThrow('nombre');
  await expect(casos.guardar(sede, { nombre: '  Simulacro sintético  ', duracionMinutos: 20, preguntas: ['p1'], sedeId:'2' }))
    .resolves.toMatchObject({ id: 's-nuevo', nombre: 'Simulacro sintético', duracionMinutos: 20 });
});

test('RF52 mantiene al administrador general en solo lectura para crear o editar simulacros', async () => {
  const guardarSimulacro=jest.fn();
  const casos=new GestionarSimulacrosUseCase({guardarSimulacro} as unknown as PreguntaRepository,()=> 's');
  await expect(casos.guardar(general,{nombre:'Simulacro',duracionMinutos:20,preguntas:['p1'],sedeId:'2'}))
    .rejects.toMatchObject({tipo:'acceso'});
  expect(guardarSimulacro).not.toHaveBeenCalled();
});

test('F7.9a permite a AS crear un borrador vacío y deriva la sede del actor autenticado', async () => {
  const guardarSimulacro = jest.fn();
  const casos = new GestionarSimulacrosUseCase({ guardarSimulacro } as unknown as PreguntaRepository, () => 'sim-integral');
  await expect(casos.guardar(sede, { nombre: 'Simulacro integral sintético', duracionMinutos: 60, preguntas: [] }))
    .resolves.toEqual({ id: 'sim-integral', nombre: 'Simulacro integral sintético', duracionMinutos: 60,
      preguntas: [], sedeId: '2' });
  expect(guardarSimulacro).toHaveBeenCalledWith({ id: 'sim-integral', nombre: 'Simulacro integral sintético',
    duracionMinutos: 60, preguntas: [], sedeId: '2' });
});

test('RF62 permite a AS actualizar nombre y duración solo en su borrador', async () => {
  const actualizar = jest.fn().mockResolvedValue('actualizado');
  const banco = { buscarSimulacro: async () => ({ ...configuracion, sedeId: '2' }) } as unknown as PreguntaRepository;
  const casos = new GestionarSimulacrosUseCase(banco, () => 'nuevo', { actualizar, retirar: jest.fn() });
  await expect(casos.guardar(sede, { nombre: '  Nombre actualizado ', duracionMinutos: 45, preguntas: [], sedeId: '2' }, 's'))
    .resolves.toMatchObject({ id: 's', nombre: 'Nombre actualizado', duracionMinutos: 45, sedeId: '2' });
  expect(actualizar).toHaveBeenCalledWith({ id: 's', sedeId: '2', actorId: 'as', nombre: 'Nombre actualizado', duracionMinutos: 45 });
});

test('RF52 mantiene GET de configuración global para AG y limitado a la sede autenticada para AS', async () => {
  const config = { ...configuracion, sedeId: '2' };
  const casos = new GestionarSimulacrosUseCase({ buscarSimulacro: async () => config } as unknown as PreguntaRepository, () => 'nuevo');
  await expect(casos.configuracion(general, 's')).resolves.toEqual(config);
  await expect(casos.configuracion(sede, 's')).resolves.toEqual(config);
  await expect(casos.configuracion({ ...sede, sedeId: '3' }, 's')).rejects.toMatchObject({ tipo: 'no-encontrado' });
  await expect(casos.configuracion({ id: 'd', permiso: 'docente', sedeId: '2' }, 's')).rejects.toMatchObject({ tipo: 'acceso' });
});

test('RF62 niega a AG la edición y a AS el acceso cruzado de sede', async () => {
  const actualizar = jest.fn();
  const banco = { buscarSimulacro: async () => ({ ...configuracion, sedeId: '3' }) } as unknown as PreguntaRepository;
  const casos = new GestionarSimulacrosUseCase(banco, () => 'nuevo', { actualizar, retirar: jest.fn() });
  await expect(casos.guardar(general, { nombre: 'X', duracionMinutos: 20, preguntas: [] }, 's'))
    .rejects.toMatchObject({ tipo: 'acceso' });
  await expect(casos.guardar(sede, { nombre: 'X', duracionMinutos: 20, preguntas: [] }, 's'))
    .rejects.toMatchObject({ tipo: 'conflicto' });
  expect(actualizar).not.toHaveBeenCalled();
});

test('RF62 informa conflicto cuando el borrador está publicado o tiene intentos', async () => {
  const actualizar = jest.fn().mockResolvedValue('conflicto');
  const retirar = jest.fn().mockResolvedValue('conflicto');
  const banco = { buscarSimulacro: async () => ({ ...configuracion, sedeId: '2' }) } as unknown as PreguntaRepository;
  const casos = new GestionarSimulacrosUseCase(banco, () => 'nuevo', { actualizar, retirar });
  await expect(casos.guardar(sede, { nombre: 'X', duracionMinutos: 20, preguntas: [] }, 's'))
    .rejects.toMatchObject({ tipo: 'conflicto' });
  await expect(casos.retirarBorrador({ ...sede, id: '11' }, 's')).rejects.toMatchObject({ tipo: 'conflicto' });
});

test('RF62 permite el retiro lógico solo al AS responsable y no a AG', async () => {
  const retirar = jest.fn().mockResolvedValue('actualizado');
  const casos = new GestionarSimulacrosUseCase({} as PreguntaRepository, () => 'nuevo', { actualizar: jest.fn(), retirar });
  await expect(casos.retirarBorrador({ ...sede, id: '11' }, 's')).resolves.toEqual({ id: 's', eliminado: true });
  await expect(casos.retirarBorrador(general, 's')).rejects.toMatchObject({ tipo: 'acceso' });
  expect(retirar).toHaveBeenCalledTimes(1);
  expect(retirar).toHaveBeenCalledWith({ id: 's', sedeId: '2', actorId: '11' });
});
