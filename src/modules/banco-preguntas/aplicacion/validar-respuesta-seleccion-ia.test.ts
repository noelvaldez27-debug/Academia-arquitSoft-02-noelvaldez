import { validarRespuestaSeleccionIA } from './validar-respuesta-seleccion-ia';

describe('CA-BP24 validación independiente de la selección IA', () => {
  const permitidas = new Set(['ref-1','ref-2']);
  it('acepta solo la cuota exacta de referencias ofrecidas', () => {
    expect(validarRespuestaSeleccionIA(['ref-2'],permitidas,1)).toEqual(['ref-2']);
  });
  it.each([
    [['ref-desconocida'],1], // Incluye IDs de otra sede/curso no entregados al modelo.
    [['ref-1','ref-1'],2],
    [['ref-1'],2],
    [[{id:'ref-1'}],1],
  ])('rechaza identificadores o respuestas inválidas: %j', (respuesta,cantidad) => {
    expect(() => validarRespuestaSeleccionIA(respuesta,permitidas,cantidad)).toThrow();
  });
});
