import '@testing-library/jest-dom';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { usarSesion } from '../../app/sesion';
import { MaterialesAcademicos } from './materiales';

jest.mock('../../app/sesion',()=>({usarSesion:jest.fn()}));
const solicitar=jest.fn();
const ciclo={id:'11111111-1111-4111-8111-111111111111',nombre:'Ciclo Sintético',iniciaEl:'2026-12-07',terminaEl:'2026-12-12',cerradoEn:null};
function perfil(perfil:'docente'|'postulante'|'sede'|'general'='docente'){
  jest.mocked(usarSesion).mockReturnValue({solicitar,sesion:{id:perfil==='docente'?'20':'10',nombre:'Cuenta sintética',perfil,sedeId:perfil==='general'?null:'2',token:'token',vence:Date.now()+60000,cambioInicial:false},salir:jest.fn(),vencida:false,aviso:'',ingresar:jest.fn(),completarCambio:jest.fn(),configurarSalida:jest.fn()});
}
beforeEach(()=>{
  solicitar.mockReset();perfil();Reflect.deleteProperty(globalThis,'__DEMO_ACADEMICO_HABILITADO__');
  solicitar.mockImplementation(async(ruta:string,opciones?:{method?:string})=>{
    if(ruta.endsWith('/planificacion/ciclos'))return[ciclo];
    if(ruta==='/api/usuarios/sedes')return[{id:'2',nombre:'Hana'}];
    if(ruta==='/api/banco-preguntas/materiales/sede-asignada')return{id:'2',nombre:'Hana'};
    if(ruta==='/api/banco-preguntas/cursos?pagina=1&limite=100')return{datos:[{id:'algebra',nombre:'Álgebra'},{id:'aritmetica',nombre:'Aritmética'}]};
    if(ruta==='/api/usuarios/docentes/mis-sedes')return[{id:'2',nombre:'Hana',tipoAsignacion:'TITULAR_TEORIA'}];
    if(ruta==='/api/banco-preguntas/mi-curso')return{id:'algebra',nombre:'Álgebra'};
    if(ruta.startsWith('/api/banco-preguntas/planificacion?'))return[{id:'tema-1',cursoId:'algebra',tema:'Funciones',versionTema:2,semana:1,fechaLimite:'2026-12-10T15:00:00Z'}];
    if(ruta.includes('/materiales')&&opciones?.method==='POST')return{id:'material-1'};
    return[];
  });
});

it('mantiene la carga administrativa DEMO oculta por defecto y usa tema planificado y sede de sesión al habilitarla',async()=>{
  perfil('sede');
  const user=userEvent.setup();const vista=render(<MaterialesAcademicos/>);
  expect(await screen.findByText('Gestiona los materiales académicos y supervisa las entregas de tu sede.')).toBeVisible();
  expect(screen.queryByText('Carga administrativa de material DEMO')).not.toBeInTheDocument();
  vista.unmount();
  Reflect.set(globalThis,'__DEMO_ACADEMICO_HABILITADO__','true');
  solicitar.mockImplementation(async(ruta:string,opciones?:{method?:string})=>{
    if(ruta.endsWith('/planificacion/ciclos'))return[ciclo];
    if(ruta==='/api/banco-preguntas/materiales/sede-asignada')return{id:'2',nombre:'Hana'};
    if(ruta==='/api/banco-preguntas/cursos?pagina=1&limite=100')return{datos:[{id:'aritmetica',nombre:'Aritmética'}]};
    if(ruta.includes('/planificacion?')&&ruta.includes('cursoId=aritmetica'))return[{id:'tema-central',cursoId:'aritmetica',tema:'Conjuntos',versionTema:3,semana:1}];
    if(ruta==='/api/banco-preguntas/materiales/demostracion'&&opciones?.method==='POST')return{id:'demo-material'};
    return[];
  });
  render(<MaterialesAcademicos/>);
  await user.selectOptions(await screen.findByLabelText('Curso para material DEMO'),'aritmetica');
  await user.selectOptions(await screen.findByLabelText('Tema planificado'),'tema-central');
  await user.upload(screen.getByLabelText('PDF de demostración'),new File(['%PDF-1.7'],'aritmetica.pdf',{type:'application/pdf'}));
  await user.click(screen.getByRole('button',{name:'Subir PDF DEMO y procesar'}));
  await waitFor(()=>expect(solicitar).toHaveBeenCalledWith('/api/banco-preguntas/materiales/demostracion',expect.objectContaining({method:'POST'})));
  const solicitud=solicitar.mock.calls.find(([ruta,opciones])=>ruta==='/api/banco-preguntas/materiales/demostracion'&&opciones?.method==='POST');
  expect(solicitud?.[1]?.datos).toBeInstanceOf(FormData);
  expect((solicitud?.[1]?.datos as FormData).get('temaId')).toBe('tema-central');
  expect((solicitud?.[1]?.datos as FormData).get('sedeId')).toBeNull();
  expect(await screen.findByText(/PDF de demostración recibido/)).toBeVisible();
});

