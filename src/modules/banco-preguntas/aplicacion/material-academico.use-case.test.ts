import { MaterialAcademicoUseCase } from './material-academico.use-case';
import type { MaterialAcademicoRepository } from './material-academico.port';
import type { AlmacenArchivos } from '../../../compartido/aplicacion/almacen-archivos';

const pdf=Buffer.from('%PDF-1.7 archivo-sintetico');
const material=(id='m1')=>({id,materialLogicoId:'ml1',version:1,versionAnteriorId:null,docenteId:'10',docenteNombre:'Docente Sintético',sedeId:'2',sedeNombre:'Hana',tipoAsignacion:'TITULAR_TEORIA' as const,cursoId:'algebra',cursoNombre:'Álgebra',cicloId:'00000000-0000-4000-8000-000000000001',cicloNombre:'Ciclo Sintético',semana:1,temaId:'00000000-0000-4000-8000-000000000002',tema:'Funciones',versionTema:1,nombreArchivo:'guia.pdf',mime:'application/pdf',bytes:pdf.length,estado:'PUBLICADO' as const,tardio:false,creadoEn:'2026-12-09T10:00:00Z',sha256:'a'.repeat(64),archivoRuta:'materiales-academicos/2/m1'});
function preparar(extractorDocx?: { extraer(contenido:Buffer):Promise<string> },demoHabilitado=false) {
  const guardar=jest.fn(async(r:string)=>r),obtener=jest.fn(async()=>pdf),eliminar=jest.fn(async()=>{});
  let registrado: any=null;
  const repo={
    validarTema:jest.fn(async()=>({cursoId:'algebra',tema:'Funciones',version:1})),limite:jest.fn(async()=>null),
    crear:jest.fn(async(id:string,logical:string,r:any)=>{registrado={...material(id),materialLogicoId:logical,docenteId:r.docenteId??null,sedeId:r.sedeId,sha256:r.archivo.sha256,archivoRuta:r.archivo.ruta,origenCarga:r.origenCarga,esDemostracion:r.esDemostracion};return registrado;}),
    reemplazar:jest.fn(async(id:string,_old:string,r:any)=>({ ...material(id),version:2,versionAnteriorId:'m1',sha256:r.archivo.sha256,archivoRuta:r.archivo.ruta })),
    listar:jest.fn(async()=>registrado?[registrado]:[]),buscar:jest.fn(async()=>registrado),existeDuplicado:jest.fn(async()=>false),
    cambiarEstado:jest.fn(async()=>true),reclamarLimpiezasPendientes:jest.fn(async()=>[]),
    vincularFuentePregunta:jest.fn(async()=>undefined),preguntasAfectadasPorRetiro:jest.fn(async()=>[]),
    archivoCompartido:jest.fn(async()=>false),completarLimpieza:jest.fn(async()=>undefined),posponerLimpieza:jest.fn(async()=>undefined),reintentarLimpieza:jest.fn(async()=>undefined),
  } as unknown as jest.Mocked<MaterialAcademicoRepository>;
  const usuarios={consultarAlcanceDocente:jest.fn(async()=>({docenteId:'10',activo:true,cursoPrincipalId:'algebra',sedesActivas:['2']})),
    listarSedesActivasDocente:jest.fn(async()=>[{id:'2',nombre:'Hana',tipoAsignacion:'TITULAR_TEORIA' as const}]),
    listarSedesAcademicas:jest.fn(async()=>[{id:'2',nombre:'Hana'},{id:'3',nombre:'Urin'}]),
    consultarCicloMatricula:jest.fn<Promise<string|null>,[]>(async()=>null),listarDocentesPorCurso:jest.fn(async()=>[] as string[]),consultarPorId:jest.fn(async()=>null)};
  const caso=new MaterialAcademicoUseCase(repo,{guardar,obtener,eliminar} as unknown as AlmacenArchivos,usuarios,()=> 'id-sintetico',{calcular:()=> 'b'.repeat(64)},async()=>[{id:'algebra',nombre:'Álgebra'}],()=>new Date('2026-12-09T12:00:00Z'),extractorDocx,demoHabilitado);
  return {caso,repo,usuarios,guardar,obtener,eliminar};
}
const actor={id:'10',permiso:'docente' as const,sedeId:'2'};
const entrada={sedeId:'2',cicloId:'00000000-0000-4000-8000-000000000001',semana:1,temaId:'00000000-0000-4000-8000-000000000002'};

