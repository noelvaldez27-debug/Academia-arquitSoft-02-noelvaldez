import express from 'express';
import request from 'supertest';
import { AlcanceAdministrador, RolUsuario } from '../../usuarios';
import type { MiddlewareAutenticacion, ServicioConsultaUsuarios } from '../../usuarios';
import type { AlmacenArchivos } from '../../../compartido/aplicacion/almacen-archivos';
import { MaterialAcademicoUseCase } from '../aplicacion/material-academico.use-case';
import { GestionExtraccionMaterialUseCase } from '../aplicacion/gestion-extraccion-material.use-case';
import type { MaterialAcademicoRepository } from '../aplicacion/material-academico.port';
import { crearRutasMaterialAcademico } from './material-academico.routes';
import { rutasOpenApiBanco } from './banco-preguntas.openapi';

const ciclo='11111111-1111-4111-8111-111111111111'; const tema='22222222-2222-4222-8222-222222222222'; const pdf=Buffer.from('%PDF-1.7 sintético');
const registro={id:'material-sintetico',materialLogicoId:'logico-sintetico',version:1,versionAnteriorId:null,docenteId:'20',docenteNombre:'Docente Sintético',sedeId:'2',sedeNombre:'Hana',tipoAsignacion:'TITULAR_TEORIA' as const,cursoId:'algebra',cursoNombre:'Álgebra',cicloId:ciclo,cicloNombre:'Ciclo sintético',semana:1,temaId:tema,tema:'Funciones',versionTema:1,nombreArchivo:'guia.pdf',mime:'application/pdf',bytes:pdf.length,estado:'PUBLICADO' as const,tardio:false,creadoEn:'2026-12-09T10:00:00Z',sha256:'a'.repeat(64),archivoRuta:'materiales-academicos/2/material-sintetico'};
function preparar(perfil:'docente'|'sede'|'general'|'postulante'='docente',demoHabilitado=false){
  const usuario=perfil==='docente'?{id:'20',rol:RolUsuario.Docente,sedeId:'2',alcanceAdministrador:null}
    :perfil==='postulante'?{id:'30',rol:RolUsuario.Postulante,sedeId:'2',alcanceAdministrador:null}
      :{id:perfil==='general'?'1':'10',rol:RolUsuario.Administrador,sedeId:perfil==='general'?null:'2',alcanceAdministrador:perfil==='general'?AlcanceAdministrador.General:AlcanceAdministrador.Sede};
  const auth={autenticar:(req:express.Request,_res:express.Response,next:express.NextFunction)=>{req.usuario={...usuario,nombre:'Cuenta sintética',correo:'sintetico@example.test',activo:true,carrera:null};next();}} as unknown as MiddlewareAutenticacion;
  const repo={validarTema:jest.fn(async()=>({cursoId:'algebra',tema:'Funciones',version:1})),limite:jest.fn(async()=>null),
    crear:jest.fn(async(id:string,logical:string,r:any)=>({...registro,id,materialLogicoId:logical,docenteId:r.docenteId??null,
      origenCarga:r.origenCarga,esDemostracion:r.esDemostracion,tipoAsignacion:r.tipoAsignacion,sedeId:r.sedeId})),reemplazar:jest.fn(async()=>({...registro,version:2,versionAnteriorId:registro.id})),
    listar:jest.fn(async()=>[registro]),existeDuplicado:jest.fn(async()=>false),buscar:jest.fn(async()=>registro),
    cambiarEstado:jest.fn(async()=>true),vincularFuentePregunta:jest.fn(async()=>undefined),preguntasAfectadasPorRetiro:jest.fn(async()=>[]),
    reclamarLimpiezasPendientes:jest.fn(async()=>[]),archivoCompartido:jest.fn(async()=>false),
    completarLimpieza:jest.fn(async()=>undefined),posponerLimpieza:jest.fn(async()=>undefined),reintentarLimpieza:jest.fn(async()=>undefined)} as unknown as jest.Mocked<MaterialAcademicoRepository>;
  const usuarios={consultarAlcanceDocente:jest.fn(async()=>({docenteId:'20',activo:true,cursoPrincipalId:'algebra',sedesActivas:['2']})),
    listarSedesActivasDocente:jest.fn(async()=>[{id:'2',nombre:'Hana',tipoAsignacion:'TITULAR_TEORIA' as const}]),consultarCicloMatricula:jest.fn(async()=>ciclo),
    listarDocentesPorCurso:jest.fn(async()=>['20']),listarSedesAcademicas:jest.fn(async()=>[{id:'2',nombre:'Hana'},{id:'3',nombre:'Urin'}]),
    consultarPorId:jest.fn(async()=>({id:'20',nombre:'Docente Sintético',correo:'teacher@example.test',rol:RolUsuario.Docente,activo:true}))} as unknown as ServicioConsultaUsuarios;
  const almacen={guardar:jest.fn(async(r:string)=>r),obtener:jest.fn(async()=>pdf),eliminar:jest.fn(async()=>{})} as unknown as AlmacenArchivos;
  const caso=new MaterialAcademicoUseCase(repo,almacen,usuarios,()=>registro.id,{calcular:()=> 'b'.repeat(64)},async()=>[{id:'algebra',nombre:'Álgebra'}],()=>new Date('2026-12-09T10:00:00Z'),undefined,demoHabilitado);
  const extractionRepo={listar:jest.fn(async()=>[{id:'material-sintetico',sedeId:'2',estadoExtraccion:'PENDIENTE'}]),
    detalle:jest.fn(async(_id:string,alcance:{sedeId?:string})=>alcance.sedeId==='3'?null:{material:{id:'material-sintetico'},candidatas:[]}),
    reintentar:jest.fn(async(_id:string,alcance:{sedeId?:string})=>alcance.sedeId==='2')};
  const app=express();app.use('/api/banco-preguntas',crearRutasMaterialAcademico(auth,caso,new GestionExtraccionMaterialUseCase(extractionRepo as never),undefined,demoHabilitado));
  return {app,repo,almacen,extractionRepo};
}

