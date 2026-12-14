import { CompletarCierreSimulacro } from './cerrar-simulacro.use-case';
import { IntentoParaReportes } from '../dominio/examen';

it('CA-RR02 espera que todos los intentos finalicen y aparezcan en Resultados', async () => {
  const intento: IntentoParaReportes = {
    id: 'e', simulacroId: 's', postulanteId: 'p', inicio: new Date(0), cierre: null,
    carrera: null, sedeId: null, condicion: null,
  };
  const listar = jest.fn(async (_id: string, despues?: string) => despues ? [] : [intento]);
  const contar = jest.fn().mockResolvedValueOnce(0).mockResolvedValueOnce(1);
  const cerrar = jest.fn();
  const caso = new CompletarCierreSimulacro(listar, contar, cerrar, async () => new Date(0), () => new Date(20));
  await expect(caso.ejecutar('s')).resolves.toBe(false);
  expect(contar).not.toHaveBeenCalled();
  intento.cierre = new Date(10);
  await expect(caso.ejecutar('s')).resolves.toBe(false);
  expect(cerrar).not.toHaveBeenCalled();
  await expect(caso.ejecutar('s')).resolves.toBe(true);
  expect(listar).toHaveBeenLastCalledWith('s', 'e');
  expect(cerrar).toHaveBeenCalledWith('s');
});

test('CA-RE11 no cierra antes del fin programado ni crea intentos para ausentes', async () => {
  const listar = jest.fn().mockResolvedValue([]);
  const contar = jest.fn();
  const cerrar = jest.fn();
  const caso = new CompletarCierreSimulacro(listar, contar, cerrar,
    async () => new Date('2026-12-11T12:00:00Z'), () => new Date('2026-12-11T11:59:59Z'));
  await expect(caso.ejecutar('simulacro')).resolves.toBe(false);
  expect(listar).not.toHaveBeenCalled();
  expect(contar).not.toHaveBeenCalled();
  expect(cerrar).not.toHaveBeenCalled();
});

test('CA-RE11 cierra si no hay intentos iniciados una vez vencido el periodo', async () => {
  const cerrar = jest.fn();
  const caso = new CompletarCierreSimulacro(async () => [], async () => 0, cerrar,
    async () => new Date(10), () => new Date(10));
  await expect(caso.ejecutar('simulacro-sin-intentos')).resolves.toBe(true);
  expect(cerrar).toHaveBeenCalledWith('simulacro-sin-intentos');
});