it('CA-BP16 publica material sintético validado y conserva metadatos seguros',async()=>{
  const c=preparar();
  const resultado=await c.caso.registrar(actor,entrada,{nombre:'guia.pdf',contenido:pdf});
  expect(resultado).toMatchObject({estado:'PUBLICADO',sedeId:'2',cursoId:'algebra',tipoAsignacion:'TITULAR_TEORIA'});
  expect(resultado).not.toHaveProperty('sha256'); expect(resultado).not.toHaveProperty('archivoRuta');
  expect(c.guardar).toHaveBeenCalledWith('materiales-academicos/2/id-sintetico',pdf);
});

it('CA-DEMO carga mediante AS la sede de sesión y registra origen/actor sin atribuir docente',async()=>{
  const c=preparar(undefined,true);
  const resultado=await c.caso.registrarDemostracion({id:'11',permiso:'sede',sedeId:'2'},
    {cicloId:entrada.cicloId,semana:1,temaId:entrada.temaId},{nombre:'demo.pdf',contenido:pdf});
  expect(resultado).toMatchObject({sedeId:'2',cursoId:'algebra',origenCarga:'ADMIN_DEMOSTRACION',esDemostracion:true});
  expect(c.repo.crear).toHaveBeenCalledWith(expect.any(String),expect.any(String),expect.objectContaining({
    actorId:'11',docenteId:null,origenCarga:'ADMIN_DEMOSTRACION',esDemostracion:true,tipoAsignacion:'ADMIN_DEMOSTRACION',
  }));
  await expect(c.caso.registrarDemostracion({id:'1',permiso:'general',sedeId:null},
    {cicloId:entrada.cicloId,semana:1,temaId:entrada.temaId},{nombre:'demo.pdf',contenido:pdf})).rejects.toThrow('Solo un administrador de sede');
});

it('CA-DEMO deniega el recorrido administrativo cuando el feature flag no está habilitado',async()=>{
  const c=preparar();
  await expect(c.caso.registrarDemostracion({id:'11',permiso:'sede',sedeId:'2'},
    {cicloId:entrada.cicloId,semana:1,temaId:entrada.temaId},{nombre:'demo.pdf',contenido:pdf})).rejects.toThrow('deshabilitada');
  expect(c.guardar).not.toHaveBeenCalled();
});

it('CA-BP16 rechaza una firma que no corresponde a la extensión y no guarda el archivo',async()=>{
  const c=preparar();
  await expect(c.caso.registrar(actor,entrada,{nombre:'falso.pdf',contenido:Buffer.from('no es PDF')})).rejects.toThrow('Formato no admitido');
  expect(c.guardar).not.toHaveBeenCalled();
});

it('CA-BP16 rechaza archivos mayores a 20 MiB antes de almacenarlos',async()=>{
  const c=preparar();
  await expect(c.caso.registrar(actor,entrada,{nombre:'grande.pdf',contenido:Buffer.alloc(20*1024*1024+1)})).rejects.toThrow('entre 1 byte y 20 MB');
  expect(c.guardar).not.toHaveBeenCalled();
});

it('CA-BP16 rechaza publicar en un ciclo cerrado según el puerto público de Usuarios',async()=>{
  const c=preparar();
  (c.usuarios as any).consultarCicloAcademico=jest.fn().mockResolvedValue({...{id:entrada.cicloId,nombre:'Ciclo sintético'},cerradoEn:'2026-12-08T00:00:00Z'});
  await expect(c.caso.registrar(actor,entrada,{nombre:'guia.pdf',contenido:pdf})).rejects.toThrow('está cerrado');
  expect(c.guardar).not.toHaveBeenCalled();
});

it('CA-BP16 impide cargar en una sede no vinculada y preserva el material existente',async()=>{
  const c=preparar();
  await expect(c.caso.registrar(actor,{...entrada,sedeId:'3'},{nombre:'guia.pdf',contenido:pdf})).rejects.toThrow('no pertenece a tus vínculos');
  expect(c.guardar).not.toHaveBeenCalled();
});