it('CA-BP16 permite publicar un material del curso y tema vigentes con metadatos del vínculo',async()=>{
  const user=userEvent.setup();render(<MaterialesAcademicos/>);
  await user.selectOptions(await screen.findByLabelText('Sede'), '2');
  await user.selectOptions(screen.getByLabelText('Semana'), '1');
  await user.selectOptions(await screen.findByLabelText('Tema y versión'), 'tema-1');
  expect(await screen.findByText(/Fecha límite de entrega: 10 de diciembre de 2026/)).toBeVisible();
  const archivo=new File(['%PDF-1.7 sintético'],'guia.pdf',{type:'application/pdf'});
  await user.upload(screen.getByLabelText('Archivo PDF, DOCX, JPG o PNG'),archivo);
  await user.click(screen.getByRole('button',{name:'Publicar material'}));
  await waitFor(()=>expect(solicitar).toHaveBeenCalledWith('/api/banco-preguntas/materiales',expect.objectContaining({method:'POST'})));
  const solicitud=solicitar.mock.calls.find(([ruta,opciones])=>ruta==='/api/banco-preguntas/materiales'&&opciones?.method==='POST');
  expect(solicitud?.[1]?.datos).toBeInstanceOf(FormData);
  expect(await screen.findByText('Material publicado para estudio.')).toBeVisible();
  expect(screen.getByLabelText('Archivo PDF, DOCX, JPG o PNG')).toHaveValue('');
});

it('CA-BP21 limita la consulta del estudiante a materiales y no presenta controles de carga',async()=>{
  perfil('postulante');render(<MaterialesAcademicos/>);
  expect(await screen.findByText('Consulta los materiales de estudio de tu sede y ciclo académico.')).toBeVisible();
  expect(screen.queryByRole('button',{name:'Publicar material'})).not.toBeInTheDocument();
  expect(solicitar.mock.calls.some(([ruta])=>String(ruta).startsWith('/api/banco-preguntas/materiales?'))).toBe(true);
  expect(screen.getByLabelText('Semana')).toBeVisible();
  expect(screen.getByLabelText('Curso')).toBeVisible();
});

it('CA-BP21 aplica filtros de semana y curso a la consulta del estudiante',async()=>{
  perfil('postulante');
  const user=userEvent.setup();render(<MaterialesAcademicos/>);
  await user.selectOptions(await screen.findByLabelText('Semana'),'3');
  await user.selectOptions(screen.getByLabelText('Curso'),'algebra');
  await waitFor(()=>expect(solicitar).toHaveBeenCalledWith(expect.stringContaining('semana=3&cursoId=algebra'),expect.anything()));
});

it.each([
  ['sede','Gestiona los materiales académicos y supervisa las entregas de tu sede.'],
  ['general','Supervisa los materiales académicos y las entregas de todas las sedes.'],
] as const)('CA-BP17 presenta el alcance del administrador %s aunque no existan materiales',async(rol,descripcion)=>{
  perfil(rol);render(<MaterialesAcademicos/>);
  expect(await screen.findByText(descripcion)).toBeVisible();
  if(rol==='sede')expect(await screen.findByText('Sede asignada: Hana')).toBeVisible();
});

