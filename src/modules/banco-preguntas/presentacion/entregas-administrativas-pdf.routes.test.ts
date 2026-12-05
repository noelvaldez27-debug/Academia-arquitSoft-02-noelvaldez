import express from 'express';
import request from 'supertest';
import type { Pool } from 'pg';
import { AlcanceAdministrador, RolUsuario } from '../../usuarios';
import type { MiddlewareAutenticacion } from '../../usuarios';
import { ErrorBancoPreguntas } from '../dominio/errores';
import { EntregaAdministrativaPdf } from '../dominio/entrega-administrativa-pdf';
import { SubirEntregaAdministrativaPdfUseCase } from '../aplicacion/subir-entrega-administrativa-pdf.use-case';
import { crearRutasEntregaAdministrativaPdf } from './entregas.routes';

const prefijo = '/api/banco-preguntas';
const pdf = Buffer.from('%PDF-1.7 documento sintético');

function servidor(habilitada = true) {
  const archivos = new Map<string, Buffer>();
  const almacen = {
    guardar: jest.fn(async (ruta: string, contenido: Buffer) => { archivos.set(ruta, contenido); return ruta; }),
    obtener: jest.fn(async (ruta: string) => archivos.get(ruta) ?? pdf), eliminar: jest.fn(async (ruta: string) => { archivos.delete(ruta); }),
  };
  const entregas = new Map<string, EntregaAdministrativaPdf>();
  const simulacros = new Map([['sim-1', { sedeId: '2', publicado: false }], ['sim-2', { sedeId: '1', publicado: false }], ['sim-publicado', { sedeId: '2', publicado: true }]]);
  const repo = {
    registrar: jest.fn(async (e: EntregaAdministrativaPdf) => {
      const sim = simulacros.get(e.datos.simulacroId);
      if (!sim) throw new ErrorBancoPreguntas('no-encontrado', 'No existe.');
      if (sim.sedeId !== e.datos.sedeId) throw new ErrorBancoPreguntas('acceso', 'Sede incorrecta.');
      if (sim.publicado) throw new ErrorBancoPreguntas('conflicto', 'Publicado.');
      const previo = [...entregas.values()].find(x => x.datos.sedeId === e.datos.sedeId && x.datos.claveIdempotencia === e.datos.claveIdempotencia);
      if (previo) {
        if (previo.datos.sha256 !== e.datos.sha256 || previo.datos.simulacroId !== e.datos.simulacroId || previo.datos.administradorId !== e.datos.administradorId) {
          throw new ErrorBancoPreguntas('conflicto', 'Clave reutilizada.');
        }
        return { entrega: previo, duplicada: true };
      }
      entregas.set(e.datos.id, e);
      return { entrega: e, duplicada: false };
    }),
    buscar: jest.fn(async (id: string, sedes: string[] | null) => {
      const e = entregas.get(id);
      return e && (sedes === null || sedes.includes(e.datos.sedeId)) ? e : null;
    }),
    iniciarProceso: jest.fn(), marcarPendienteExtraccion: jest.fn(), registrarFalloProcesamiento: jest.fn(),
    consultarPropuestas: jest.fn(async () => [{ id: 'prop-sintetica', numero: 1, cursoId: null, paginaInicio: 1,
      estado: 'PENDIENTE_VALIDACION' as const, contenido: { enunciado: 'Pregunta sintética', correcta: null, alternativas: { A: '1' } } }]),
    validarPropuesta: jest.fn(), guardarPropuestasExtraccion: jest.fn(),
  };
  const auth: MiddlewareAutenticacion = {
    autenticar: (req, _res, next) => {
      const tipo = req.header('x-actor') ?? 'sede';
      req.usuario = {
        id: tipo === 'general' ? '1' : '2', nombre: 'Administrador sintético', correo: 'admin@example.invalid', activo: true,
        rol: tipo === 'docente' ? RolUsuario.Docente : RolUsuario.Administrador,
        alcanceAdministrador: tipo === 'general' ? AlcanceAdministrador.General : AlcanceAdministrador.Sede,
        sedeId: tipo === 'sede' ? '2' : null, carrera: null,
      };
      next();
    },
  } as MiddlewareAutenticacion;
  const subir = new SubirEntregaAdministrativaPdfUseCase(repo, almacen, 32,
    { sha256: () => 'a'.repeat(64) }, () => `entrega-${entregas.size + archivos.size + 1}`);
  const app = express();
  app.use(prefijo, crearRutasEntregaAdministrativaPdf(subir, repo, 32, auth, almacen, undefined, habilitada));
  return { app, repo, almacen, archivos, entregas };
}

test('la bandera deshabilitada no expone rutas administrativas PDF', async () => {
  const { app } = servidor(false);
  await request(app).get(`${prefijo}/entregas-administrativas-pdf/no-existe`).expect(404);
  await request(app).post(`${prefijo}/simulacros/sim-1/entregas-administrativas-pdf`)
    .set('Idempotency-Key', 'apagada').attach('archivo', pdf, 'sintetico.pdf').expect(404);
});

test('API acepta PDF válido e idempotencia no deja un archivo huérfano', async () => {
  const c = servidor();
  const post = () => request(c.app).post(`${prefijo}/simulacros/sim-1/entregas-administrativas-pdf`)
    .set('x-actor', 'sede').set('Idempotency-Key', 'http-prueba-001').attach('archivo', pdf, 'sintetico.pdf');
  const primero = await post().expect(202);
  const segundo = await post().expect(202);
  expect(primero.body.duplicada).toBe(false);
  expect(segundo.body.duplicada).toBe(true);
  expect(c.entregas.size).toBe(1);
  expect(c.archivos.size).toBe(1);
  expect(c.almacen.eliminar).toHaveBeenCalledTimes(1);
});