it('CA-BP16 acepta carga tardía y la marca sin decidir selección para simulacro',async()=>{
  const c=preparar(); c.repo.limite.mockResolvedValue('2026-12-08T23:00:00Z');
  await c.caso.registrar(actor,entrada,{nombre:'guia.pdf',contenido:pdf});
  expect(c.repo.crear).toHaveBeenCalledWith(expect.any(String),expect.any(String),expect.objectContaining({tardio:true}));
});

it('CA-BP16 detecta archivo duplicado antes de consumir almacenamiento',async()=>{
  const c=preparar(); c.repo.existeDuplicado.mockResolvedValue(true);
  await expect(c.caso.registrar(actor,entrada,{nombre:'guia.pdf',contenido:pdf})).rejects.toThrow('mismo archivo');
  expect(c.guardar).not.toHaveBeenCalled();
});

it('CA-BP16 conserva la versión anterior si falla la persistencia del reemplazo',async()=>{
  const c=preparar(); c.repo.buscar.mockResolvedValue(material()); c.repo.reemplazar.mockRejectedValue(new Error('fallo sintético'));
  await expect(c.caso.reemplazar(actor,'m1',{nombre:'reemplazo.pdf',contenido:pdf})).rejects.toThrow('fallo sintético');
  expect(c.eliminar).toHaveBeenCalledWith('materiales-academicos/2/id-sintetico');
  expect(c.repo.cambiarEstado).not.toHaveBeenCalled();
});

it('CA-BP16 reemplaza una versión publicada conservando su vínculo histórico',async()=>{
  const c=preparar(); c.repo.buscar.mockResolvedValue(material());
  c.repo.reemplazar.mockResolvedValue({...material('v2'),version:2,versionAnteriorId:'m1'});
  const resultado=await c.caso.reemplazar(actor,'m1',{nombre:'guia-v2.pdf',contenido:pdf});
  expect(resultado).toMatchObject({version:2,versionAnteriorId:'m1'});
  expect(c.repo.reemplazar).toHaveBeenCalledWith('id-sintetico','m1',expect.objectContaining({sedeId:'2'}));
  expect(c.eliminar).not.toHaveBeenCalled();
});

it('CA-BP34c elimina solo el archivo anterior cuando el reemplazo ya se guardó y no tiene referencias',async()=>{
  const c=preparar();c.repo.buscar.mockResolvedValue(material());
  c.repo.reclamarLimpiezasPendientes.mockResolvedValue([{id:'1',materialId:'m1',archivoRuta:'materiales-academicos/2/m1'}]);
  await c.caso.reemplazar(actor,'m1',{nombre:'v2.pdf',contenido:pdf});
  expect(c.guardar).toHaveBeenCalled();
  expect(c.eliminar).toHaveBeenCalledWith('materiales-academicos/2/m1');
  expect(c.repo.completarLimpieza).toHaveBeenCalledWith('1','m1',true);
});

it('CA-BP34c retiene archivos usados por otra versión vigente y reintenta fallos de almacenamiento',async()=>{
  const c=preparar();c.repo.reclamarLimpiezasPendientes.mockResolvedValue([
    {id:'1',materialId:'old',archivoRuta:'materiales-academicos/2/shared'},
    {id:'2',materialId:'old2',archivoRuta:'materiales-academicos/2/retry'},
  ]);
  c.repo.archivoCompartido.mockResolvedValueOnce(true).mockResolvedValueOnce(false);
  c.eliminar.mockRejectedValueOnce(new Error('fallo sintético de almacenamiento'));
  await c.caso.procesarLimpiezasPendientes();
  expect(c.eliminar).toHaveBeenCalledTimes(1);
  expect(c.repo.posponerLimpieza).toHaveBeenCalledWith('1');
  expect(c.repo.reintentarLimpieza).toHaveBeenCalledWith('2');
});

