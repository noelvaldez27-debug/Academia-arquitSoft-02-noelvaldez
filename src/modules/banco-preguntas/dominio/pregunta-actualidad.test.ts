import { crearPreguntaActualidad, crearVersionActualidad, validarSeleccionActualidad } from './pregunta-actualidad';

const datos = {
  sedeId: '2', enunciado: 'Pregunta sintética de actualidad',
  alternativas: { A: '1', B: '2', C: '3', D: '4', E: '5' }, correcta: 'C' as const,
  visuales: { enunciado: [{ tipo: 'formula' as const, texto: 'x + 1' }] },
  fuenteUrl: 'https://example.test/fuente', publicadaEn: new Date('2026-11-01T00:00:00Z'),
  sustento: 'Referencia ficticia para prueba.',
};

test('crea Actualidad separada del catálogo y conserva clave, cinco alternativas, visual y fuente', () => {
  expect(crearPreguntaActualidad(datos, 'actualidad-sintetica', new Date('2026-11-02T00:00:00Z')))
    .toMatchObject({ id: 'actualidad-sintetica', sedeId: '2', estado: 'VALIDADA', correcta: 'C',
      alternativas: datos.alternativas, fuenteUrl: datos.fuenteUrl, sustento: datos.sustento,
      visuales: datos.visuales });
});

test('clasificación geográfica es opcional, enum controlado y se conserva al versionar si no se especifica otra', () => {
  const historica = crearPreguntaActualidad(datos, 'actualidad-historica', new Date('2026-11-02T00:00:00Z'));
  expect(historica.ambito).toBeNull();
  expect(crearPreguntaActualidad({ ...datos, ambito: 'REGIONAL' }, 'actualidad-regional', new Date('2026-11-02T00:00:00Z')).ambito)
    .toBe('REGIONAL');
  expect(() => crearPreguntaActualidad({ ...datos, ambito: 'LOCAL' as never }, 'actualidad-invalida', new Date('2026-11-02T00:00:00Z')))
    .toThrow('El ámbito debe ser REGIONAL, NACIONAL o INTERNACIONAL.');
  const clasificada = { ...historica, ambito: 'INTERNACIONAL' as const };
  expect(crearVersionActualidad(clasificada, { ...datos, enunciado: 'Pregunta corregida' }, 'actualidad-v2', new Date('2026-11-03T00:00:00Z')).ambito)
    .toBe('INTERNACIONAL');
});

test('CA-BP20 versiona la corrección de Actualidad como pendiente y deja el original intacto',()=>{
  const original=crearPreguntaActualidad(datos,'actualidad-v1',new Date('2026-11-02T00:00:00Z'));
  const version=crearVersionActualidad(original,{...datos,enunciado:'Pregunta corregida'},'actualidad-v2',new Date('2026-11-03T00:00:00Z'));
  expect(version).toMatchObject({id:'actualidad-v2',numeroVersion:2,versionAnteriorId:'actualidad-v1',estado:'PENDIENTE_VALIDACION'});
  expect(original).toMatchObject({id:'actualidad-v1',numeroVersion:1,estado:'VALIDADA'});
});

test.each([
  ['alternativa ausente', { ...datos, alternativas: { A: '1', B: '2', C: '', D: '4', E: '5' } }],
  ['URL no segura', { ...datos, fuenteUrl: 'javascript:alert(1)' }],
  ['URL con credenciales', { ...datos, fuenteUrl: 'https://user:pass@example.test/' }],
  ['fecha posterior a consulta', { ...datos, publicadaEn: new Date('2027-01-01T00:00:00Z') }],
  ['sustento vacío', { ...datos, sustento: '  ' }],
])('rechaza %s', (_caso, entrada) => {
  expect(() => crearPreguntaActualidad(entrada, 'actualidad-sintetica', new Date('2026-11-02T00:00:00Z'))).toThrow();
});

test('permite selección parcial para borrador y limita a cinco IDs únicos', () => {
  expect(() => validarSeleccionActualidad(['a','b','c'])).not.toThrow();
  expect(() => validarSeleccionActualidad(['a','b','c','d','e'])).not.toThrow();
  expect(() => validarSeleccionActualidad(['a','b','c','d','e','f'])).toThrow();
  expect(() => validarSeleccionActualidad(['a','a'])).toThrow();
});
