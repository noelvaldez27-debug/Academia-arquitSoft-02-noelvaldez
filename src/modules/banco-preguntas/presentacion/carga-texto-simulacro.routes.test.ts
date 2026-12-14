import express from 'express';
import request from 'supertest';
import { AlcanceAdministrador, RolUsuario } from '../../usuarios';
import type { MiddlewareAutenticacion } from '../../usuarios';
import { CargarPreguntasTextoSimulacroUseCase } from '../aplicacion/cargar-preguntas-texto-simulacro.use-case';
import { crearRutasSeleccionSimulacro } from './seleccion-simulacro.routes';
import { GestionarSeleccionSimulacroUseCase } from '../aplicacion/gestionar-seleccion-simulacro.use-case';
import { rutasOpenApiBanco } from './banco-preguntas.openapi';

const preguntas = Array.from({length:100},(_,i)=>({orden:i+1,categoriaId:i<6?'razonamiento-verbal':i<12?'lenguaje':i<18?'literatura':
  i<24?'razonamiento-matematico':i<30?'aritmetica':i<34?'algebra':i<38?'geometria':i<42?'trigonometria':i<48?'fisica':
  i<54?'quimica':i<60?'biologia':i<66?'anatomia':i<72?'historia-universal':i<78?'historia-del-peru':i<84?'geografia':
  i<90?'economia':i<95?'civica':'actualidad',revisionExplicita:true,contenido:{enunciado:`Enunciado ${i+1}`,
  alternativas:{A:`A-${i}`,B:`B-${i}`,C:`C-${i}`,D:`D-${i}`,E:`E-${i}`},correcta:(['A','B','C','D','E'][i%5])},
  ...(i>=95?{actualidad:{fuenteUrl:'https://example.org',publicadaEn:'2026-01-01T00:00:00Z',sustento:'Prueba'}}:{})}));

function app(rol:'sede'|'general') {
  const usuario={id:'12',rol:RolUsuario.Administrador,sedeId:rol==='sede'?'3':null,
    alcanceAdministrador:rol==='sede'?AlcanceAdministrador.Sede:AlcanceAdministrador.General};
  const auth={autenticar:(req:express.Request,_res:express.Response,next:express.NextFunction)=>{
    req.usuario={...usuario,nombre:'Sintético',correo:'test@example.test',activo:true,carrera:null};next();
  }} as unknown as MiddlewareAutenticacion;
  const repo={configurarAmbito:jest.fn(),diagnostico:jest.fn(),solicitar:jest.fn(),estado:jest.fn(),revision:jest.fn(),
    corregirPregunta:jest.fn(),aprobarPregunta:jest.fn(),reemplazarPregunta:jest.fn(),corregirActualidad:jest.fn(),
    aprobarActualidad:jest.fn(),reemplazarActualidad:jest.fn()};
  const carga={cargar:jest.fn().mockResolvedValue({total:100,duracionMinutos:1440,preguntaIds:Array.from({length:100},(_,i)=>`q${i}`),duplicada:false})};
  const router=crearRutasSeleccionSimulacro(auth,new GestionarSeleccionSimulacroUseCase(repo as any),false,
    new CargarPreguntasTextoSimulacroUseCase(carga));
  const server=express();server.use(express.json({limit:'1mb'}));server.use('/api/banco-preguntas',router);
  return {server,carga};
}

test('AS autenticado carga el lote completo; AG no puede ejecutarlo',async()=>{
  const sede=app('sede');
  await request(sede.server).post('/api/banco-preguntas/simulacros/unsch/preguntas-texto').send({preguntas}).expect(201)
    .expect(({body})=>{expect(body.total).toBe(100);expect(body.duracionMinutos).toBe(1440);});
  expect(sede.carga.cargar).toHaveBeenCalledTimes(1);
  const general=app('general');
  await request(general.server).post('/api/banco-preguntas/simulacros/unsch/preguntas-texto').send({preguntas}).expect(403);
  expect(general.carga.cargar).not.toHaveBeenCalled();
  expect(rutasOpenApiBanco).toHaveProperty('/api/banco-preguntas/simulacros/{simulacroId}/preguntas-texto');
});
