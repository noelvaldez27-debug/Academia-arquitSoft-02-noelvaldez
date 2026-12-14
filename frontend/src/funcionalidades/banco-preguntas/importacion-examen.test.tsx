import '@testing-library/jest-dom';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { usarSesion } from '../../app/sesion';
import { ImportacionExamen } from './importacion-examen';

jest.mock('../../app/sesion',()=>({usarSesion:jest.fn()}));
const solicitar=jest.fn();
const id='12345678-1234-1234-1234-123456789012';
const propuesta={id:'prop-1',numero:1,paginaInicio:1,estado:'PENDIENTE_VALIDACION',categoriaId:'razonamiento-verbal',orden:1,
  claveDetectada:'B',claveConfirmadaBorrador:null,contenido:{enunciado:'Pregunta de prueba',alternativas:{A:'a',B:'b',C:'c',D:'d',E:'e'},avisosExtraccion:['Revisa el original']}};
const detalle={id,simulacroId:'sim-1',sedeId:'3',estado:'PENDIENTE_REVISION',sha256:'a'.repeat(64),versionExtractor:'pdf-spatial-2',propuestas:[propuesta]};
function habilitar(valor:string){Object.defineProperty(globalThis,'__ENTREGAS_ADMINISTRATIVAS_PDF_HABILITADAS__',{configurable:true,value:valor});}
beforeEach(()=>{window.localStorage.clear();solicitar.mockReset();habilitar('true');jest.mocked(usarSesion).mockReturnValue({
  sesion:{id:'as-1',sedeId:'3',perfil:'sede',nombre:'AS',token:'token',cambioInicial:false,vence:Date.now()+60000},
  solicitar,salir:jest.fn(),completarCambio:jest.fn(),ingresar:jest.fn(),configurarSalida:jest.fn(),vencida:false,aviso:'',
} as never)});

it('mantiene el flujo deshabilitado si el opt-in no está activo',()=>{
  habilitar('false');render(<ImportacionExamen simulacroId="sim-1" soloLectura={false} publicado={false} borradorVacio/>);
  expect(screen.queryByText('Importar examen PDF')).not.toBeInTheDocument();expect(solicitar).not.toHaveBeenCalled();
});

it('AS puede cargar un PDF del borrador vacío y conserva la idempotencia del endpoint',async()=>{
  solicitar.mockImplementation(async(ruta:string,opts?:{method?:string;datos?:FormData})=>{
    if(opts?.method==='POST'&&ruta.endsWith('/importaciones-examen-pdf'))return{id,estado:'RECIBIDA',duplicada:false};
    if(ruta.endsWith('/'+id))return detalle;return undefined;
  });
  render(<ImportacionExamen simulacroId="sim-1" soloLectura={false} publicado={false} borradorVacio/>);
  fireEvent.change(screen.getByLabelText(/Examen integral PDF/),{target:{files:[new File(['%PDF-1.4'],'sintetico.pdf',{type:'application/pdf'})]}});
  fireEvent.click(screen.getByRole('button',{name:'Cargar examen'}));
  await screen.findByText(/PDF recibido/);
  await waitFor(()=>expect(solicitar).toHaveBeenCalledWith(expect.stringContaining('/importaciones-examen-pdf'),expect.objectContaining({method:'POST',headers:expect.objectContaining({'Idempotency-Key':expect.any(String)})})));
  expect(screen.getByText(id)).not.toBeVisible();
  fireEvent.click(screen.getByText('Detalles técnicos'));
  expect(await screen.findByText(/Estado: PENDIENTE_REVISION/)).toBeVisible();
  fireEvent.click(screen.getByText(/Razonamiento Verbal · cuota 6/).closest('summary')!);
  expect(await screen.findByText(/Clave detectada por el extractor:/)).toHaveTextContent('B');
  expect(screen.getAllByLabelText('Confirmar como correcta')[0]).not.toBeChecked();
  expect(screen.getByText(/Advertencias sin resolver/)).toBeVisible();
  expect(screen.getByRole('button',{name:'Incorporar las 100 preguntas RF50'})).toBeDisabled();
  expect(screen.getByText(/SHA-256/)).toBeVisible();
});

