import { trabajosProgramadosHabilitados } from './trabajos-programados';

it('mantiene los trabajos programados habilitados por omisión', () => {
  expect(trabajosProgramadosHabilitados(undefined)).toBe(true);
  expect(trabajosProgramadosHabilitados('1')).toBe(true);
});

it('permite deshabilitar trabajos al ejecutar réplicas API', () => {
  expect(trabajosProgramadosHabilitados('0')).toBe(false);
});
