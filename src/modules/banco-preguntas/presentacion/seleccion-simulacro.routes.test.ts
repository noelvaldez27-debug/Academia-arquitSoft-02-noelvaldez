import express from 'express';
import request from 'supertest';
import { AlcanceAdministrador, RolUsuario } from '../../usuarios';
import type { MiddlewareAutenticacion } from '../../usuarios';
import { GestionarSeleccionSimulacroUseCase } from '../aplicacion/gestionar-seleccion-simulacro.use-case';
import { SeleccionSimulacroRepository } from '../aplicacion/seleccion-simulacro.port';
import { crearRutasSeleccionSimulacro } from './seleccion-simulacro.routes';
import { rutasOpenApiBanco } from './banco-preguntas.openapi';

function preparar(rol: 'general' | 'sede' | 'docente' = 'general', demoHabilitado=false) {
  const usuario = rol === 'docente' ? { id: 'docente', rol: RolUsuario.Docente, sedeId: '3', alcanceAdministrador: null }
    : { id: 'admin', rol: RolUsuario.Administrador, sedeId: rol === 'general' ? null : '3',
      alcanceAdministrador: rol === 'general' ? AlcanceAdministrador.General : AlcanceAdministrador.Sede };
  const auth = { autenticar: (req: express.Request, _res: express.Response, next: express.NextFunction) => {
    req.usuario = { ...usuario, nombre: 'Cuenta sintética', correo: 'sintetico@example.test', activo: true, carrera: null };
    next();
  } } as unknown as MiddlewareAutenticacion;
  const repo = {
    configurarAmbito: jest.fn(), diagnostico: jest.fn().mockResolvedValue({ requeridas:100, seleccionadas:0, publicable:false }),
    solicitar: jest.fn().mockResolvedValue({ solicitudId:'11111111-1111-4111-8111-111111111111', estado:'PENDIENTE', duplicada:false }),
    estado: jest.fn().mockResolvedValue({ estado:'COMPLETADA' }),
    revision: jest.fn().mockResolvedValue({ preguntas:[] }), corregirPregunta:jest.fn().mockResolvedValue({numeroVersion:2}),
    aprobarPregunta:jest.fn(), reemplazarPregunta:jest.fn(), corregirActualidad:jest.fn().mockResolvedValue({preguntaId:'actualidad-v2',numeroVersion:2}),
    aprobarActualidad:jest.fn(), reemplazarActualidad:jest.fn(),
    marcarBorradorDemostracion:jest.fn().mockResolvedValue({esDemostracion:true,yaMarcado:false}),
  } as unknown as jest.Mocked<SeleccionSimulacroRepository>;
  const app = express(); app.use(express.json());
  app.use('/api/banco-preguntas', crearRutasSeleccionSimulacro(auth, new GestionarSeleccionSimulacroUseCase(repo,demoHabilitado),demoHabilitado));
  return { app, repo };
}

test('CA-BP39 limita la preparación a AS y permite a AG consultar globalmente en solo lectura', async () => {
  const { app, repo } = preparar('sede');
  await request(app).put('/api/banco-preguntas/simulacros/sim/ambito-academico')
    .send({ sedeId:'3', cicloId:'11111111-1111-4111-8111-111111111111', semana:2 }).expect(200);
  await request(app).post('/api/banco-preguntas/simulacros/sim/seleccion-automatica')
    .set('Idempotency-Key','job-sintetico-1').send({ sedeId:'3',modo:'IA' }).expect(202);
  await request(app).get('/api/banco-preguntas/simulacros/sim/borrador?sedeId=3').expect(200);
  await request(app).get('/api/banco-preguntas/simulacros/sim/seleccion-automatica/11111111-1111-4111-8111-111111111111?sedeId=3').expect(200);
  expect(repo.configurarAmbito).toHaveBeenCalledWith('sim','3','11111111-1111-4111-8111-111111111111',2);
  expect(repo.solicitar).toHaveBeenCalledWith('sim','3','job-sintetico-1','IA');
  expect(Object.keys(rutasOpenApiBanco)).toEqual(expect.arrayContaining([
    '/api/banco-preguntas/simulacros/{simulacroId}/ambito-academico',
    '/api/banco-preguntas/simulacros/{simulacroId}/borrador',
    '/api/banco-preguntas/simulacros/{simulacroId}/seleccion-automatica',
    '/api/banco-preguntas/simulacros/{simulacroId}/seleccion-automatica/{solicitudId}',
  ]));
  const general=preparar('general');
  await request(general.app).get('/api/banco-preguntas/simulacros/sim/borrador/revision').expect(200);
  await request(general.app).put('/api/banco-preguntas/simulacros/sim/ambito-academico')
    .send({sedeId:'3',cicloId:'11111111-1111-4111-8111-111111111111',semana:2}).expect(403);
  await request(general.app).post('/api/banco-preguntas/simulacros/sim/seleccion-automatica')
    .set('Idempotency-Key','bloqueada-ag').send({sedeId:'3'}).expect(403);
  expect(general.repo.configurarAmbito).not.toHaveBeenCalled();
  expect(general.repo.solicitar).not.toHaveBeenCalled();
});