it('CA-BP16 permite la consulta global de AG y restringe a AS a su sede',async()=>{
  const c=preparar();
  await c.caso.listar({id:'1',permiso:'general',sedeId:null},{cicloId:entrada.cicloId});
  expect(c.repo.listar).toHaveBeenLastCalledWith(expect.objectContaining({rol:'general',cicloId:entrada.cicloId}));
  expect(c.repo.listar.mock.calls.at(-1)?.[0]).not.toHaveProperty('sedeId');
  await expect(c.caso.listar({id:'10',permiso:'sede',sedeId:'2'},{cicloId:entrada.cicloId,sedeId:'3'})).rejects.toThrow('fuera de tu alcance');
});

it('CA-BP17 obtiene solo la sede de sesión y deniega el nombre a otros perfiles',async()=>{
  const c=preparar();
  await expect(c.caso.sedeAsignada({id:'11',permiso:'sede',sedeId:'2'})).resolves.toEqual({id:'2',nombre:'Hana'});
  await expect(c.caso.sedeAsignada({id:'1',permiso:'general',sedeId:null})).rejects.toThrow('solo está disponible');
});

it('CA-BP16 limita el ocultamiento de AS a materiales publicados de su sede',async()=>{
  const c=preparar(); c.repo.buscar.mockResolvedValue({...material(),sedeId:'3'});
  await expect(c.caso.cambiarEstado({id:'11',permiso:'sede',sedeId:'2'},'m1','OCULTO')).rejects.toThrow('no existe');
  expect(c.repo.cambiarEstado).not.toHaveBeenCalled();
});

it('CA-BP37 vincula idempotentemente la fuente solo a administración dentro de su alcance',async()=>{
  const c=preparar();c.repo.buscar.mockResolvedValue(material());
  await expect(c.caso.vincularFuentePregunta({id:'11',permiso:'sede',sedeId:'2'},'m1','pregunta-1',1))
    .resolves.toMatchObject({materialId:'m1',preguntaId:'pregunta-1',numeroVersion:1,vinculada:true});
  expect(c.repo.vincularFuentePregunta).toHaveBeenCalledWith('m1','pregunta-1',1,'2','11');
  await expect(c.caso.vincularFuentePregunta(actor,'m1','pregunta-1',1)).rejects.toThrow('Solo administración');
  expect(c.repo.vincularFuentePregunta).toHaveBeenCalledTimes(1);
});

it('CA-BP37 informa las preguntas de borradores invalidadas al retirar una fuente',async()=>{
  const c=preparar();c.repo.buscar.mockResolvedValue(material());
  c.repo.preguntasAfectadasPorRetiro.mockResolvedValue([{simulacroId:'simulacro-1',preguntaId:'pregunta-1',numeroVersion:2}]);
  await expect(c.caso.cambiarEstado(actor,'m1','RETIRADO')).resolves.toMatchObject({
    estado:'RETIRADO',preguntasAfectadas:[{simulacroId:'simulacro-1',preguntaId:'pregunta-1',numeroVersion:2}],
  });
});

it('CA-BP34c permite volver a publicar a AS solo dentro de su sede y conserva fecha y puntualidad',async()=>{
  const c=preparar();const oculto={...material(),estado:'OCULTO' as const,creadoEn:'2026-12-08T10:00:00Z',tardio:true};
  c.repo.buscar.mockResolvedValue(oculto);
  await c.caso.cambiarEstado({id:'11',permiso:'sede',sedeId:'2'},'m1','PUBLICADO');
  expect(c.repo.cambiarEstado).toHaveBeenCalledWith('m1','PUBLICADO','11');
  expect(oculto).toMatchObject({creadoEn:'2026-12-08T10:00:00Z',tardio:true});
});

it('CA-BP34c no permite al docente descargar un material ocultado por administración',async()=>{
  const c=preparar();c.repo.buscar.mockResolvedValue({...material(),estado:'OCULTO'});
  await expect(c.caso.obtenerArchivo(actor,'m1')).rejects.toThrow('no existe');
  expect(c.obtener).not.toHaveBeenCalled();
});