it('CA-BP21 agrupa los materiales visibles del estudiante por semana y curso',async()=>{
  perfil('postulante');
  solicitar.mockImplementation(async(ruta:string)=>ruta.startsWith('/api/banco-preguntas/materiales?')?[{
    id:'m1',materialLogicoId:'ml1',version:1,versionAnteriorId:null,docenteId:'20',docenteNombre:'Docente sintético',sedeId:'2',sedeNombre:'Hana',
    tipoAsignacion:'TITULAR_TEORIA',cursoId:'algebra',cursoNombre:'Álgebra',cicloId:ciclo.id,cicloNombre:ciclo.nombre,semana:3,temaId:'t1',tema:'Funciones',versionTema:1,
    nombreArchivo:'guia.pdf',mime:'application/pdf',bytes:20,estado:'PUBLICADO',tardio:false,creadoEn:'2026-12-09T10:00:00Z',
  }]:[]);
  render(<MaterialesAcademicos/>);
  expect(await screen.findByRole('heading',{name:'Semana 3 · Álgebra'})).toBeVisible();
  expect(screen.getByText('guia.pdf')).toBeVisible();
});

it('CA-BP17 pagina el seguimiento administrativo y muestra el total bajo la tabla',async()=>{
  perfil('sede');
  solicitar.mockImplementation(async(ruta:string)=>{
    if(ruta.endsWith('/planificacion/ciclos'))return[ciclo];
    if(ruta==='/api/banco-preguntas/materiales/sede-asignada')return{id:'2',nombre:'Hana'};
    if(ruta==='/api/banco-preguntas/cursos?pagina=1&limite=100')return{datos:[]};
    if(ruta.includes('/materiales/seguimiento'))return Array.from({length:16},(_,i)=>({
      docenteId:String(i+1),docenteNombre:`Docente ${i+1}`,cursoId:'algebra',cursoNombre:'Álgebra',sedeId:'2',sedeNombre:'Hana',
      tipoAsignacion:'TITULAR_TEORIA',semana:1,estado:'PUBLICADO',tardio:false,creadoEn:'2026-12-09T10:00:00Z',cantidadMateriales:1,
    }));
    return[];
  });
  const user=userEvent.setup();render(<MaterialesAcademicos vista="seguimiento"/>);
  expect(await screen.findByText('16 registros · Página 1 de 2')).toBeVisible();
  expect(screen.getAllByText('A tiempo')).toHaveLength(15);
  await user.click(screen.getByRole('button',{name:'Siguiente'}));
  expect(await screen.findByText('Docente 16')).toBeVisible();
});

it('CA-BP16 confirma el ocultamiento de AS mediante el endpoint protegido de su sede',async()=>{
  perfil('sede');
  solicitar.mockImplementation(async(ruta:string)=>{
    if(ruta.endsWith('/planificacion/ciclos'))return[ciclo];
    if(ruta==='/api/banco-preguntas/cursos?pagina=1&limite=100')return{datos:[]};
    if(ruta.includes('/materiales')&&ruta.endsWith('/ocultar'))return{id:'m1',estado:'OCULTO'};
    if(ruta.includes('/materiales?'))return[{
      id:'m1',materialLogicoId:'ml1',version:1,versionAnteriorId:null,docenteId:'20',docenteNombre:'Docente sintético',sedeId:'2',sedeNombre:'Hana',
      tipoAsignacion:'TITULAR_TEORIA',cursoId:'algebra',cursoNombre:'Álgebra',cicloId:ciclo.id,cicloNombre:ciclo.nombre,semana:3,temaId:'t1',tema:'Funciones',versionTema:1,
      nombreArchivo:'guia.pdf',mime:'application/pdf',bytes:20,estado:'PUBLICADO',tardio:false,creadoEn:'2026-12-09T10:00:00Z',
    }];
    return[];
  });
  const user=userEvent.setup();render(<MaterialesAcademicos/>);
  await user.click(await screen.findByRole('button',{name:'Ocultar'}));
  await user.click(screen.getByRole('button',{name:'Confirmar'}));
  await waitFor(()=>expect(solicitar).toHaveBeenCalledWith('/api/banco-preguntas/materiales/m1/ocultar',expect.objectContaining({method:'POST'})));
});

