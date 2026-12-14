import express from 'express';
import request from 'supertest';
import { AlcanceAdministrador, RolUsuario } from '../../usuarios';
import type { MiddlewareAutenticacion } from '../../usuarios';
import { PreguntaActualidadRepository } from '../aplicacion/pregunta-actualidad.port';
import { GestionarPreguntasActualidadUseCase } from '../aplicacion/gestionar-preguntas-actualidad.use-case';
import { crearRutasActualidad } from './actualidad.routes';
import { rutasOpenApiBanco } from './banco-preguntas.openapi';
import { ErrorBancoPreguntas } from '../dominio/errores';

function preparar(rol: 'general' | 'sede' | 'docente' = 'general',demoHabilitado=false) {
  const usuario = rol === 'docente' ? { id: 'docente', rol: RolUsuario.Docente, sedeId: '3', alcanceAdministrador: null }
    : { id: 'admin', rol: RolUsuario.Administrador, sedeId: rol === 'general' ? null : '4',
      alcanceAdministrador: rol === 'general' ? AlcanceAdministrador.General : AlcanceAdministrador.Sede };
  const auth = { autenticar: (req: express.Request, _res: express.Response, next: express.NextFunction) => {
    req.usuario = { ...usuario, nombre: 'Cuenta sintética', correo: 'sintetico@example.test', activo: true, carrera: null };
    next();
  } } as unknown as MiddlewareAutenticacion;
  const repo = {
    contextoSimulacro: jest.fn(async () => ({ sedeId: '3', publicado: false, esDemostracion:false })),
    registrarPreguntaActualidad: jest.fn(), listarPreguntasActualidad: jest.fn(async () => []),
    guardarSeleccionActualidad: jest.fn(), clasificarPreguntaActualidad: jest.fn(),
  } as unknown as jest.Mocked<PreguntaActualidadRepository>;
  const app = express(); app.use(express.json());
  app.use('/api/banco-preguntas', crearRutasActualidad(auth, new GestionarPreguntasActualidadUseCase(repo, () => 'actualidad-http-sintetica', () => new Date('2026-11-25T12:00:00Z'),demoHabilitado),demoHabilitado));
  return { app, repo };
}

const contenido = { enunciado: 'Pregunta sintética', alternativas: { A:'1',B:'2',C:'3',D:'4',E:'5' }, correcta:'A',
  fuenteUrl:'https://example.test/fuente', publicadaEn:'2026-11-20T00:00:00Z', sustento:'Referencia ficticia.' };

test('admin general consulta Actualidad del simulacro en modo supervisión', async () => {
  const { app, repo } = preparar('general');
  await request(app).get('/api/banco-preguntas/simulacros/sim/actualidad/preguntas').expect(200);
  expect(repo.listarPreguntasActualidad).toHaveBeenCalledWith('3');
  await request(app).post('/api/banco-preguntas/simulacros/sim/actualidad/preguntas').send(contenido).expect(403);
  await request(app).put('/api/banco-preguntas/simulacros/sim/actualidad/seleccion').send({ preguntaIds:['p1'] }).expect(403);
  expect(repo.registrarPreguntaActualidad).not.toHaveBeenCalled();
  expect(repo.guardarSeleccionActualidad).not.toHaveBeenCalled();
});

test('ruta opt-in de Actualidad demo exige AS, borrador marcado y conserva actor/procedencia',async()=>{
  const deshabilitado=preparar('sede');
  await request(deshabilitado.app).post('/api/banco-preguntas/simulacros/sim/actualidad/preguntas/demostracion').send(contenido).expect(404);
  const activo=preparar('sede',true);
  activo.repo.contextoSimulacro.mockResolvedValue({sedeId:'4',publicado:false,esDemostracion:true});
  await request(activo.app).post('/api/banco-preguntas/simulacros/sim/actualidad/preguntas/demostracion').send(contenido).expect(201);
  expect(activo.repo.registrarPreguntaActualidad).toHaveBeenCalledWith(expect.objectContaining({sedeId:'4'}),'admin',true);
  const normal=preparar('sede',true);
  normal.repo.contextoSimulacro.mockResolvedValue({sedeId:'4',publicado:false,esDemostracion:false});
  await request(normal.app).post('/api/banco-preguntas/simulacros/sim/actualidad/preguntas/demostracion').send(contenido).expect(409);
});

