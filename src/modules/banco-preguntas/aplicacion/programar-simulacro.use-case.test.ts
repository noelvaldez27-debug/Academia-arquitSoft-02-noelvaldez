import { ProgramarSimulacroUseCase } from './programar-simulacro.use-case';

const ahora = new Date('2027-01-01T00:00:00Z');
const entrada = { sedeId: '2', inicio: '2027-01-01T01:00:00Z', fin: '2027-01-01T02:00:00Z' };

it('CA-RE09 permite al administrador general programar una ventana futura para una sede', async () => {
  const programar = jest.fn().mockResolvedValue('actualizado');
  const caso = new ProgramarSimulacroUseCase({ programar }, () => ahora);
  await expect(caso.ejecutar({ id: 'ag', permiso: 'general' }, 'sim', entrada)).resolves.toMatchObject({
    simulacroId: 'sim', sedeId: '2', inicioProgramado: new Date(entrada.inicio), finProgramado: new Date(entrada.fin),
  });
  expect(programar).toHaveBeenCalledWith({ simulacroId: 'sim', sedeId: '2',
    inicioProgramado: new Date(entrada.inicio), finProgramado: new Date(entrada.fin) });
});

it('CA-RE09 limita al administrador de sede a su propia sede y rechaza ventanas inválidas', async () => {
  const programar = jest.fn().mockResolvedValue('actualizado');
  const caso = new ProgramarSimulacroUseCase({ programar }, () => ahora);
  const sede = { id: 'as', permiso: 'sede' as const, sedeId: '2' };
  await expect(caso.ejecutar(sede, 'sim', { ...entrada, sedeId: '3' })).rejects.toThrow('permiso');
  await expect(caso.ejecutar(sede, 'sim', { ...entrada, inicio: '2026-12-31T23:00:00Z' })).rejects.toThrow('ventana');
  await expect(caso.ejecutar(sede, 'sim', { ...entrada, inicio: '2027-02-29T01:00:00Z' })).rejects.toThrow('ventana');
  await expect(caso.ejecutar(sede, 'sim', { ...entrada, fin: entrada.inicio })).rejects.toThrow('ventana');
  expect(programar).not.toHaveBeenCalled();
});

it('CA-RE09 traduce estados de persistencia sin exponer errores internos', async () => {
  const caso = new ProgramarSimulacroUseCase({ programar: async () => 'conflicto' }, () => ahora);
  await expect(caso.ejecutar({ id: 'ag', permiso: 'general' }, 'sim', entrada)).rejects.toThrow('congelado');
});