it('CA-BP34c muestra material oculto al docente sin permitir reemplazarlo o eliminarlo',async()=>{
  perfil('docente');
  solicitar.mockImplementation(async(ruta:string)=>{
    if(ruta.endsWith('/planificacion/ciclos'))return[ciclo];
    if(ruta==='/api/usuarios/docentes/mis-sedes')return[{id:'2',nombre:'Hana',tipoAsignacion:'TITULAR_TEORIA'}];
    if(ruta==='/api/banco-preguntas/mi-curso')return{id:'algebra',nombre:'Álgebra'};
    if(ruta.includes('/materiales?'))return[{id:'m1',materialLogicoId:'ml1',version:1,versionAnteriorId:null,docenteId:'20',docenteNombre:'Docente sintético',sedeId:'2',sedeNombre:'Hana',tipoAsignacion:'TITULAR_TEORIA',cursoId:'algebra',cursoNombre:'Álgebra',cicloId:ciclo.id,cicloNombre:ciclo.nombre,semana:1,temaId:'t1',tema:'Funciones',versionTema:1,nombreArchivo:'guia.pdf',mime:'application/pdf',bytes:20,estado:'OCULTO',tardio:false,creadoEn:'2026-12-09T10:00:00Z'}];
    return[];
  });
  render(<MaterialesAcademicos/>);
  expect(await screen.findByText('OCULTO')).toBeVisible();
  expect(screen.queryByRole('button',{name:'Eliminar'})).not.toBeInTheDocument();
  expect(screen.queryByRole('button',{name:'Ver'})).not.toBeInTheDocument();
  expect(screen.queryByRole('button',{name:'Descargar'})).not.toBeInTheDocument();
  expect(screen.queryByLabelText('Reemplazar guia.pdf')).not.toBeInTheDocument();
  expect(screen.queryByText('Historial de materiales')).not.toBeInTheDocument();
});

it('CA-BP16 muestra solo versiones vigentes y permite al docente propietario reemplazar o retirar con confirmación',async()=>{
  perfil('docente');
  const material=(id:string,nombre:string,estado:string)=>({id,materialLogicoId:'ml1',version:1,versionAnteriorId:null,docenteId:'20',docenteNombre:'Docente sintético',sedeId:'2',sedeNombre:'Hana',tipoAsignacion:'TITULAR_TEORIA',cursoId:'algebra',cursoNombre:'Álgebra',cicloId:ciclo.id,cicloNombre:ciclo.nombre,semana:1,temaId:'t1',tema:'Funciones',versionTema:1,nombreArchivo:nombre,mime:'application/pdf',bytes:20,estado,tardio:false,creadoEn:'2026-12-09T10:00:00Z'});
  const vigentes=[material('actual','guia-actual.pdf','PUBLICADO')];
  solicitar.mockImplementation(async(ruta:string,opciones?:{method?:string})=>{
    if(ruta.endsWith('/planificacion/ciclos'))return[ciclo];
    if(ruta==='/api/usuarios/docentes/mis-sedes')return[{id:'2',nombre:'Hana',tipoAsignacion:'TITULAR_TEORIA'}];
    if(ruta==='/api/banco-preguntas/mi-curso')return{id:'algebra',nombre:'Álgebra'};
    if(ruta.startsWith('/api/banco-preguntas/materiales?'))return[
      ...vigentes,material('anterior','guia-anterior.pdf','REEMPLAZADO'),material('retirado','guia-retirada.pdf','RETIRADO'),
    ];
    if(ruta==='/api/banco-preguntas/materiales/actual/reemplazo'&&opciones?.method==='POST')return material('nueva','guia-nueva.pdf','PUBLICADO');
    if(ruta==='/api/banco-preguntas/materiales/actual'&&opciones?.method==='DELETE')return{id:'actual',estado:'RETIRADO',preguntasAfectadas:[]};
    return[];
  });
  const user=userEvent.setup();
  render(<MaterialesAcademicos/>);
  await user.selectOptions(await screen.findByLabelText('Ciclo académico'),ciclo.id);

  expect(await screen.findByText('guia-actual.pdf')).toBeVisible();
  expect(screen.queryByText('guia-anterior.pdf')).not.toBeInTheDocument();
  expect(screen.queryByText('guia-retirada.pdf')).not.toBeInTheDocument();
  const archivoReemplazo=screen.getByLabelText('Reemplazar guia-actual.pdf');
  await user.upload(archivoReemplazo,new File(['%PDF-1.7 nuevo'],'guia-nueva.pdf',{type:'application/pdf'}));
  await waitFor(()=>expect(solicitar).toHaveBeenCalledWith('/api/banco-preguntas/materiales/actual/reemplazo',expect.objectContaining({method:'POST'})));

  await user.click(await screen.findByRole('button',{name:'Eliminar'}));
  expect(await screen.findByText(/El material dejará de aparecer como vigente/)).toBeVisible();
  expect(solicitar).not.toHaveBeenCalledWith('/api/banco-preguntas/materiales/actual',expect.objectContaining({method:'DELETE'}));
  await user.click(screen.getByRole('button',{name:'Confirmar'}));
  await waitFor(()=>expect(solicitar).toHaveBeenCalledWith('/api/banco-preguntas/materiales/actual',expect.objectContaining({method:'DELETE'})));
});

