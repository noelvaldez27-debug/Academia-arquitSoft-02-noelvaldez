import { createHash } from 'node:crypto';
import { AlmacenArchivos } from '../../../compartido/aplicacion/almacen-archivos';
import { ServicioConsultaUsuarios } from '../../usuarios';
import { EntregaPregunta, EntregaPreguntasRepository } from '../dominio/entrega-preguntas-repository';
import { SubirEntregaPreguntasUseCase } from './subir-entrega-preguntas.use-case';

const archivo = Buffer.from('%PDF-sintetico-no-confidencial');
const solicitud = {
  sedeId: '2', cursoId: 'algebra', simulacroId: 'simulacro-sintetico', claveIdempotencia: 'solicitud-sintetica-001',
  nombreArchivo: 'preguntas-sinteticas.pdf', contenido: archivo,
};
const actor = { id: 'docente-sintetico', permiso: 'docente' as const };

function preparar(tipoAsignacion: string = 'TITULAR_TEORIA') {
  const usuarios = {
    consultarAlcanceDocente: jest.fn().mockResolvedValue({
      docenteId: actor.id, cursoPrincipalId: 'algebra', activo: true, sedesActivas: ['2'],
    }),
    listarSedesActivasDocente: jest.fn().mockResolvedValue([
      { id: '2', nombre: 'Hana sintética', tipoAsignacion },
    ]),
  };
  const entregas = {
    permiteEntrega: jest.fn().mockResolvedValue(true), buscarPorClave: jest.fn().mockResolvedValue(null),
    registrar: jest.fn(),
  };
  const archivos = { guardar: jest.fn().mockResolvedValue('entregas-preguntas/2/entrega-sintetica.pdf'),
    obtener: jest.fn(), eliminar: jest.fn().mockResolvedValue(undefined) };
  const caso = new SubirEntregaPreguntasUseCase(usuarios as unknown as ServicioConsultaUsuarios,
    entregas as unknown as EntregaPreguntasRepository, archivos as unknown as AlmacenArchivos,
    () => 'entrega-sintetica', 1024);
  return { caso, usuarios, entregas, archivos };
}

test('CA-BP11 acepta DOCX/PDF del titular, conserva archivo y registra hash/opción idempotente', async () => {
  const { caso, entregas, archivos } = preparar();
  const hash = createHash('sha256').update(archivo).digest('hex');
  const fila: EntregaPregunta = {
    id: 'entrega-sintetica', sedeId: '2', cursoId: 'algebra', simulacroId: 'simulacro-sintetico',
    docenteId: actor.id, archivo: 'entregas-preguntas/2/entrega-sintetica.pdf', mime: 'application/pdf',
    claveIdempotencia: solicitud.claveIdempotencia, huellaSha256: hash, estado: 'RECIBIDA', motivoError: null,
  };
  entregas.registrar.mockResolvedValue({ entrega: fila, duplicada: false });
  await expect(caso.ejecutar(actor, solicitud)).resolves.toEqual({ id: fila.id, estado: 'RECIBIDA', duplicada: false });
  expect(archivos.guardar).toHaveBeenCalledWith(fila.archivo, archivo);
  expect(entregas.registrar).toHaveBeenCalledWith(expect.objectContaining({ huellaSha256: hash, mime: 'application/pdf' }));
});

test('CA-U31/CA-BP11 impide entrega a docentes de reforzamiento', async () => {
  const { caso, entregas, archivos } = preparar('SEMINARIO_REFUERZO');
  await expect(caso.ejecutar(actor, solicitud)).rejects.toThrow('El docente no tiene una asignación titular vigente para ese curso y sede.');
  expect(entregas.buscarPorClave).not.toHaveBeenCalled();
  expect(archivos.guardar).not.toHaveBeenCalled();
});

test('CA-BP10 impide usar un curso o una sede ajenos al alcance vigente', async () => {
  const { caso, entregas, archivos, usuarios } = preparar();
  usuarios.listarSedesActivasDocente.mockResolvedValue([{ id: '3', nombre: 'Urin sintética', tipoAsignacion: 'TITULAR_TEORIA' }]);
  await expect(caso.ejecutar(actor, solicitud)).rejects.toThrow('El docente no tiene una asignación titular vigente para ese curso y sede.');
  expect(entregas.buscarPorClave).not.toHaveBeenCalled();
  expect(archivos.guardar).not.toHaveBeenCalled();
});

test('CA-BP11 rechaza archivos de formato falso y archivos sobredimensionados antes de guardar', async () => {
  const { caso, archivos } = preparar();
  await expect(caso.ejecutar(actor, { ...solicitud, contenido: Buffer.from('no es pdf') }))
    .rejects.toThrow('Adjunta un documento DOCX o PDF válido.');
  await expect(caso.ejecutar(actor, { ...solicitud, contenido: Buffer.alloc(1025, 1) }))
    .rejects.toThrow('El documento está vacío o supera el tamaño máximo permitido.');
  expect(archivos.guardar).not.toHaveBeenCalled();
});

test('CA-BP11 repite una solicitud idéntica sin volver a almacenar el documento', async () => {
  const { caso, entregas, archivos } = preparar();
  const fila = {
    id: 'entrega-existente', sedeId: '2', cursoId: 'algebra', simulacroId: 'simulacro-sintetico',
    docenteId: actor.id, archivo: 'entregas-preguntas/2/existente.pdf', mime: 'application/pdf',
    claveIdempotencia: solicitud.claveIdempotencia, huellaSha256: createHash('sha256').update(archivo).digest('hex'),
    estado: 'RECIBIDA', motivoError: null,
  } satisfies EntregaPregunta;
  entregas.buscarPorClave.mockResolvedValue(fila);
  await expect(caso.ejecutar(actor, solicitud)).resolves.toEqual({ id: fila.id, estado: 'RECIBIDA', duplicada: true });
  expect(entregas.permiteEntrega).not.toHaveBeenCalled();
  expect(archivos.guardar).not.toHaveBeenCalled();
});

test('CA-BP11 rechaza reutilizar la clave de solicitud con bytes diferentes', async () => {
  const { caso, entregas, archivos } = preparar();
  entregas.buscarPorClave.mockResolvedValue({
    id: 'entrega-existente', sedeId: '2', cursoId: 'algebra', simulacroId: 'simulacro-sintetico',
    docenteId: actor.id, archivo: 'entregas-preguntas/2/existente.pdf', mime: 'application/pdf',
    claveIdempotencia: solicitud.claveIdempotencia, huellaSha256: '0'.repeat(64), estado: 'RECIBIDA', motivoError: null,
  });
  await expect(caso.ejecutar(actor, solicitud)).rejects.toThrow('La clave de solicitud ya se utilizó con otra entrega.');
  expect(archivos.guardar).not.toHaveBeenCalled();
});
