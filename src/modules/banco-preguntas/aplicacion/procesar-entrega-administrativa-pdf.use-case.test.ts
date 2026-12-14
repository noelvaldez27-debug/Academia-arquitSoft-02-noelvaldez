import { createHash } from 'node:crypto';
import type { EntregaAdministrativaPdfRepository } from '../dominio/entrega-administrativa-pdf';
import { ProcesarEntregaAdministrativaPdfUseCase, proponerPreguntasExamenLocal } from './procesar-entrega-administrativa-pdf.use-case';

const contenido = Buffer.from('%PDF-1.7 pdf sintético');
const sha = createHash('sha256').update(contenido).digest('hex');

function preparar(documento: { archivo: string; sha256: string; sedeId: string } | null,
  texto = `1. Pregunta sintética
A) uno
B) dos
C) tres
D) cuatro
E) cinco`) {
  const repo = {
    iniciarProceso: jest.fn().mockResolvedValue(documento),
    marcarPendienteExtraccion: jest.fn().mockResolvedValue(undefined),
    registrarFalloProcesamiento: jest.fn().mockResolvedValue(undefined),
    guardarPropuestasExtraccion: jest.fn().mockResolvedValue(undefined),
    registrar: jest.fn(), buscar: jest.fn(),
  } as unknown as EntregaAdministrativaPdfRepository;
  const almacen = { obtener: jest.fn().mockResolvedValue(contenido) };
  const extractor = { extraer: jest.fn().mockResolvedValue(texto) };
  return { repo, almacen, extractor, caso: new ProcesarEntregaAdministrativaPdfUseCase(repo, almacen, extractor,
    { sha256: contenido => createHash('sha256').update(contenido).digest('hex') }, () => 'propuesta-sintetica') };
}

test('recupera, verifica SHA-256, extrae y guarda propuesta pendiente sin clave ni datos inventados', async () => {
  const c = preparar({ archivo: 'entregas-administrativas/2/12345678-1234-1234-1234-123456789012.pdf', sha256: sha, sedeId: '2' });
  await c.caso.ejecutar('12345678-1234-1234-1234-123456789012');
  expect(c.almacen.obtener).toHaveBeenCalledWith('entregas-administrativas/2/12345678-1234-1234-1234-123456789012.pdf');
  expect(c.extractor.extraer).toHaveBeenCalledWith(contenido);
  expect(c.repo.guardarPropuestasExtraccion).toHaveBeenCalledWith('12345678-1234-1234-1234-123456789012', [expect.objectContaining({
    id: 'propuesta-sintetica', numero: 1, contenido: expect.objectContaining({ correcta: null }),
  })]);
  expect(c.repo.marcarPendienteExtraccion).not.toHaveBeenCalled();
});

test('no recupera ni reescribe una entrega desconocida o ya procesada', async () => {
  const c = preparar(null);
  await c.caso.ejecutar('12345678-1234-1234-1234-123456789012');
  expect(c.almacen.obtener).not.toHaveBeenCalled();
  expect(c.repo.guardarPropuestasExtraccion).not.toHaveBeenCalled();
});

test('rechaza la ruta de otra sede y una huella SHA-256 incorrecta', async () => {
  const otraSede = preparar({ archivo: 'entregas-administrativas/3/12345678-1234-1234-1234-123456789012.pdf', sha256: sha, sedeId: '2' });
  await expect(otraSede.caso.ejecutar('12345678-1234-1234-1234-123456789012')).rejects.toThrow('no corresponde a su sede');
  expect(otraSede.almacen.obtener).not.toHaveBeenCalled();
  const shaIncorrecto = preparar({ archivo: 'entregas-administrativas/2/12345678-1234-1234-1234-123456789012.pdf', sha256: '0'.repeat(64), sedeId: '2' });
  await expect(shaIncorrecto.caso.ejecutar('12345678-1234-1234-1234-123456789012')).rejects.toThrow('integridad');
  expect(shaIncorrecto.repo.guardarPropuestasExtraccion).not.toHaveBeenCalled();
});

test('advierte alternativas ausentes y conserva una propuesta corregible', async () => {
  const c = preparar({ archivo: 'entregas-administrativas/2/12345678-1234-1234-1234-123456789012.pdf', sha256: sha, sedeId: '2' },
    `1. Pregunta parcial
A) uno
B) dos`);
  await c.caso.ejecutar('12345678-1234-1234-1234-123456789012');
  expect(c.repo.guardarPropuestasExtraccion).toHaveBeenCalledWith(expect.any(String), [expect.objectContaining({
    contenido: expect.objectContaining({ correcta: null, avisosExtraccion: [expect.stringContaining('Faltan alternativas C, D, E')] }),
  })]);
});

test('CA-BP28 excluye cuadros de claves y cabeceras/pies repetidos y conserva claves como sugerencias sin confirmarlas', () => {
  const paginas = Array.from({ length: 10 }, (_, pagina) => {
    const preguntas = Array.from({ length: 10 }, (_v, indice) => {
      const numero = pagina * 10 + indice + 1;
      return `${numero}. Pregunta de examen ${numero}?\nA) alternativa A${numero}\nB) alternativa B${numero}\nC) alternativa C${numero}\nD) alternativa D${numero}\nE) alternativa E${numero}`;
    }).join('\n');
    return `[[EVALUA-REVISION:${Buffer.from(JSON.stringify({ tipo: 'pagina', numero: pagina + 1 })).toString('base64')}]]\n` +
      `Academia Sofía · examen de admisión\nPágina ${pagina + 1}\n${preguntas}\nPie institucional repetido\n${pagina + 1}`;
  });
  const tabla = `[[EVALUA-REVISION:${Buffer.from(JSON.stringify({ tipo: 'pagina', numero: 11 })).toString('base64')}]]\nCLAVES CORRECTAS\n${Array.from({ length: 10 }, (_, i) => `${i + 1}. ${'ABCDE'[i % 5]}`).join('\n')}`;
  const extra = proponerPreguntasExamenLocal([...paginas, tabla].join('\n'), (() => { let n = 0; return () => `examen-${++n}`; })());
  expect(extra).toHaveLength(100);
  expect(JSON.stringify(extra)).not.toContain('CLAVES CORRECTAS');
  expect(extra[0]).toMatchObject({ numeroDocumento: 1, claveDetectada: 'A',
    contenido: { correcta: null, alternativas: { E: 'alternativa E1' } } });
  expect(extra[9]).toMatchObject({ numeroDocumento: 10, claveDetectada: 'E', contenido: { correcta: null } });
  expect(extra.every(p => p.estado === 'PENDIENTE_VALIDACION')).toBe(true);
});

test('números OCR de alternativas no crean preguntas ni desplazan las claves de numeración original', () => {
  const texto = `1. Enunciado uno\nA) texto A\n8) texto B leído como 8\nC) texto C\n0) texto D leído como cero\nE) texto E\n2. Enunciado dos\nA) A\nB) B\nC) C\nD) D\nE) E\nCLAVES CORRECTAS\n1. C\n2. A`;
  const extra = proponerPreguntasExamenLocal(texto, (() => { let id=0; return () => `ocr-${++id}`; })());
  expect(extra).toHaveLength(2);
  expect(extra.map(p=>p.numeroDocumento)).toEqual([1,2]);
  expect((extra[0].contenido.alternativas as Record<string,string>).A).toContain('8) texto B leído como 8');
  expect(extra.map(p=>p.claveDetectada)).toEqual(['C','A']);
  expect(extra.every(p=>p.contenido.correcta===null)).toBe(true);
});