test('CA-BP39 mantiene el administrador de sede en su sede y bloquea a docentes', async () => {
  const sede = preparar('sede');
  await request(sede.app).get('/api/banco-preguntas/simulacros/sim/borrador?sedeId=4').expect(403);
  expect(sede.repo.diagnostico).not.toHaveBeenCalled();
  const docente = preparar('docente');
  await request(docente.app).post('/api/banco-preguntas/simulacros/sim/seleccion-automatica')
    .set('Idempotency-Key','job').send({ sedeId:'3' }).expect(403);
  expect(docente.repo.solicitar).not.toHaveBeenCalled();
});

test('CA-BP39 rechaza solicitud sin clave de idempotencia y semana fuera de rango', async () => {
  const { app, repo } = preparar('sede');
  await request(app).post('/api/banco-preguntas/simulacros/sim/seleccion-automatica').send({ sedeId:'3' }).expect(400);
  await request(app).put('/api/banco-preguntas/simulacros/sim/ambito-academico')
    .send({ sedeId:'3', cicloId:'11111111-1111-4111-8111-111111111111', semana:61 }).expect(400);
  expect(repo.solicitar).not.toHaveBeenCalled();
});

test('CA-BP24 valida modos explícitos y conserva modo determinista para clientes anteriores', async () => {
  const sede=preparar('sede');
  await request(sede.app).post('/api/banco-preguntas/simulacros/sim/seleccion-automatica')
    .set('Idempotency-Key','modo-invalido').send({sedeId:'3',modo:'GEMINI'}).expect(400);
  await request(sede.app).post('/api/banco-preguntas/simulacros/sim/seleccion-automatica')
    .set('Idempotency-Key','modo-legado').send({sedeId:'3'}).expect(202);
  expect(sede.repo.solicitar).toHaveBeenCalledWith('sim','3','modo-legado','DETERMINISTA');
});

test('CA-BP39 expone detalle de revisión y crea/aprueba/reemplaza solo con AS autenticado', async () => {
  const {app,repo}=preparar('sede');
  await request(app).get('/api/banco-preguntas/simulacros/sim/borrador/revision').expect(200);
  await request(app).put('/api/banco-preguntas/simulacros/sim/borrador/preguntas/q1')
    .send({enunciado:'Corregida',alternativas:{A:'a',B:'b',C:'c',D:'d',E:'e'},correcta:'A'}).expect(200);
  await request(app).post('/api/banco-preguntas/simulacros/sim/borrador/preguntas/q1/versiones/2/aprobar').expect(200);
  await request(app).put('/api/banco-preguntas/simulacros/sim/borrador/preguntas/q1/reemplazo')
    .send({reemplazoId:'q2'}).expect(200);
  expect(repo.corregirPregunta).toHaveBeenCalledWith('sim','3','q1',expect.objectContaining({correcta:'A'}),'admin');
  expect(repo.aprobarPregunta).toHaveBeenCalledWith('sim','3','q1',2,'admin');
  expect(repo.reemplazarPregunta).toHaveBeenCalledWith('sim','3','q1','q2','admin');
  expect(Object.keys(rutasOpenApiBanco)).toEqual(expect.arrayContaining([
    '/api/banco-preguntas/simulacros/{simulacroId}/borrador/revision',
    '/api/banco-preguntas/simulacros/{simulacroId}/borrador/preguntas/{preguntaId}',
    '/api/banco-preguntas/simulacros/{simulacroId}/borrador/actualidad/{preguntaId}',
  ]));
});

test('CA-DEMO solo expone la clasificación optativa y permite al AS marcar un borrador de su sesión', async()=>{
  const motivo='Simulacro integral de demostración aislada';
  const disabled=preparar('sede');
  await request(disabled.app).post('/api/banco-preguntas/simulacros/sim/demostracion').send({motivo}).expect(404);
  expect(disabled.repo.marcarBorradorDemostracion).not.toHaveBeenCalled();

  const sede=preparar('sede',true);
  await request(sede.app).post('/api/banco-preguntas/simulacros/sim/demostracion').send({motivo,sedeId:'999'}).expect(200)
    .expect({simulacroId:'sim',esDemostracion:true,yaMarcado:false});
  expect(sede.repo.marcarBorradorDemostracion).toHaveBeenCalledWith('sim','3','admin',motivo);

  const general=preparar('general',true);
  await request(general.app).post('/api/banco-preguntas/simulacros/sim/demostracion').send({motivo}).expect(403);
  expect(general.repo.marcarBorradorDemostracion).not.toHaveBeenCalled();
  expect(Object.keys(rutasOpenApiBanco)).toContain('/api/banco-preguntas/simulacros/{simulacroId}/demostracion');
});