it('CA-DEMO expone la carga solo con opt-in y deriva sede/actor del AS sin docente ni campo de sede',async()=>{
  const off=preparar('sede');
  await request(off.app).post('/api/banco-preguntas/materiales/demostracion').field('cicloId',ciclo).field('semana','1').field('temaId',tema)
    .attach('archivo',pdf,{filename:'demo.pdf',contentType:'application/pdf'}).expect(404);
  const on=preparar('sede',true);
  const response=await request(on.app).post('/api/banco-preguntas/materiales/demostracion').field('cicloId',ciclo).field('semana','1').field('temaId',tema)
    .field('sedeId','3').attach('archivo',pdf,{filename:'demo.pdf',contentType:'application/pdf'}).expect(201);
  expect(response.body).toMatchObject({sedeId:'2',docenteId:null,origenCarga:'ADMIN_DEMOSTRACION',esDemostracion:true});
  expect(on.repo.crear).toHaveBeenCalledWith(expect.any(String),expect.any(String),expect.objectContaining({
    actorId:'10',sedeId:'2',docenteId:null,origenCarga:'ADMIN_DEMOSTRACION',esDemostracion:true,
  }));
  expect((rutasOpenApiBanco as Record<string,Record<string,unknown>>)['/api/banco-preguntas/materiales/demostracion'].post).toBeDefined();
});

it('CA-BP16 publica un PDF docente sintético y devuelve solo metadatos públicos',async()=>{
  const c=preparar();
  const respuesta=await request(c.app).post('/api/banco-preguntas/materiales').field('sedeId','2').field('cicloId',ciclo).field('semana','1').field('temaId',tema)
    .attach('archivo',pdf,{filename:'guia.pdf',contentType:'application/pdf'}).expect(201);
  expect(respuesta.body).toMatchObject({estado:'PUBLICADO',cursoId:'algebra',sedeId:'2'});
  expect(respuesta.body).not.toHaveProperty('archivoRuta');expect(respuesta.body).not.toHaveProperty('sha256');
});

