import express from 'express';
import request from 'supertest';
import type { MiddlewareAutenticacion } from '../../usuarios';
import { AlcanceAdministrador, RolUsuario } from '../../usuarios';
import { crearRutasImportacionExamen } from './importacion-examen.routes';
import type { ImportacionExamenPort } from '../aplicacion/confirmar-importacion-examen.port';

function appPara(rol:RolUsuario,alcance:AlcanceAdministrador|null){
  const auth={autenticar:(req:express.Request,_res:express.Response,next:express.NextFunction)=>{
    req.usuario={id:'11',nombre:'Admin sintético',correo:'admin@example.test',rol,activo:true,sedeId:'1',carrera:null,alcanceAdministrador:alcance};next();
  }} as unknown as MiddlewareAutenticacion;
  const repo={guardarRevision:jest.fn(async({preguntas}:{preguntas:unknown[]})=>({guardadas:preguntas.length})),
    descartarPropuestas:jest.fn(),cancelar:jest.fn(),reprocesar:jest.fn(async()=>({generacion:2,estado:'RECIBIDA'})),
    consultar:jest.fn(),registrar:jest.fn(),confirmar:jest.fn()} as unknown as ImportacionExamenPort;
  const router=crearRutasImportacionExamen(auth,{} as never,{} as never,repo,{} as never,{obtener:jest.fn()} as never,true);
  const app=express();app.use(express.json({limit:'1mb'}));app.use('/api/banco-preguntas',router);
  return {app,repo};
}
const revisión=(propuestaId:string)=>({propuestaId,categoriaId:'razonamiento-verbal',orden:1,claveConfirmada:null,
  revisionExplicita:false,advertenciasResueltas:false,contenido:{enunciado:'Pregunta sintética',alternativas:{}}});

test('CA-BP28 acepta un lote parcial de 110 propuestas; la confirmación agrupada mantiene su validación RF50 separada',async()=>{
  const {app,repo}=appPara(RolUsuario.Administrador,AlcanceAdministrador.Sede);
  const preguntas=Array.from({length:110},(_,i)=>revisión(`propuesta-${i+1}`));
  await request(app).put('/api/banco-preguntas/importaciones-examen-pdf/12345678-1234-1234-1234-123456789012/revision')
    .send({preguntas}).expect(200,{guardadas:110});
  expect(repo.guardarRevision).toHaveBeenCalledWith(expect.objectContaining({sedeId:'1',actorId:'11',preguntas:expect.any(Array)}));
  await request(app).put('/api/banco-preguntas/importaciones-examen-pdf/12345678-1234-1234-1234-123456789012/revision')
    .send({preguntas:Array.from({length:501},(_,i)=>revisión(`exceso-${i}`))}).expect(400);
});

test('CA-BP28 acepta PDFs de 7 MiB y hasta 20 MiB; rechaza un byte sobre el límite antes de procesar',async()=>{
  const auth={autenticar:(req:express.Request,_res:express.Response,next:express.NextFunction)=>{
    req.usuario={id:'11',nombre:'AS sintético',correo:'as@example.test',rol:RolUsuario.Administrador,activo:true,sedeId:'1',carrera:null,
      alcanceAdministrador:AlcanceAdministrador.Sede};next();
  }} as unknown as MiddlewareAutenticacion;
  const crearPdf=(bytes:number)=>{const buffer=Buffer.alloc(bytes,0x20);buffer.write('%PDF-1.7\n',0,'ascii');return buffer;};
  const subir={ejecutar:jest.fn(async(_actor:unknown,entrada:{archivo:Buffer})=>({
    entrega:{datos:{id:'entrega-1',simulacroId:'simulacro-1',sha256:'a'.repeat(64)},estado:'RECIBIDA'},duplicada:false,
  }))};
  const repo={registrar:jest.fn(async()=>({id:'importacion-1',duplicada:false}))} as unknown as ImportacionExamenPort;
  const router=crearRutasImportacionExamen(auth,subir as never,{} as never,repo,{} as never,{obtener:jest.fn()} as never,true);
  const app=express();app.use('/api/banco-preguntas',router);
  const cargar=(pdf:Buffer)=>request(app).post('/api/banco-preguntas/simulacros/simulacro-1/importaciones-examen-pdf')
    .set('Idempotency-Key','clave-sintetica').attach('archivo',pdf,{filename:'examen-sintetico.pdf',contentType:'application/pdf'});

  const sieteMib=crearPdf(7*1024*1024);
  await cargar(sieteMib).expect(202);
  expect(subir.ejecutar).toHaveBeenCalledTimes(1);
  expect((subir.ejecutar.mock.calls[0][1] as {archivo:Buffer}).archivo).toHaveLength(7*1024*1024);

  await cargar(crearPdf(20*1024*1024)).expect(202);
  expect(subir.ejecutar).toHaveBeenCalledTimes(2);

  await cargar(crearPdf(20*1024*1024+1)).expect(400,{error:'El PDF supera el límite de 20 MiB.'});
  expect(subir.ejecutar).toHaveBeenCalledTimes(2);
});

