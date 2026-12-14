import { ErrorBancoPreguntas } from '../dominio/errores';
import { EntregaAdministrativaPdf } from '../dominio/entrega-administrativa-pdf';
import { SubirEntregaAdministrativaPdfUseCase } from './subir-entrega-administrativa-pdf.use-case';
import { createHash } from 'node:crypto';

const actor = { id: '17', permiso: 'sede' as const, sedeId: '2' };
const pdf = Buffer.from('%PDF-1.7 contenido ficticio');
const input = { simulacroId: 'sim-1', nombre: 'prueba.pdf', archivo: pdf, clave: 'clave-prueba-001' };

function contexto(maxBytes = 100) {
  const archivos = new Map<string, Buffer>();
  const almacen = {
    guardar: jest.fn(async (ruta: string, datos: Buffer) => { archivos.set(ruta, datos); return ruta; }),
    eliminar: jest.fn(async (ruta: string) => { archivos.delete(ruta); }),
    obtener: jest.fn(),
  };
  const porClave = new Map<string, EntregaAdministrativaPdf>();
  const repo = {
    registrar: jest.fn(async (entrega: EntregaAdministrativaPdf) => {
      if (entrega.datos.simulacroId === 'publicado') throw new ErrorBancoPreguntas('conflicto', 'Simulacro publicado.');
      const anterior = porClave.get(`${entrega.datos.sedeId}:${entrega.datos.claveIdempotencia}`);
      if (anterior) {
        if (anterior.datos.sha256 !== entrega.datos.sha256) throw new ErrorBancoPreguntas('conflicto', 'Clave utilizada.');
        return { entrega: anterior, duplicada: true };
      }
      porClave.set(`${entrega.datos.sedeId}:${entrega.datos.claveIdempotencia}`, entrega);
      return { entrega, duplicada: false };
    }),
    buscar: jest.fn(), guardarPropuestasExtraccion: jest.fn(), consultarPropuestas: jest.fn().mockResolvedValue([]),
    validarPropuesta: jest.fn(),
    iniciarProceso: jest.fn(), marcarPendienteExtraccion: jest.fn(), registrarFalloProcesamiento: jest.fn(),
  };
  const useCase = new SubirEntregaAdministrativaPdfUseCase(repo, almacen, maxBytes,
    { sha256: contenido => createHash('sha256').update(contenido).digest('hex') }, () => `id-${archivos.size + porClave.size + 1}`);
  return { useCase, repo, almacen, archivos, porClave };
}

test('registra un PDF sintético de un administrador de sede en su sede asignada', async () => {
  const c = contexto();
  const resultado = await c.useCase.ejecutar(actor, { ...input, sedeSolicitada: '2' });
  expect(resultado.duplicada).toBe(false);
  expect(resultado.entrega.datos.sedeId).toBe('2');
  expect(resultado.entrega.datos.sha256).toMatch(/^[a-f0-9]{64}$/);
  expect(c.archivos.size).toBe(1);
});

test.each([
  ['extensión incorrecta', { nombre: 'prueba.docx', archivo: pdf }],
  ['firma incorrecta', { nombre: 'prueba.pdf', archivo: Buffer.from('texto') }],
  ['archivo vacío', { nombre: 'prueba.pdf', archivo: Buffer.alloc(0) }],
])('rechaza %s sin escribir archivo', async (_caso, datos) => {
  const c = contexto();
  await expect(c.useCase.ejecutar(actor, { ...input, ...datos })).rejects.toBeInstanceOf(ErrorBancoPreguntas);
  expect(c.almacen.guardar).not.toHaveBeenCalled();
});

test('rechaza tamaño excedido antes de guardar', async () => {
  const c = contexto(5);
  await expect(c.useCase.ejecutar(actor, input)).rejects.toMatchObject({ tipo: 'validacion' });
  expect(c.almacen.guardar).not.toHaveBeenCalled();
});

test('fuerza sede asignada y rechaza la carga a otra sede', async () => {
  const c = contexto();
  await expect(c.useCase.ejecutar(actor, { ...input, sedeSolicitada: '1' })).rejects.toMatchObject({ tipo: 'acceso' });
  expect(c.almacen.guardar).not.toHaveBeenCalled();
});

test('admin general puede registrar para cualquier sede solicitada', async () => {
  const c = contexto();
  const resultado = await c.useCase.ejecutar({ id: '1', permiso: 'general', sedeId: null }, { ...input, sedeSolicitada: '9' });
  expect(resultado.entrega.datos.sedeId).toBe('9');
});

test('una repetición idempotente conserva el original y elimina el archivo temporal duplicado', async () => {
  const c = contexto();
  const primero = await c.useCase.ejecutar(actor, input);
  const segundo = await c.useCase.ejecutar(actor, input);
  expect(segundo.duplicada).toBe(true);
  expect(segundo.entrega.datos.id).toBe(primero.entrega.datos.id);
  expect(c.repo.registrar).toHaveBeenCalledTimes(2);
  expect(c.almacen.eliminar).toHaveBeenCalledTimes(1);
  expect(c.archivos.size).toBe(1);
});

test('una clave repetida con contenido distinto se rechaza y limpia solo la copia nueva', async () => {
  const c = contexto();
  const primero = await c.useCase.ejecutar(actor, input);
  await expect(c.useCase.ejecutar(actor, { ...input, archivo: Buffer.from('%PDF-1.7 otro documento') }))
    .rejects.toMatchObject({ tipo: 'conflicto' });
  expect(c.archivos.size).toBe(1);
  expect(c.archivos.has(primero.entrega.datos.archivo)).toBe(true);
  expect(c.almacen.eliminar).toHaveBeenCalledTimes(1);
});

test('elimina el archivo si el registro falla, incluido rechazo por simulacro publicado', async () => {
  const c = contexto();
  await expect(c.useCase.ejecutar(actor, { ...input, simulacroId: 'publicado' })).rejects.toMatchObject({ tipo: 'conflicto' });
  expect(c.archivos.size).toBe(0);
  expect(c.almacen.eliminar).toHaveBeenCalledTimes(1);
});

test('rechaza roles que no son administradores', async () => {
  const c = contexto();
  await expect(c.useCase.ejecutar({ id: '5', permiso: 'docente', sedeId: '2' }, input)).rejects.toMatchObject({ tipo: 'acceso' });
  expect(c.almacen.guardar).not.toHaveBeenCalled();
});