it('CA-BP16 permite al docente propietario reemplazar o retirar su material vigente mediante las rutas existentes',async()=>{
  const c=preparar('docente');
  await request(c.app).post('/api/banco-preguntas/materiales/material-sintetico/reemplazo')
    .attach('archivo',pdf,{filename:'reemplazo.pdf',contentType:'application/pdf'}).expect(201);
  expect(c.repo.reemplazar).toHaveBeenCalledWith(expect.any(String),'material-sintetico',expect.objectContaining({
    actorId:'20',sedeId:'2',cursoId:'algebra',cicloId:ciclo,semana:1,temaId:tema,
  }));
  await request(c.app).delete('/api/banco-preguntas/materiales/material-sintetico')
    .expect(200,{id:'material-sintetico',estado:'RETIRADO',preguntasAfectadas:[]});
  expect(c.repo.cambiarEstado).toHaveBeenCalledWith('material-sintetico','RETIRADO','20');
});

it('CA-BP16 rechaza por HTTP que otro docente reemplace o retire el material',async()=>{
  const c=preparar('docente');
  c.repo.buscar.mockResolvedValue({...registro,docenteId:'21'} as never);
  await request(c.app).post('/api/banco-preguntas/materiales/material-sintetico/reemplazo')
    .attach('archivo',pdf,{filename:'reemplazo.pdf',contentType:'application/pdf'}).expect(404);
  await request(c.app).delete('/api/banco-preguntas/materiales/material-sintetico').expect(404);
  expect(c.repo.reemplazar).not.toHaveBeenCalled();
  expect(c.repo.cambiarEstado).not.toHaveBeenCalled();
});

it('CA-BP16 bloquea cargas en una sede ajena y no almacena el archivo',async()=>{
  const c=preparar();
  await request(c.app).post('/api/banco-preguntas/materiales').field('sedeId','3').field('cicloId',ciclo).field('semana','1').field('temaId',tema)
    .attach('archivo',pdf,{filename:'guia.pdf',contentType:'application/pdf'}).expect(403);
  expect(c.almacen.guardar).not.toHaveBeenCalled();
});

it('CA-BP21 lista el ciclo matriculado y no publica una ruta de historial de versiones',async()=>{
  const c=preparar('postulante');
  await request(c.app).get('/api/banco-preguntas/materiales').expect(200);
  await request(c.app).get('/api/banco-preguntas/materiales/material-sintetico').expect(404);
  expect(c.repo.listar).toHaveBeenCalledWith(expect.objectContaining({rol:'postulante',sedeId:'2',cicloId:ciclo,estado:'PUBLICADO'}));
});

it('CA-BP34c documenta rutas vigentes, retirada, ocultamiento y republicación en OpenAPI',()=>{
  const rutas=rutasOpenApiBanco as Record<string,{get?:unknown;post?:{requestBody?:unknown};delete?:unknown}>;
  const materiales=rutas['/api/banco-preguntas/materiales'];
  expect(materiales.get).toBeDefined();
  expect(materiales.post?.requestBody).toBeDefined();
  expect(rutas['/api/banco-preguntas/materiales/seguimiento'].get).toBeDefined();
  expect(rutas['/api/banco-preguntas/materiales/{id}'].get).toBeUndefined();
  expect(rutas['/api/banco-preguntas/materiales/{id}'].delete).toBeDefined();
  expect(rutas['/api/banco-preguntas/materiales/{id}/reemplazo'].post?.requestBody).toBeDefined();
  expect(rutas['/api/banco-preguntas/materiales/{id}/archivo'].get).toBeDefined();
  expect(rutas['/api/banco-preguntas/materiales/{id}/vista-texto'].get).toBeDefined();
  expect(rutas['/api/banco-preguntas/materiales/{id}/ocultar'].post).toBeDefined();
  expect(rutas['/api/banco-preguntas/materiales/{id}/publicar'].post).toBeDefined();
  expect(rutas['/api/banco-preguntas/materiales/{id}/preguntas/{preguntaId}/versiones/{numero}/fuente'].post).toBeDefined();
  expect(rutas['/api/banco-preguntas/materiales/sede-asignada'].get).toBeDefined();
});

