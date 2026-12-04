import { EntregaPregunta, EntregaPreguntasRepository } from '../dominio/entrega-preguntas-repository';
import { ProcesarEntregaPreguntasUseCase, proponerPreguntasDesdeTextoLocal } from './procesar-entrega-preguntas.use-case';

const texto = `Documento sintético
1. ¿Cuánto es 2 + 2?
A) 3
B) 4
C) 5
D) 6
E) 7
Clave: B

2. Capital sintética
A) Lima
B) Quito
C) La Paz
D) Bogotá
E) Santiago
Clave: A`;

const entrega: EntregaPregunta = {
  id: 'entrega-sintetica', sedeId: '2', cursoId: 'algebra', simulacroId: 'simulacro-sintetico',
  docenteId: 'docente-sintetico', archivo: 'entregas-preguntas/2/entrega-sintetica.pdf', mime: 'application/pdf',
  claveIdempotencia: 'solicitud-sintetica-001', huellaSha256: 'a'.repeat(64), estado: 'RECIBIDA', motivoError: null,
};

function preparar() {
  const entregas = {
    buscar: jest.fn(), reclamarParaProceso: jest.fn().mockResolvedValue(entrega),
    guardarPropuestas: jest.fn().mockResolvedValue(undefined), marcarError: jest.fn().mockResolvedValue(undefined),
  };
  const archivos = { obtener: jest.fn().mockResolvedValue(Buffer.from('PDF sintético')) };
  const extraer = { extraer: jest.fn().mockResolvedValue(texto) };
  const caso = new ProcesarEntregaPreguntasUseCase(entregas as unknown as EntregaPreguntasRepository,
    archivos, { 'application/pdf': extraer }, () => 'pregunta-sintetica');
  return { caso, entregas, archivos, extraer };
}

test('CA-BP11 extrae Word/PDF localmente, persiste texto y no decide la clave correcta', async () => {
  const propuestas = proponerPreguntasDesdeTextoLocal(texto, () => 'pregunta-sintetica');
  expect(propuestas).toHaveLength(2);
  expect(propuestas[0]).toMatchObject({
    estado: 'PENDIENTE_VALIDACION',
    contenido: { enunciado: '¿Cuánto es 2 + 2?', alternativas: { A: '3', B: '4', C: '5', D: '6', E: '7' }, correcta: null },
  });
  expect(propuestas.some(propuesta => propuesta.contenido.correcta !== null)).toBe(false);

  const { caso, entregas, extraer } = preparar();
  await caso.ejecutar(entrega.id);
  expect(extraer.extraer).toHaveBeenCalledWith(expect.any(Buffer));
  expect(entregas.guardarPropuestas).toHaveBeenCalledWith(entrega.id, expect.any(Array), texto);
});

test('reconoce numeración OCR cuando el punto se pierde o queda en línea separada', () => {
  const propuestas = proponerPreguntasDesdeTextoLocal(
    '1 Pregunta sintética uno\nA) uno\nB) dos\nC) tres\nD) cuatro\nE) cinco\n2\nPregunta sintética dos\nA) seis\nB) siete\nC) ocho\nD) nueve\nE) diez',
    (() => { let id = 0; return () => `ocr-${++id}`; })(),
  );
  expect(propuestas).toHaveLength(2);
  expect(propuestas.map(p => p.contenido.enunciado)).toEqual(['Pregunta sintética uno', 'Pregunta sintética dos']);
  expect(propuestas.every(p => p.contenido.correcta === null)).toBe(true);
});

test('CA-BP11 conserva extracción no estructurada para corrección manual sin inventar preguntas', async () => {
  const { caso, entregas, extraer } = preparar();
  extraer.extraer.mockResolvedValue('Texto sintético sin encabezados ni opciones.');
  await caso.ejecutar(entrega.id);
  expect(entregas.guardarPropuestas).toHaveBeenCalledWith(entrega.id, [], 'Texto sintético sin encabezados ni opciones.');
});

test('CA-BP11 no reprocesa una entrega ya reclamada/atendida', async () => {
  const { caso, entregas, archivos, extraer } = preparar();
  entregas.reclamarParaProceso.mockResolvedValue(null);
  await caso.ejecutar(entrega.id);
  expect(archivos.obtener).not.toHaveBeenCalled();
  expect(extraer.extraer).not.toHaveBeenCalled();
});

test('CA-BP11 informa fallo sin persistir trazas ni contenido en el motivo', async () => {
  const { caso, entregas } = preparar();
  await caso.registrarFallo(entrega.id);
  expect(entregas.marcarError).toHaveBeenCalledWith(entrega.id,
    'No se pudo procesar el documento; revisa el original o vuelve a enviarlo.');
});