it('CA-BP34c confirma y solicita volver a publicar el material oculto dentro del alcance AS',async()=>{
  perfil('sede');
  solicitar.mockImplementation(async(ruta:string,opciones?:{method?:string})=>{
    if(ruta.endsWith('/planificacion/ciclos'))return[ciclo];
    if(ruta==='/api/banco-preguntas/cursos?pagina=1&limite=100')return{datos:[]};
    if(ruta.endsWith('/publicar'))return{id:'m1',estado:'PUBLICADO'};
    if(ruta.includes('/materiales?'))return[{id:'m1',materialLogicoId:'ml1',version:1,versionAnteriorId:null,docenteId:'20',docenteNombre:'Docente sintético',sedeId:'2',sedeNombre:'Hana',tipoAsignacion:'TITULAR_TEORIA',cursoId:'algebra',cursoNombre:'Álgebra',cicloId:ciclo.id,cicloNombre:ciclo.nombre,semana:1,temaId:'t1',tema:'Funciones',versionTema:1,nombreArchivo:'guia.pdf',mime:'application/pdf',bytes:20,estado:'OCULTO',tardio:true,creadoEn:'2026-12-08T10:00:00Z'}];
    return[];
  });
  const user=userEvent.setup();render(<MaterialesAcademicos/>);
  await user.click(await screen.findByRole('button',{name:'Volver a publicar'}));
  expect(await screen.findByText(/se conservará la fecha original/)).toBeVisible();
  await user.click(screen.getByRole('button',{name:'Confirmar'}));
  await waitFor(()=>expect(solicitar).toHaveBeenCalledWith('/api/banco-preguntas/materiales/m1/publicar',expect.objectContaining({method:'POST'})));
});

it('CA-BP18 muestra el estado de extracción a administración y permite reintentar errores',async()=>{
  perfil('sede');
  solicitar.mockImplementation(async(ruta:string,opciones?:{method?:string})=>{
    if(ruta.endsWith('/planificacion/ciclos'))return[ciclo];
    if(ruta==='/api/banco-preguntas/materiales/sede-asignada')return{id:'2',nombre:'Hana'};
    if(ruta.startsWith('/api/banco-preguntas/materiales/extracciones'))return[{id:'material-1',sedeId:'2',sedeNombre:'Hana',cicloId:ciclo.id,semana:1,cursoId:'algebra',cursoNombre:'Álgebra',tema:'Funciones',docenteNombre:'Docente Sintético',tipoAsignacion:'TITULAR_TEORIA',nombreArchivo:'guia.pdf',estadoExtraccion:'ERROR',motivoExtraccion:'No se pudo extraer el material.',intentosExtraccion:4,cantidadCandidatas:0,creadoEn:'2026-12-09'}];
    if(ruta.endsWith('/material-1/extraccion'))return{material:{nombreArchivo:'guia.pdf',cursoNombre:'Álgebra',tema:'Funciones',semana:1,estadoExtraccion:'ERROR'},candidatas:[]};
    if(ruta.endsWith('/material-1/extraccion/reintentar')&&opciones?.method==='POST')return{id:'material-1',estado:'PENDIENTE'};
    return[];
  });
  const user=userEvent.setup();render(<MaterialesAcademicos/>);
  expect(await screen.findByRole('heading',{name:'Extracción de materiales'})).toBeVisible();
  const fila=await screen.findByRole('row',{name:/guia\.pdf/});expect(within(fila).getByText('ERROR')).toBeVisible();
  expect(screen.getByText('0',{exact:true})).toBeVisible();
  await user.click(screen.getByRole('button',{name:'Ver detalle'}));
  expect(await screen.findByText('No se identificaron preguntas con estructura suficiente. El archivo original se conserva.')).toBeVisible();
  await user.click(screen.getByRole('button',{name:'Reintentar'}));
  await waitFor(()=>expect(solicitar).toHaveBeenCalledWith('/api/banco-preguntas/materiales/material-1/extraccion/reintentar',expect.objectContaining({method:'POST'})));
});

