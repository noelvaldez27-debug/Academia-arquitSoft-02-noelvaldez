import { GestionExtraccionMaterialUseCase } from './gestion-extraccion-material.use-case';
import type { MaterialExtraccionRepository } from './extraccion-material.port';
const resumen={id:'m',sedeId:'2',cicloId:'c',semana:1,cursoId:'algebra',temaId:'t',docenteId:'10',tipoAsignacion:'TITULAR_TEORIA',mime:'application/pdf',archivoRuta:'ruta',estado:'PUBLICADO',estadoExtraccion:'ERROR' as const,motivoExtraccion:'Error seguro',intentosExtraccion:3,nombreArchivo:'guia.pdf',cursoNombre:'Álgebra',tema:'Funciones',cantidadCandidatas:0,creadoEn:'2026-12-09'};
function crear(repo:Partial<MaterialExtraccionRepository>={}){return new GestionExtraccionMaterialUseCase({listar:jest.fn(async()=>[resumen]),detalle:jest.fn(async()=>({material:resumen,candidatas:[]})),reintentar:jest.fn(async()=>true),...repo} as MaterialExtraccionRepository);}

test('CA-BP18 administrador general conserva alcance global o filtra sede solicitada',async()=>{
 const listar=jest.fn(async()=>[resumen]);await crear({listar}).listar({id:'1',permiso:'general'},{cicloId:'11111111-1111-4111-8111-111111111111'});
 expect(listar).toHaveBeenCalledWith(expect.objectContaining({rol:'general',cicloId:'11111111-1111-4111-8111-111111111111'}));
});
test('CA-BP18 administrador de sede solo consulta y reintenta materiales de su sede',async()=>{
 const listar=jest.fn(async()=>[resumen]),reintentar=jest.fn(async()=>true);const caso=crear({listar,reintentar});
 await caso.listar({id:'2',permiso:'sede',sedeId:'2'},{sedeId:'2'});expect(listar).toHaveBeenCalledWith(expect.objectContaining({rol:'sede',sedeId:'2'}));
 await expect(caso.listar({id:'2',permiso:'sede',sedeId:'2'},{sedeId:'3'})).rejects.toMatchObject({tipo:'acceso'});
 await caso.reintentar({id:'2',permiso:'sede',sedeId:'2'},'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa');expect(reintentar).toHaveBeenCalledWith('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',{rol:'sede',sedeId:'2'});
});
test.each(['docente','ninguno'] as const)('CA-BP18 bloquea consulta de extracción para %s',async permiso=>{
 await expect(crear().listar({id:'x',permiso},{})).rejects.toMatchObject({tipo:'acceso'});
});