it('AG consulta en solo lectura y AS no puede cargar sobre un borrador no vacío',async()=>{
  window.localStorage.setItem('evalua-net:importacion-examen:sim-1',id);
  solicitar.mockResolvedValue(detalle);
  render(<ImportacionExamen simulacroId="sim-1" soloLectura publicado={false} borradorVacio={false}/>);
  expect(await screen.findByText(/Administrador General: consulta global de solo lectura/)).toBeVisible();
  expect(screen.queryByRole('button',{name:'Guardar revisión'})).not.toBeInTheDocument();
  expect(screen.queryByRole('button',{name:'Incorporar las 100 preguntas RF50'})).not.toBeInTheDocument();
  expect(solicitar.mock.calls.some(([,o])=>o?.method==='POST'||o?.method==='PUT')).toBe(false);
});

it('AS can discard an incorrect proposal and cancel a finished import to load another PDF',async()=>{
  window.confirm=jest.fn(()=>true);
  window.localStorage.setItem('evalua-net:importacion-examen:sim-1',id);
  let current=detalle;
  solicitar.mockImplementation(async(ruta:string,opts?:{method?:string;datos?:{propuestaIds?:string[]}})=>{
    if(opts?.method==='DELETE'&&ruta.endsWith('/propuestas')){current={...detalle,propuestas:[{...propuesta,estado:'RECHAZADA'}]};return{descartadas:1};}
    if(opts?.method==='DELETE'&&ruta.endsWith('/'+id))return{cancelada:true};
    if(ruta.endsWith('/'+id))return current;
    return undefined;
  });
  render(<ImportacionExamen simulacroId="sim-1" soloLectura={false} publicado={false} borradorVacio/>);
  await screen.findByText(/propuestas activas/i);
  fireEvent.click(screen.getByText(/Razonamiento Verbal · cuota 6/).closest('summary')!);
  fireEvent.click(screen.getByRole('button',{name:'Descartar propuesta'}));
  await waitFor(()=>expect(solicitar).toHaveBeenCalledWith(expect.stringContaining('/propuestas'),expect.objectContaining({method:'DELETE',datos:{propuestaIds:['prop-1']}})));
  fireEvent.click(screen.getByRole('button',{name:'Cancelar importación y cargar otro PDF'}));
  await waitFor(()=>expect(solicitar).toHaveBeenCalledWith(expect.stringContaining(`/importaciones-examen-pdf/${id}`),expect.objectContaining({method:'DELETE'})));
  expect(screen.getByLabelText(/Examen integral PDF/)).toBeInTheDocument();
});

it('muestra extracción incompleta y permite solicitar reprocesamiento sin volver a subir el original',async()=>{
  window.confirm=jest.fn(()=>true);
  window.localStorage.setItem('evalua-net:importacion-examen:sim-1',id);
  solicitar.mockImplementation(async(ruta:string,opts?:{method?:string})=>{
    if(opts?.method==='POST'&&ruta.endsWith('/reprocesar'))return{generacion:2,estado:'RECIBIDA'};
    if(ruta.endsWith('/'+id))return detalle;
    return undefined;
  });
  render(<ImportacionExamen simulacroId="sim-1" soloLectura={false} publicado={false} borradorVacio/>);
  expect(await screen.findByText(/La extracción terminó incompleta/)).toBeVisible();
  expect(screen.getByText(/no se detectaron propuestas para los números|El OCR no identificó como encabezado los números/i)).toBeVisible();
  fireEvent.click(screen.getByRole('button',{name:'Reprocesar PDF original'}));
  await screen.findByText(/Reprocesamiento 2 iniciado/);
  expect(solicitar).toHaveBeenCalledWith(expect.stringContaining(`/importaciones-examen-pdf/${id}/reprocesar`),expect.objectContaining({method:'POST'}));
});