test('admin de sede no consulta ni registra Actualidad de otra sede y docente queda sin acceso', async () => {
  const sede = preparar('sede');
  await request(sede.app).get('/api/banco-preguntas/simulacros/sim/actualidad/preguntas').expect(404);
  await request(sede.app).post('/api/banco-preguntas/simulacros/sim/actualidad/preguntas').send(contenido).expect(404);
  expect(sede.repo.registrarPreguntaActualidad).not.toHaveBeenCalled();
  const propia = preparar('sede');
  propia.repo.contextoSimulacro.mockResolvedValue({ sedeId:'4', publicado:false, esDemostracion:false });
  await request(propia.app).post('/api/banco-preguntas/simulacros/sim/actualidad/preguntas').send(contenido).expect(201);
  await request(propia.app).put('/api/banco-preguntas/simulacros/sim/actualidad/seleccion').send({ preguntaIds:['p1'] }).expect(200);
  const docente = preparar('docente');
  await request(docente.app).get('/api/banco-preguntas/simulacros/sim/actualidad/preguntas').expect(403);
});

test('API permite guardar selección parcial única y OpenAPI documenta las tres operaciones', async () => {
  const { app, repo } = preparar('sede');
  repo.contextoSimulacro.mockResolvedValue({ sedeId:'4', publicado:false, esDemostracion:false });
  await request(app).put('/api/banco-preguntas/simulacros/sim/actualidad/seleccion')
    .send({ preguntaIds:['p1','p2'] }).expect(200);
  await request(app).put('/api/banco-preguntas/simulacros/sim/actualidad/seleccion')
    .send({ preguntaIds:['p1','p1'] }).expect(400);
  expect(repo.guardarSeleccionActualidad).toHaveBeenCalledWith('sim','4',['p1','p2']);
  const paths = rutasOpenApiBanco as Record<string, {get?:unknown;post?:unknown;put?:unknown}>;
  expect(paths['/api/banco-preguntas/simulacros/{simulacroId}/actualidad/preguntas'].get).toBeDefined();
  expect(paths['/api/banco-preguntas/simulacros/{simulacroId}/actualidad/preguntas'].post).toBeDefined();
  expect(paths['/api/banco-preguntas/simulacros/{simulacroId}/actualidad/seleccion'].put).toBeDefined();
  expect(paths['/api/banco-preguntas/actualidad/preguntas/{preguntaId}/ambito'].put).toBeDefined();
});

test('solo AS puede asignar un ámbito permitido a una pregunta de su sede', async () => {
  const sede = preparar('sede');
  sede.repo.contextoSimulacro.mockResolvedValue({ sedeId:'4', publicado:false, esDemostracion:false });
  await request(sede.app).put('/api/banco-preguntas/actualidad/preguntas/q1/ambito')
    .send({ ambito:'INTERNACIONAL', sedeId:'3' }).expect(200);
  expect(sede.repo.clasificarPreguntaActualidad).toHaveBeenCalledWith('4','q1','INTERNACIONAL');
  await request(sede.app).put('/api/banco-preguntas/actualidad/preguntas/q1/ambito')
    .send({ ambito:'LOCAL' }).expect(400);
  const otraSede = preparar('sede');
  otraSede.repo.clasificarPreguntaActualidad.mockRejectedValueOnce(
    new ErrorBancoPreguntas('no-encontrado','Pregunta no encontrada en sede autenticada.'));
  await request(otraSede.app).put('/api/banco-preguntas/actualidad/preguntas/q1/ambito')
    .send({ ambito:'REGIONAL' }).expect(404);
  expect(otraSede.repo.clasificarPreguntaActualidad).toHaveBeenCalledWith('4','q1','REGIONAL');
  const general = preparar('general');
  await request(general.app).put('/api/banco-preguntas/actualidad/preguntas/q1/ambito')
    .send({ ambito:'NACIONAL' }).expect(403);
  expect(general.repo.clasificarPreguntaActualidad).not.toHaveBeenCalled();
});
