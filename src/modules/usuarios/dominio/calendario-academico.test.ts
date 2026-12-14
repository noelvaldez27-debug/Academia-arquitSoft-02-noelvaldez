import { cantidadSemanasCiclo, validarCicloAcademico } from './calendario-academico';

describe('calendario académico', () => {
  it('acepta ciclos lunes-sábado con semanas completas y cuenta sus semanas', () => {
    expect(validarCicloAcademico('2026-12-07', '2026-12-12')).toBe(true);
    expect(cantidadSemanasCiclo('2026-12-07', '2026-12-26')).toBe(3);
  });
  it('rechaza ciclos que inician otro día, terminan otro día o incluyen semanas parciales', () => {
    expect(validarCicloAcademico('2026-12-08', '2026-12-12')).toBe(false);
    expect(validarCicloAcademico('2026-12-07', '2026-12-13')).toBe(false);
    expect(validarCicloAcademico('2026-12-07', '2026-12-18')).toBe(false);
    expect(validarCicloAcademico('2026-02-30', '2026-03-07')).toBe(false);
  });
});
