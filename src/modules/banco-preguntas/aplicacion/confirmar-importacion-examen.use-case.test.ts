import { ConfirmarImportacionExamenUseCase } from './confirmar-importacion-examen.use-case';
import type { ConfirmarImportacionExamenRepository } from './confirmar-importacion-examen.port';
import { DISTRIBUCION_SIMULACRO_INTEGRAL } from '../dominio/distribucion-simulacro-integral';

const propuestas = () => DISTRIBUCION_SIMULACRO_INTEGRAL.flatMap(c => Array.from({ length: c.cantidad }, (_, i) => ({
  propuestaId: `p-${c.desde + i}`, orden: c.desde + i, categoriaId: c.codigo,
  revisionExplicita: true,
  advertenciasResueltas: true,
  contenido: { enunciado: `Pregunta ${c.desde + i}`, alternativas: { A: 'a', B: 'b', C: 'c', D: 'd', E: 'e' }, correcta: 'A' as const },
})));

describe('ConfirmarImportacionExamenUseCase', () => {
  let confirmar: jest.Mock;
  let caso: ConfirmarImportacionExamenUseCase;
  beforeEach(() => {
    confirmar = jest.fn().mockResolvedValue({ total: 100, duplicada: false });
    caso = new ConfirmarImportacionExamenUseCase({ confirmar } as unknown as ConfirmarImportacionExamenRepository,
      { sha256: jest.fn(() => 'a'.repeat(64)) });
  });
  const as = { id: '12', permiso: 'sede' as const, sedeId: '3' };
  it('exige al AS confirmar las 100 posiciones/categorías RF50 en un único grupo', async () => {
    await expect(caso.ejecutar(as, '12345678-1234-1234-1234-123456789012', 'sim-1', propuestas()))
      .resolves.toEqual({ total: 100, duplicada: false });
    expect(confirmar).toHaveBeenCalledTimes(1);
  });
  it('no permite que AG confirme ni debilita el alcance de sede', async () => {
    await expect(caso.ejecutar({ id: '1', permiso: 'general' }, '12345678-1234-1234-1234-123456789012', 'sim-1', propuestas()))
      .rejects.toThrow('Solo el administrador de sede');
    expect(confirmar).not.toHaveBeenCalled();
  });
  it('rechaza déficit, duplicados, cuota/orden incorrecto y contenido sin clave', async () => {
    const base = propuestas();
    await expect(caso.ejecutar(as, '12345678-1234-1234-1234-123456789012', 'sim-1', base.slice(0, 99))).rejects.toThrow('100 propuestas');
    await expect(caso.ejecutar(as, '12345678-1234-1234-1234-123456789012', 'sim-1', [...base.slice(0, 99), { ...base[98] }])).rejects.toThrow('100 propuestas');
    const malOrden = propuestas(); malOrden[0] = { ...malOrden[0], categoriaId: 'lenguaje' };
    await expect(caso.ejecutar(as, '12345678-1234-1234-1234-123456789012', 'sim-1', malOrden)).rejects.toThrow('RF50');
    const sinClave = propuestas(); (sinClave[0].contenido as any).correcta = undefined;
    await expect(caso.ejecutar(as, '12345678-1234-1234-1234-123456789012', 'sim-1', sinClave)).rejects.toThrow('incompleta');
    expect(confirmar).not.toHaveBeenCalled();
  });
  it('exige acuse de revisión y rechaza duplicados exactos sin eliminar advertencias', async()=>{
    const sinAcuse=propuestas();sinAcuse[0].revisionExplicita=false;
    await expect(caso.ejecutar(as,'12345678-1234-1234-1234-123456789012','sim-1',sinAcuse)).rejects.toThrow('confirmación explícita');
    const duplicadas=propuestas();duplicadas[1]={...duplicadas[1],contenido:{...duplicadas[1].contenido,enunciado:duplicadas[0].contenido.enunciado,alternativas:duplicadas[0].contenido.alternativas}};
    await expect(caso.ejecutar(as,'12345678-1234-1234-1234-123456789012','sim-1',duplicadas)).rejects.toThrow('duplicadas');
    const advertida=propuestas();(advertida[0].contenido as any).avisosExtraccion=['Diagrama ambiguo'];advertida[0].advertenciasResueltas=false;
    await expect(caso.ejecutar(as,'12345678-1234-1234-1234-123456789012','sim-1',advertida)).rejects.toThrow('advertencias');
    expect(confirmar).not.toHaveBeenCalled();
  });
});