test('CA-BP28 conserva mutaciones de importación exclusivas del administrador de sede',async()=>{
  const {app,repo}=appPara(RolUsuario.Administrador,AlcanceAdministrador.General);
  await request(app).delete('/api/banco-preguntas/importaciones-examen-pdf/12345678-1234-1234-1234-123456789012/propuestas')
    .send({propuestaIds:['p-1']}).expect(403);
  await request(app).delete('/api/banco-preguntas/importaciones-examen-pdf/12345678-1234-1234-1234-123456789012').expect(403);
  expect(repo.descartarPropuestas).not.toHaveBeenCalled();expect(repo.cancelar).not.toHaveBeenCalled();
  await request(app).post('/api/banco-preguntas/importaciones-examen-pdf/12345678-1234-1234-1234-123456789012/reprocesar').expect(403);
  expect(repo.reprocesar).not.toHaveBeenCalled();
});

test('solo AS puede volver a procesar el PDF original de su sede sin cargar otro archivo',async()=>{
  const {app,repo}=appPara(RolUsuario.Administrador,AlcanceAdministrador.Sede);
  await request(app).post('/api/banco-preguntas/importaciones-examen-pdf/12345678-1234-1234-1234-123456789012/reprocesar')
    .expect(202,{generacion:2,estado:'RECIBIDA'});
  expect(repo.reprocesar).toHaveBeenCalledWith({importacionId:'12345678-1234-1234-1234-123456789012',sedeId:'1',actorId:'11',versionExtractor:'pdf-spatial-3'});
});

test('consulta el original usando el ID de entrega vinculado a la importación', async () => {
  const actor = { id: '11', nombre: 'AS sintético', correo: 'as@example.test', rol: RolUsuario.Administrador,
    activo: true, sedeId: '1', carrera: null, alcanceAdministrador: AlcanceAdministrador.Sede };
  const auth = { autenticar: (req: express.Request, _res: express.Response, next: express.NextFunction) => {
    req.usuario = actor; next();
  }} as unknown as MiddlewareAutenticacion;
  const repo = { consultar: jest.fn(async () => ({ id: 'importacion-1', entregaId: 'entrega-1', sedeId: '1', propuestas: [] })) };
  const gestionar = { archivoOriginal: jest.fn(async (_actor: unknown, id: string) => ({ ruta: `entregas/${id}.pdf` })) };
  const pdf = Buffer.from('%PDF-1.7\ncontenido');
  const almacen = { obtener: jest.fn(async () => pdf) };
  const router = crearRutasImportacionExamen(auth, {} as never, gestionar as never, repo as never, {} as never, almacen as never, true);
  const app = express(); app.use('/api/banco-preguntas', router);

  const response = await request(app).get('/api/banco-preguntas/importaciones-examen-pdf/importacion-1/archivo').expect(200);

  expect(gestionar.archivoOriginal).toHaveBeenCalledWith(expect.anything(), 'entrega-1');
  expect(almacen.obtener).toHaveBeenCalledWith('entregas/entrega-1.pdf');
  expect(response.headers['content-type']).toContain('application/pdf');
  expect(response.body).toEqual(pdf);
});