it('CA-BP34c busca por nombre de docente además del nombre del material',async()=>{
  const c=preparar();c.repo.listar.mockResolvedValue([material()]);
  c.usuarios.consultarPorId.mockResolvedValue({id:'10',nombre:'Docente Sintético'} as any);
  const filas=await c.caso.listar({id:'1',permiso:'general',sedeId:null},{cicloId:entrada.cicloId,q:'Docente Sintético'});
  expect(filas).toHaveLength(1);
  expect(c.repo.listar).toHaveBeenCalledWith(expect.not.objectContaining({q:'Docente Sintético'}));
});

it('CA-BP16 impide descargar el original de un material de otra sede',async()=>{
  const c=preparar(); c.repo.buscar.mockResolvedValue({...material(),sedeId:'3'});
  await expect(c.caso.obtenerArchivo({id:'11',permiso:'sede',sedeId:'2'},'m1')).rejects.toThrow('no existe');
  expect(c.obtener).not.toHaveBeenCalled();
});

it('CA-BP16 expone vista textual DOCX de mejor esfuerzo y conserva descarga del original',async()=>{
  const extractor={extraer:jest.fn(async()=> 'Texto sintético del documento')};
  const c=preparar(extractor);
  c.repo.buscar.mockResolvedValue({...material(),mime:'application/vnd.openxmlformats-officedocument.wordprocessingml.document'});
  await expect(c.caso.obtenerTextoDocx(actor,'m1')).resolves.toEqual({texto:'Texto sintético del documento',limitado:false});
  expect(c.obtener).toHaveBeenCalledWith('materiales-academicos/2/m1');
  expect(extractor.extraer).toHaveBeenCalled();
});

it('CA-BP16 el estudiante solo lista el ciclo matriculado y no puede leer versiones no vigentes',async()=>{
  const c=preparar(); c.usuarios.consultarCicloMatricula.mockResolvedValue(entrada.cicloId);
  const filas=await c.caso.listar({id:'20',permiso:'ninguno',sedeId:'2'},{cicloId:''});
  expect(c.repo.listar).toHaveBeenCalledWith(expect.objectContaining({rol:'postulante',estado:'PUBLICADO',sedeId:'2',cicloId:entrada.cicloId}));
  c.repo.buscar.mockResolvedValue({...material(),estado:'REEMPLAZADO'} as any);
  await expect(c.caso.obtenerArchivo({id:'20',permiso:'ninguno',sedeId:'2'},'m1')).rejects.toThrow('no existe');
  expect(filas).toEqual([]);
});

it('CA-BP17 busca seguimiento por datos de asignación sin convertirlo en búsqueda exclusiva por nombre de archivo',async()=>{
  const c=preparar();
  c.usuarios.listarDocentesPorCurso.mockResolvedValue(['10']);
  c.usuarios.consultarPorId.mockResolvedValue({id:'10',nombre:'Docente Sintético',correo:'docente@example.test',rol:'DOCENTE' as any,activo:true} as any);
  c.usuarios.listarSedesActivasDocente.mockResolvedValue([{id:'2',nombre:'Hana',tipoAsignacion:'TITULAR_TEORIA'}]);
  c.repo.listar.mockResolvedValue([material()]);
  const filas=await c.caso.seguimiento({id:'1',permiso:'sede',sedeId:'2'},{cicloId:entrada.cicloId,semana:1,q:'Docente Sintético'});
  expect(filas).toHaveLength(1);
  expect(c.repo.listar).toHaveBeenCalledWith(expect.not.objectContaining({q:'Docente Sintético'}));
});

it('CA-BP17 no muestra filas sin entregas cuando se aplica un rango de fechas',async()=>{
  const c=preparar();
  c.usuarios.listarDocentesPorCurso.mockResolvedValue(['10']);
  c.usuarios.consultarPorId.mockResolvedValue({id:'10',nombre:'Docente Sintético',correo:'docente@example.test',rol:'DOCENTE' as any,activo:true} as any);
  c.usuarios.listarSedesActivasDocente.mockResolvedValue([{id:'2',nombre:'Hana',tipoAsignacion:'TITULAR_TEORIA'}]);
  c.repo.listar.mockResolvedValue([]);
  const filas=await c.caso.seguimiento({id:'1',permiso:'sede',sedeId:'2'},{cicloId:entrada.cicloId,semana:1,desde:'2026-12-01'});
  expect(filas).toEqual([]);
});