test('API rechaza archivo que no sea PDF y archivo que supera el tamaño permitido', async () => {
  const c = servidor();
  await request(c.app).post(`${prefijo}/simulacros/sim-1/entregas-administrativas-pdf`).set('x-actor', 'sede')
    .set('Idempotency-Key', 'formato-001').attach('archivo', Buffer.from('contenido'), 'prueba.docx').expect(400);
  await request(c.app).post(`${prefijo}/simulacros/sim-1/entregas-administrativas-pdf`).set('x-actor', 'sede')
    .set('Idempotency-Key', 'tamano-001').attach('archivo', Buffer.alloc(64, 65), 'grande.pdf').expect(400);
  expect(c.archivos.size).toBe(0);
});

test('API rechaza simulacro publicado y limpia el archivo temporal', async () => {
  const c = servidor();
  await request(c.app).post(`${prefijo}/simulacros/sim-publicado/entregas-administrativas-pdf`).set('x-actor', 'sede')
    .set('Idempotency-Key', 'publicado-001').attach('archivo', pdf, 'sintetico.pdf').expect(409);
  expect(c.archivos.size).toBe(0);
  expect(c.almacen.eliminar).toHaveBeenCalledTimes(1);
});

test('administrador de sede no puede cargar ni consultar documentos de otra sede', async () => {
  const c = servidor();
  await request(c.app).post(`${prefijo}/simulacros/sim-2/entregas-administrativas-pdf`).set('x-actor', 'sede')
    .set('Idempotency-Key', 'otra-sede-01').attach('archivo', pdf, 'sintetico.pdf').expect(403);
  const propia = await request(c.app).post(`${prefijo}/simulacros/sim-1/entregas-administrativas-pdf`).set('x-actor', 'sede')
    .set('Idempotency-Key', 'propia-sede-01').attach('archivo', pdf, 'sintetico.pdf').expect(202);
  await request(c.app).get(`${prefijo}/entregas-administrativas-pdf/${propia.body.id}`).set('x-actor', 'general').expect(200);
  const global = await request(c.app).post(`${prefijo}/simulacros/sim-2/entregas-administrativas-pdf`).set('x-actor', 'general')
    .set('Idempotency-Key', 'global-sede-01').field('sedeId', '1').attach('archivo', pdf, 'global.pdf').expect(202);
  expect(global.body.duplicada).toBe(false);
  const ajena = new EntregaAdministrativaPdf({ id: 'id-ajeno', sedeId: '1', simulacroId: 'sim-2', administradorId: '2',
    archivo: 'entregas-administrativas/1/id-ajeno.pdf', sha256: 'a'.repeat(64), claveIdempotencia: 'ajena-001' });
  c.entregas.set('id-ajeno', ajena);
  await request(c.app).get(`${prefijo}/entregas-administrativas-pdf/id-ajeno`).set('x-actor', 'sede').expect(404);
  await request(c.app).get(`${prefijo}/entregas-administrativas-pdf/id-ajeno`).set('x-actor', 'general').expect(200);
  expect(c.repo.buscar).toHaveBeenLastCalledWith('id-ajeno', null);
});

test('un docente no puede utilizar la API administrativa', async () => {
  const c = servidor();
  await request(c.app).post(`${prefijo}/simulacros/sim-1/entregas-administrativas-pdf`).set('x-actor', 'docente')
    .set('Idempotency-Key', 'docente-001').attach('archivo', pdf, 'sintetico.pdf').expect(403);
});

test('el administrador consulta propuestas sin claves y descarga el original solo dentro de su sede', async () => {
  const c = servidor();
  const registro = await request(c.app).post(`${prefijo}/simulacros/sim-1/entregas-administrativas-pdf`)
    .set('x-actor', 'sede').set('Idempotency-Key', 'consulta-original-1').attach('archivo', pdf, 'sintetico.pdf').expect(202);
  const detalle = await request(c.app).get(`${prefijo}/entregas-administrativas-pdf/${registro.body.id}`).set('x-actor', 'sede').expect(200);
  expect(detalle.body.propuestas[0].contenido).not.toHaveProperty('correcta');
  const original = await request(c.app).get(`${prefijo}/entregas-administrativas-pdf/${registro.body.id}/archivo`)
    .set('x-actor', 'sede').expect(200).expect('Content-Type', /application\/pdf/);
  expect(original.body).toEqual(pdf);
  expect(c.repo.buscar).toHaveBeenLastCalledWith(registro.body.id, ['2']);
  const ajeno = new EntregaAdministrativaPdf({ id: 'id-ajeno-archivo', sedeId: '1', simulacroId: 'sim-2', administradorId: '2',
    archivo: 'entregas-administrativas/1/id-ajeno-archivo.pdf', sha256: 'a'.repeat(64), claveIdempotencia: 'ajeno-file-01' });
  c.entregas.set(ajeno.datos.id, ajeno);
  await request(c.app).get(`${prefijo}/entregas-administrativas-pdf/${ajeno.datos.id}/archivo`).set('x-actor', 'sede').expect(404);
  await request(c.app).get(`${prefijo}/entregas-administrativas-pdf/${ajeno.datos.id}/archivo`).set('x-actor', 'general').expect(200);
});
