import { DatosInicialesPostulante, Examen } from '../dominio/examen';
import { ExamenRepository } from '../dominio/examen-repository';
import { IniciarExamenUseCase, consultarPropio } from './iniciar-examen.use-case';
import { TransaccionExamen } from './transaccion-examen.port';

function preparar(consultarDatos?: () => Promise<DatosInicialesPostulante>, coordinarInicio?: () => Promise<boolean>) {
  let instante = new Date(0);
  let guardado: Examen | null = null;
  const inicializar = jest.fn();
  const examenes: ExamenRepository = {
    buscar: async id => guardado?.id === id ? guardado : null,
    buscarIntento: async () => guardado,
    insertar: async examen => guardado ??= examen,
    consolidar: jest.fn(),
    consultarFinalizado: jest.fn(),
    buscarVencidos: jest.fn(),
  };
  const programacion = { sedeId: '1', inicioProgramado: new Date(0), finProgramado: new Date(120_000) };
  const simulacro = { id: 's', duracionMinutos: 1, ...programacion, preguntas: [] };
  const transaccion: TransaccionExamen = operar => operar({ examenes, consultarSimulacro: async () => simulacro,
    consultarProgramacion: async () => programacion, coordinarInicio });
  return {
    transaccion, inicializar, avanzar: (ms: number) => { instante = new Date(ms); },
    iniciar: new IniciarExamenUseCase(transaccion, () => instante, () => 'e', inicializar,
      consultarDatos ?? (async () => ({ carrera: null, sedeId: '1', condicion: null }))),
  };
}

it('CA-RR02 reanuda un intento activo y rechaza nuevos intentos durante el cierre', async () => {
  const coordinar = jest.fn().mockResolvedValueOnce(false).mockResolvedValue(true);
  const activo = preparar(undefined, coordinar);
  const primero = await activo.iniciar.ejecutar('u', 's');
  await expect(activo.iniciar.ejecutar('u', 's')).resolves.toEqual(primero);
  const nuevo = preparar(undefined, coordinar);
  await expect(nuevo.iniciar.ejecutar('otro', 's')).rejects.toMatchObject({ codigo: 'conflicto' });
  expect(nuevo.inicializar).not.toHaveBeenCalled();
});

it('CA-RR01 conserva carrera, sede y condición al reanudar un intento', async () => {
  const consultar = jest.fn()
    .mockResolvedValueOnce({ carrera: 'MEDICINA', sedeId: '1', condicion: null })
    .mockResolvedValue({ carrera: 'DERECHO', sedeId: '2', condicion: 'LIBRE' });
  const { iniciar } = preparar(consultar);
  await iniciar.ejecutar('u', 's');
  const { examen } = await iniciar.ejecutar('u', 's');
  expect(examen.datosIniciales).toEqual({ carrera: 'MEDICINA', sedeId: '1', condicion: null });
  expect(consultar).toHaveBeenCalledTimes(1);
});

it('CA-RE02 conserva el primer inicio y rechaza reiniciar un intento vencido', async () => {
  const { iniciar, avanzar, inicializar } = preparar();
  const primero = await iniciar.ejecutar('u', 's');
  avanzar(59_999);
  expect(await iniciar.ejecutar('u', 's')).toEqual(primero);
  expect(inicializar).toHaveBeenCalledTimes(1);
  avanzar(60_000);
  await expect(iniciar.ejecutar('u', 's')).rejects.toMatchObject({ codigo: 'vencido' });
});

it('CA-RE01 valida propiedad antes de devolver el simulacro', async () => {
  const { iniciar, transaccion } = preparar();
  await iniciar.ejecutar('u', 's');
  const proyectar = jest.fn(async examen => examen.id);
  await expect(consultarPropio(transaccion, 'e', 'u', proyectar)).resolves.toBe('e');
  await expect(consultarPropio(transaccion, 'e', 'otro', proyectar)).rejects.toMatchObject({ codigo: 'no-encontrado' });
  await expect(consultarPropio(transaccion, 'inexistente', 'u', proyectar)).rejects.toMatchObject({ codigo: 'no-encontrado' });
  expect(proyectar).toHaveBeenCalledTimes(1);
});
