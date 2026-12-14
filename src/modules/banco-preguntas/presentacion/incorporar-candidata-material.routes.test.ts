import express from 'express';
import request from 'supertest';
import { AlcanceAdministrador, RolUsuario } from '../../usuarios';
import type { MiddlewareAutenticacion } from '../../usuarios';
import { IncorporarCandidataMaterialUseCase } from '../aplicacion/incorporar-candidata-material.use-case';
import type { IncorporarCandidataMaterialRepository } from '../aplicacion/incorporar-candidata-material.port';
import { crearRutasMaterialAcademico } from './material-academico.routes';
import { MaterialAcademicoUseCase } from '../aplicacion/material-academico.use-case';
import { rutasOpenApiBanco } from './banco-preguntas.openapi';
import type { GestionExtraccionMaterialUseCase } from '../aplicacion/gestion-extraccion-material.use-case';

const mid='11111111-1111-4111-8111-111111111111',cid='22222222-2222-4222-8222-222222222222';
function preparar(perfil:'sede'|'general'|'docente'|'estudiante'){
  const usuario=perfil==='sede'?{id:'10',rol:RolUsuario.Administrador,sedeId:'2',alcanceAdministrador:AlcanceAdministrador.Sede}
    :perfil==='general'?{id:'1',rol:RolUsuario.Administrador,sedeId:null,alcanceAdministrador:AlcanceAdministrador.General}
      :perfil==='docente'?{id:'20',rol:RolUsuario.Docente,sedeId:'2',alcanceAdministrador:null}
        :{id:'30',rol:RolUsuario.Postulante,sedeId:'2',alcanceAdministrador:null};
  const auth={autenticar:(req:express.Request,_res:express.Response,next:express.NextFunction)=>{req.usuario={...usuario,nombre:'Sintético',correo:'test@example.test',activo:true,carrera:null};next();}} as unknown as MiddlewareAutenticacion;
  const material={} as MaterialAcademicoUseCase;
  const repo:jest.Mocked<IncorporarCandidataMaterialRepository>={incorporar:jest.fn(async e=>({
    candidataId:e.candidataId,materialId:e.materialId,preguntaId:e.preguntaId,numeroVersion:1 as const,pagina:1,
    contenido:{enunciado:'Pregunta',alternativas:{A:'a',B:'b',C:'c',D:'d',E:'e'},correcta:e.claveConfirmada},duplicada:false,
  }))};
  const extraction={listar:jest.fn(),detalle:jest.fn(),reintentar:jest.fn()} as unknown as GestionExtraccionMaterialUseCase;
  const app=express();app.use(express.json());app.use('/api/banco-preguntas',crearRutasMaterialAcademico(auth,material,extraction,
    new IncorporarCandidataMaterialUseCase(repo,()=> '33333333-3333-4333-8333-333333333333')));
  return {app,repo};
}

it('CA-BP23 publica POST protegido para AS y no acepta sede del cliente',async()=>{
  const {app,repo}=preparar('sede');
  await request(app).post(`/api/banco-preguntas/materiales/${mid}/extraccion/candidatas/${cid}/incorporar`)
    .send({claveConfirmada:'C',sedeId:'3'}).expect(201);
  expect(repo.incorporar).toHaveBeenCalledWith(expect.objectContaining({sedeId:'2',administradorId:'10',claveConfirmada:'C'}));
  expect((rutasOpenApiBanco as Record<string,any>)[`/api/banco-preguntas/materiales/{id}/extraccion/candidatas/{candidataId}/incorporar`].post).toBeDefined();
});

it.each(['general','docente','estudiante'] as const)('CA-BP23 rechaza la promoción por rol %s',async perfil=>{
  const {app,repo}=preparar(perfil);
  await request(app).post(`/api/banco-preguntas/materiales/${mid}/extraccion/candidatas/${cid}/incorporar`).send({claveConfirmada:'A'}).expect(403);
  expect(repo.incorporar).not.toHaveBeenCalled();
});

it('CA-BP23 rechaza solicitud sin clave explícita',async()=>{
  const {app,repo}=preparar('sede');
  await request(app).post(`/api/banco-preguntas/materiales/${mid}/extraccion/candidatas/${cid}/incorporar`).send({}).expect(400);
  expect(repo.incorporar).not.toHaveBeenCalled();
});