it('CA-BP22 muestra alternativas, clave pendiente, referencia visual y acción de reproceso solo a administración',async()=>{
  perfil('general');
  solicitar.mockImplementation(async(ruta:string,opciones?:{method?:string})=>{
    if(ruta.endsWith('/planificacion/ciclos'))return[ciclo];
    if(ruta.startsWith('/api/banco-preguntas/materiales/extracciones'))return[{id:'material-1',sedeId:'2',sedeNombre:'Hana',cicloId:ciclo.id,semana:2,cursoId:'algebra',cursoNombre:'Álgebra',tema:'Conjuntos',docenteNombre:'Docente sintético',tipoAsignacion:'TITULAR_TEORIA',nombreArchivo:'conjuntos.pdf',mime:'application/pdf',estadoExtraccion:'CON_OBSERVACIONES',motivoExtraccion:'Asociación visual pendiente.',intentosExtraccion:1,cantidadCandidatas:1,creadoEn:'2026-12-09'}];
    if(ruta.endsWith('/material-1/extraccion'))return{material:{id:'material-1',nombreArchivo:'conjuntos.pdf',mime:'application/pdf',cursoNombre:'Álgebra',tema:'Conjuntos',semana:2,estadoExtraccion:'CON_OBSERVACIONES'},candidatas:[{id:'p1',numero:11,pagina:4,estado:'AMBIGUA',claveDetectada:'B',claveExplicita:true,observaciones:['Confirma el gráfico con el original.'],contenido:{enunciado:'¿Qué muestra el diagrama?',alternativas:{A:'Uno',B:'Dos',C:'Tres',D:'Cuatro',E:'Cinco'},visuales:{enunciado:[{tipo:'pagina-original',pagina:4,compartida:true}]}}}]};
    if(ruta.endsWith('/material-1/extraccion/reintentar')&&opciones?.method==='POST')return{id:'material-1',estado:'PENDIENTE'};
    return[];
  });
  const user=userEvent.setup();render(<MaterialesAcademicos/>);
  const fila=await screen.findByRole('row',{name:/conjuntos\.pdf/});
  await user.click(within(fila).getByRole('button',{name:'Ver detalle'}));
  expect(await screen.findByText('Clave detectada: B (pendiente de validación).')).toBeVisible();
  expect(screen.getByText('Uno')).toBeVisible();expect(screen.getByText('Cinco')).toBeVisible();
  expect(screen.getByText(/Referencia compartida a página 4/)).toBeVisible();
  expect(screen.getByRole('button',{name:'Ver página 4 del original'})).toBeVisible();
  expect(screen.getByRole('button',{name:'Consultar documento original'})).toBeVisible();
  await user.click(within(fila).getByRole('button',{name:'Reprocesar'}));
  await waitFor(()=>expect(solicitar).toHaveBeenCalledWith('/api/banco-preguntas/materiales/material-1/extraccion/reintentar',expect.objectContaining({method:'POST'})));
});