it('CA-BP37 permite vincular una fuente a administración y deniega al docente',async()=>{
  const admin=preparar('sede');
  await request(admin.app).post('/api/banco-preguntas/materiales/material-sintetico/preguntas/pregunta-sintetica/versiones/1/fuente')
    .expect(201,{materialId:'material-sintetico',preguntaId:'pregunta-sintetica',numeroVersion:1,vinculada:true});
  expect(admin.repo.vincularFuentePregunta).toHaveBeenCalledWith('material-sintetico','pregunta-sintetica',1,'2','10');
  const docente=preparar('docente');
  await request(docente.app).post('/api/banco-preguntas/materiales/material-sintetico/preguntas/pregunta-sintetica/versiones/1/fuente').expect(403);
});

it('CA-BP17 devuelve únicamente la sede asignada del administrador de sede',async()=>{
  const c=preparar('sede');
  await request(c.app).get('/api/banco-preguntas/materiales/sede-asignada').expect(200,{id:'2',nombre:'Hana'});
});

it('CA-BP21 no permite descargar por URL directa un material oculto al estudiante',async()=>{
  const c=preparar('postulante');(c.repo.buscar as jest.Mock).mockResolvedValue({...registro,estado:'OCULTO'});
  await request(c.app).get('/api/banco-preguntas/materiales/material-sintetico/archivo').expect(404);
  expect(c.almacen.obtener).not.toHaveBeenCalled();
});

it('CA-BP18 expone supervisión solo a administración y limita AS a su sede',async()=>{
  const ag=preparar('general');await request(ag.app).get('/api/banco-preguntas/materiales/extracciones').expect(200);
  expect(ag.extractionRepo.listar).toHaveBeenCalledWith(expect.objectContaining({rol:'general'}));
  const as=preparar('sede');await request(as.app).get('/api/banco-preguntas/materiales/extracciones?sedeId=3').expect(403);
  const id='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
  await request(as.app).get(`/api/banco-preguntas/materiales/${id}/extraccion`).expect(200);
  await request(as.app).post(`/api/banco-preguntas/materiales/${id}/extraccion/reintentar`).expect(200);
  expect(as.extractionRepo.reintentar).toHaveBeenCalledWith(id,{rol:'sede',sedeId:'2'});
});

it('CA-BP18 impide que estudiantes consulten estados o candidatas y documenta OpenAPI',async()=>{
  const c=preparar('postulante');await request(c.app).get('/api/banco-preguntas/materiales/extracciones').expect(403);
  await request(c.app).get('/api/banco-preguntas/materiales/aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa/extraccion').expect(403);
  const rutas=rutasOpenApiBanco as Record<string,{get?:unknown;post?:unknown}>;
  expect(rutas['/api/banco-preguntas/materiales/extracciones'].get).toBeDefined();
  expect(rutas['/api/banco-preguntas/materiales/{id}/extraccion'].get).toBeDefined();
  expect(rutas['/api/banco-preguntas/materiales/{id}/extraccion/reintentar'].post).toBeDefined();
});

it('CA-BP21 permite al estudiante descargar por HTTP un material publicado de su ciclo y sede',async()=>{
  const c=preparar('postulante');
  const respuesta=await request(c.app).get('/api/banco-preguntas/materiales/material-sintetico/archivo').expect(200);
  expect(respuesta.headers['content-type']).toContain('application/pdf');
  expect(respuesta.headers['cache-control']).toBe('private, no-store');
  expect(respuesta.body).toEqual(pdf);
  expect(c.almacen.obtener).toHaveBeenCalledWith(registro.archivoRuta);
});

it('CA-BP16 bloquea por HTTP al administrador de sede el archivo directo de otra sede',async()=>{
  const c=preparar('sede');(c.repo.buscar as jest.Mock).mockResolvedValue({...registro,sedeId:'3'});
  await request(c.app).get('/api/banco-preguntas/materiales/material-sintetico/archivo').expect(404);
  expect(c.almacen.obtener).not.toHaveBeenCalled();
});
