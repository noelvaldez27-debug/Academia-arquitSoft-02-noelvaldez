import express from 'express';
import request from 'supertest';
import { ErrorAccesoDenegado, RolUsuario, AlcanceAdministrador } from '../dominio';
import type { MiddlewareAutenticacion } from './autenticacion.middleware';
import { crearRutasCargaDocentesExcel } from './carga-docentes-excel.routes';

describe('rutas de carga de docentes Excel',()=>{
  it('responde 403 cuando la sede autenticada no autoriza la carga',async()=>{
    const app=express();const actor={id:'8',nombre:'Admin ficticio',correo:'admin@example.test',rol:RolUsuario.Administrador,activo:true,sedeId:'2',carrera:null,alcanceAdministrador:AlcanceAdministrador.Sede};
    const auth={autenticar:(req:express.Request,_res:express.Response,next:express.NextFunction)=>{req.usuario=actor;next();},requerirRol:()=> (_req:express.Request,_res:express.Response,next:express.NextFunction)=>next()} as unknown as MiddlewareAutenticacion;
    const useCase={previsualizar:jest.fn().mockRejectedValue(new ErrorAccesoDenegado('La sede no está autorizada.'))} as never;
    app.use(crearRutasCargaDocentesExcel(useCase,auth,1));
    const respuesta=await request(app).post('/docentes/excel/previsualizaciones').attach('archivo',Buffer.from([0xd0,0xcf,0x11,0xe0,0xa1,0xb1,0x1a,0xe1]),'docentes.xls');
    expect(respuesta.status).toBe(403);expect(respuesta.body).toEqual({error:'La sede no está autorizada.'});expect((useCase as {previsualizar:jest.Mock}).previsualizar).toHaveBeenCalledWith(expect.any(Buffer),actor);
  });
});