it('Banco 53 permite que AS confirme explícitamente la clave y muestra la promoción idempotente',async()=>{
  perfil('sede');let incorporada=false;
  const candidata={id:'cand-1',numero:3,pagina:2,estado:'COMPLETA',claveDetectada:'B',claveExplicita:true,observaciones:[],contenido:{enunciado:'Pregunta sintética completa',alternativas:{A:'uno',B:'dos',C:'tres',D:'cuatro',E:'cinco'},visuales:{}}};
  solicitar.mockImplementation(async(ruta:string,opciones?:{method?:string;datos?:unknown})=>{
    if(ruta.endsWith('/planificacion/ciclos'))return[ciclo];
    if(ruta==='/api/banco-preguntas/materiales/sede-asignada')return{id:'2',nombre:'Hana'};
    if(ruta==='/api/banco-preguntas/cursos?pagina=1&limite=100')return{datos:[]};
    if(ruta.startsWith('/api/banco-preguntas/materiales/extracciones'))return[{id:'material-1',sedeId:'2',sedeNombre:'Hana',cicloId:ciclo.id,semana:2,cursoId:'algebra',cursoNombre:'Álgebra',tema:'Conjuntos',docenteNombre:'Docente sintético',tipoAsignacion:'TITULAR_TEORIA',nombreArchivo:'conjuntos.pdf',mime:'application/pdf',estadoExtraccion:'PROCESADO',motivoExtraccion:null,intentosExtraccion:1,cantidadCandidatas:1,creadoEn:'2026-12-12'}];
    if(ruta.endsWith('/material-1/extraccion'))return{material:{id:'material-1',nombreArchivo:'conjuntos.pdf',mime:'application/pdf',cursoNombre:'Álgebra',tema:'Conjuntos',semana:2,estadoExtraccion:'PROCESADO'},candidatas:[{...candidata,incorporada}]};
    if(ruta.endsWith('/cand-1/incorporar')&&opciones?.method==='POST'){expect(opciones.datos).toEqual({claveConfirmada:'C'});incorporada=true;return{duplicada:false};}
    return[];
  });
  const user=userEvent.setup();render(<MaterialesAcademicos/>);
  const fila=await screen.findByRole('row',{name:/conjuntos\.pdf/});await user.click(within(fila).getByRole('button',{name:'Ver detalle'}));
  expect(await screen.findByText('Clave detectada: B (pendiente de validación).')).toBeVisible();
  const boton=await screen.findByRole('button',{name:'Confirmar clave e incorporar'});expect(boton).toBeDisabled();
  await user.selectOptions(screen.getByLabelText('Confirma la clave correcta'),'C');expect(boton).toBeEnabled();await user.click(boton);
  expect(await screen.findByText('Pregunta incorporada al banco con procedencia y clave confirmada.')).toBeVisible();
  expect(await screen.findByText('Ya incorporada al banco; no se volverá a crear.')).toBeVisible();
  expect(solicitar).toHaveBeenCalledWith('/api/banco-preguntas/materiales/material-1/extraccion/candidatas/cand-1/incorporar',expect.objectContaining({method:'POST',datos:{claveConfirmada:'C'}}));
});

it('Banco 53 mantiene la revisión de candidatas global en modo lectura',async()=>{
  perfil('general');
  solicitar.mockImplementation(async(ruta:string)=>{
    if(ruta.endsWith('/planificacion/ciclos'))return[ciclo];if(ruta==='/api/usuarios/sedes')return[{id:'2',nombre:'Hana'}];
    if(ruta==='/api/banco-preguntas/cursos?pagina=1&limite=100')return{datos:[]};
    if(ruta.startsWith('/api/banco-preguntas/materiales/extracciones'))return[{id:'material-1',sedeId:'2',sedeNombre:'Hana',cicloId:ciclo.id,semana:2,cursoId:'algebra',cursoNombre:'Álgebra',tema:'Conjuntos',docenteNombre:'Docente',tipoAsignacion:'TITULAR_TEORIA',nombreArchivo:'conjuntos.pdf',estadoExtraccion:'PROCESADO',cantidadCandidatas:1,creadoEn:'2026-12-12'}];
    if(ruta.endsWith('/material-1/extraccion'))return{material:{nombreArchivo:'conjuntos.pdf',cursoNombre:'Álgebra',tema:'Conjuntos',semana:2,estadoExtraccion:'PROCESADO'},candidatas:[{id:'cand-1',numero:3,pagina:2,estado:'COMPLETA',claveDetectada:'B',claveExplicita:true,observaciones:[],incorporada:false,contenido:{enunciado:'Candidata global',alternativas:{A:'a',B:'b',C:'c',D:'d',E:'e'},visuales:{}}}]};
    return[];
  });
  const user=userEvent.setup();render(<MaterialesAcademicos/>);const fila=await screen.findByRole('row',{name:/conjuntos\.pdf/});await user.click(within(fila).getByRole('button',{name:'Ver detalle'}));
  expect(await screen.findByText('El administrador general puede revisar la candidata, pero no incorporarla.')).toBeVisible();
  expect(screen.queryByRole('button',{name:'Confirmar clave e incorporar'})).not.toBeInTheDocument();
  expect(solicitar.mock.calls.some(([,opciones])=>opciones?.method==='POST')).toBe(false);
});

it('CA-BP18 no muestra supervisión de extracción a estudiantes ni docentes',async()=>{
  for(const rol of ['postulante','docente'] as const){
    perfil(rol);const {unmount}=render(<MaterialesAcademicos/>);
    await waitFor(()=>expect(solicitar).toHaveBeenCalled());
    expect(screen.queryByRole('heading',{name:'Extracción de materiales'})).not.toBeInTheDocument();
    expect(solicitar.mock.calls.some(([ruta])=>String(ruta).includes('/materiales/extracciones'))).toBe(false);
    unmount();solicitar.mockClear();
  }
});
