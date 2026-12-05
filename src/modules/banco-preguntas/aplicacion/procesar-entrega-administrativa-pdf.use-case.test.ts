import { createHash } from 'node:crypto';
import type { EntregaAdministrativaPdfRepository } from '../dominio/entrega-administrativa-pdf';
import { ProcesarEntregaAdministrativaPdfUseCase } from './procesar-entrega-administrativa-pdf.use-case';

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
