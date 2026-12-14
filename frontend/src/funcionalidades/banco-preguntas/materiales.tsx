import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { usarSesion } from '../../app/sesion';
import { Boton, Campo, Estado, EtiquetaEstado, Ventana } from '../../compartido/controles';
import { Selector } from '../usuarios/gestion';
import { descargar } from '../../compartido/descargar';

declare const __DEMO_ACADEMICO_HABILITADO__: string;
const demoAcademicoHabilitado = () => typeof __DEMO_ACADEMICO_HABILITADO__ !== 'undefined'
  && __DEMO_ACADEMICO_HABILITADO__ === 'true';

const base='/api/banco-preguntas';
type Ciclo={id:string;nombre:string;cerradoEn:string|null};
type Opcion={id:string;nombre:string};
type Sede=Opcion&{tipoAsignacion?:string};
type Tema={id:string;cursoId:string;tema:string;version:number;semana:number};
type Material={id:string;materialLogicoId:string;version:number;versionAnteriorId:string|null;docenteId:string;docenteNombre:string;sedeId:string;sedeNombre:string;tipoAsignacion:string;cursoId:string;cursoNombre:string;cicloId:string;cicloNombre:string;semana:number;temaId:string;tema:string;versionTema:number;nombreArchivo:string;mime:string;bytes:number;estado:string;tardio:boolean;creadoEn:string};
type Seguimiento={docenteId:string;docenteNombre:string;cursoId:string;cursoNombre:string;sedeId:string;sedeNombre:string;tipoAsignacion:string;semana:number|null;estado:string;cumplimiento?:'PENDIENTE'|'A_TIEMPO'|'TARDIA';tardio:boolean;creadoEn:string|null;cantidadMateriales:number};
type Extraccion={id:string;sedeId:string;sedeNombre?:string;cicloId:string;semana:number;cursoId:string;cursoNombre:string;tema:string;docenteNombre:string;tipoAsignacion:string;nombreArchivo:string;mime?:string;estadoExtraccion:string;motivoExtraccion:string|null;intentosExtraccion:number;cantidadCandidatas:number;creadoEn:string;versionExtractor?:string;procesadoExitosamenteEn?:string|null};
type DetalleExtraccion={material:Extraccion;candidatas:{id:string;numero:number;pagina:number|null;estado:string;claveDetectada:string|null;claveExplicita:boolean;observaciones:string[];incorporada?:boolean;contenido:{enunciado?:string;alternativas?:Record<string,string>;visuales?:Record<string,unknown[]>}}[]};
type Filtros={cicloId:string;sedeId:string;semana:string;cursoId:string;tipo:string;estado:string;q:string;desde:string;hasta:string};
const nombreTipo=(tipo:string)=>tipo==='TITULAR_TEORIA'?'Titular de teoría':'Reforzamiento';
const nombreError=(e:unknown)=>e instanceof Error?e.message:'No se pudo completar la operación.';
const fecha=(v:string)=>new Intl.DateTimeFormat('es-PE',{dateStyle:'short',timeStyle:'short'}).format(new Date(v));
const fechaLimite=(v:string)=>new Intl.DateTimeFormat('es-PE',{dateStyle:'long',timeStyle:'short',timeZone:'America/Lima'}).format(new Date(v));

export function MaterialesAcademicos({vista='principal'}:{vista?:'principal'|'seguimiento'}) {
  const {sesion,solicitar}=usarSesion();
  const perfil=sesion?.perfil??'postulante';
  const docente=perfil==='docente', estudiante=perfil==='postulante', sede=perfil==='sede', general=perfil==='general';
  const puedeSubir=docente;
  const [ciclos,setCiclos]=useState<Ciclo[]>([]),[sedes,setSedes]=useState<Sede[]>([]),[cursos,setCursos]=useState<Opcion[]>([]);
  const [sedeAsignada,setSedeAsignada]=useState<Opcion>();
  const [cursoDemoId,setCursoDemoId]=useState(''),[semanaDemo,setSemanaDemo]=useState('1'),[temasDemo,setTemasDemo]=useState<Tema[]>([]);
  const [temaDemoId,setTemaDemoId]=useState(''),[archivoDemo,setArchivoDemo]=useState<File>(),[subiendoDemo,setSubiendoDemo]=useState(false);
  const [cursoDocente,setCursoDocente]=useState<Opcion>(),[temas,setTemas]=useState<Tema[]>([]);
  const [limiteEntrega,setLimiteEntrega]=useState<string|null>(null);
  const [f,setF]=useState<Filtros>({cicloId:'',sedeId:sesion?.sedeId??'',semana:'',cursoId:'',tipo:'',estado:'',q:'',desde:'',hasta:''});
  const [filas,setFilas]=useState<Material[]>([]),[revision,cambiarRevision]=useState(0),[cargando,setCargando]=useState(false);
  const [seguimiento,setSeguimiento]=useState<Seguimiento[]>([]);
  const [extracciones,setExtracciones]=useState<Extraccion[]>([]),[detalleExtraccion,setDetalleExtraccion]=useState<DetalleExtraccion>(),[estadoExtraccion,setEstadoExtraccion]=useState(''),[cargandoExtracciones,setCargandoExtracciones]=useState(false);
  const [clavesConfirmadas,setClavesConfirmadas]=useState<Record<string,string>>({}),[promocionando,setPromocionando]=useState<string>(),[erroresPromocion,setErroresPromocion]=useState<Record<string,string>>({});
  const [error,setError]=useState(''),[aviso,setAviso]=useState(''),[archivo,setArchivo]=useState<File>(),[temaId,setTemaId]=useState(''),[ocupado,setOcupado]=useState(false);
  const [pagina,setPagina]=useState(1),[tamanio,setTamanio]=useState(15),[modal,setModal]=useState<{id:string;accion:'OCULTO'|'RETIRADO'|'PUBLICADO'}>(),[vistaArchivo,setVistaArchivo]=useState<{url:string;mime:string;nombre:string}>(),[vistaTexto,setVistaTexto]=useState<{nombre:string;texto:string;limitado:boolean}>();
  const archivoInput=useRef<HTMLInputElement>(null);
  useEffect(()=>{
    const cargas:Promise<unknown>[]=[];
    if(estudiante){
      cargas.push(solicitar<{datos:Opcion[]}>(base+'/cursos?pagina=1&limite=100').then(x=>setCursos(x.datos??[])));
      void Promise.all(cargas).catch(e=>setError(nombreError(e)));
      return;
    }
    cargas.push(solicitar<Ciclo[]>(base+'/planificacion/ciclos').then(setCiclos));
    if(docente){
      cargas.push(solicitar<Sede[]>('/api/usuarios/docentes/mis-sedes').then(setSedes));
      cargas.push(solicitar<Opcion>(base+'/mi-curso').then(setCursoDocente));
    } else {
      if(general)cargas.push(solicitar<Sede[]>('/api/usuarios/sedes').then(setSedes));
      if(sede)cargas.push(solicitar<Opcion>(base+'/materiales/sede-asignada').then(setSedeAsignada));
      cargas.push(solicitar<{datos:Opcion[]}>(base+'/cursos?pagina=1&limite=100').then(x=>setCursos(x.datos??[])));
    }
    void Promise.all(cargas).then(()=>{}).catch(e=>setError(nombreError(e)));
  },[solicitar,docente,estudiante,general]);
  useEffect(()=>{if(!f.cicloId&&!estudiante&&ciclos[0])setF(x=>({...x,cicloId:ciclos.find(c=>!c.cerradoEn)?.id??ciclos[0].id}));},[ciclos,f.cicloId,estudiante]);
  useEffect(()=>{
    if(!demoAcademicoHabilitado()||!sede||!sedeAsignada?.id||!f.cicloId||!cursoDemoId||!semanaDemo){setTemasDemo([]);setTemaDemoId('');return;}
    const p=new URLSearchParams({cicloId:f.cicloId,sedeId:sedeAsignada.id,semana:semanaDemo,cursoId:cursoDemoId});
    void solicitar<Array<{id:string|null;tema:string|null;versionTema:number|null;cursoId:string|null;semana:number}>>(base+'/planificacion?'+p)
      .then(rows=>{const vigentes=rows.filter(x=>x.id&&x.tema).map(x=>({id:x.id!,tema:x.tema!,version:x.versionTema??1,cursoId:x.cursoId??cursoDemoId,semana:x.semana}));setTemasDemo(vigentes);setTemaDemoId(vigentes.length===1?vigentes[0].id:'');})
      .catch(e=>{setTemasDemo([]);setError(nombreError(e));});
  },[solicitar,sede,sedeAsignada?.id,f.cicloId,cursoDemoId,semanaDemo]);
  useEffect(()=>{if(!docente||!f.cicloId||!f.sedeId||!f.semana||!cursoDocente){setTemas([]);setLimiteEntrega(null);return;}
    const p=new URLSearchParams({cicloId:f.cicloId,sedeId:f.sedeId,semana:f.semana,cursoId:cursoDocente.id});
    void solicitar<Array<{id:string|null;tema:string|null;versionTema:number|null;cursoId:string|null;semana:number;fechaLimite:string|null}>>(base+'/planificacion?'+p).then(rows=>{setTemas(rows.filter(x=>x.id&&x.tema).map(x=>({id:x.id!,tema:x.tema!,version:x.versionTema??1,cursoId:x.cursoId??cursoDocente.id,semana:x.semana})));setLimiteEntrega(rows.find(x=>x.fechaLimite)?.fechaLimite??null);}).catch(e=>setError(nombreError(e)));
  },[solicitar,docente,f.cicloId,f.sedeId,f.semana,cursoDocente]);
  const query=useMemo(()=>{
    const p=new URLSearchParams(); if(f.cicloId)p.set('cicloId',f.cicloId); if(f.sedeId)p.set('sedeId',f.sedeId);
    if(f.semana)p.set('semana',f.semana); if(f.cursoId)p.set('cursoId',f.cursoId);
    if(f.tipo)p.set('tipoAsignacion',f.tipo); if(f.estado)p.set('estado',f.estado); if(f.q.trim())p.set('q',f.q.trim());
    if(f.desde)p.set('desde',f.desde); if(f.hasta)p.set('hasta',f.hasta);
    return p.toString();
  },[f]);
  useEffect(()=>{if(!estudiante&&!f.cicloId){setFilas([]);return;}
    const abort=new AbortController();setCargando(true);setError('');
    const ruta=base+'/materiales'+(vista==='seguimiento'?'/seguimiento':'')+(query?'?'+query:'');
    void solicitar<Material[]|Seguimiento[]>(ruta,{signal:abort.signal}).then(x=>{if(!abort.signal.aborted){if(vista==='seguimiento')setSeguimiento(Array.isArray(x)?x as Seguimiento[]:[]);else setFilas(Array.isArray(x)?x as Material[]:[]);}})
      .catch(e=>{if(!abort.signal.aborted)setError(nombreError(e));}).finally(()=>{if(!abort.signal.aborted)setCargando(false);});
    return()=>abort.abort();
  },[solicitar,query,revision,estudiante,f.cicloId,vista]);
  useEffect(()=>{setPagina(1);},[query]);
  const queryExtracciones=useMemo(()=>{const p=new URLSearchParams();if(f.cicloId)p.set('cicloId',f.cicloId);if(f.sedeId)p.set('sedeId',f.sedeId);if(f.semana)p.set('semana',f.semana);if(f.cursoId)p.set('cursoId',f.cursoId);if(estadoExtraccion)p.set('estado',estadoExtraccion);return p.toString();},[f.cicloId,f.sedeId,f.semana,f.cursoId,estadoExtraccion]);
  useEffect(()=>{if(!(general||sede)||vista==='seguimiento'){setExtracciones([]);return;}
    const abort=new AbortController();setCargandoExtracciones(true);void solicitar<Extraccion[]>(base+'/materiales/extracciones'+(queryExtracciones?'?'+queryExtracciones:''),{signal:abort.signal})
      .then(x=>{if(!abort.signal.aborted)setExtracciones(Array.isArray(x)?x:[]);}).catch(e=>{if(!abort.signal.aborted)setError(nombreError(e));})
      .finally(()=>{if(!abort.signal.aborted)setCargandoExtracciones(false);});return()=>abort.abort();
  },[solicitar,general,sede,vista,queryExtracciones,revision]);
  const filasVigentes=filas.filter(m=>m.estado==='PUBLICADO'||m.estado==='OCULTO');
  const paginas=Math.max(1,Math.ceil(filasVigentes.length/tamanio));
  const visibles=filasVigentes.slice((pagina-1)*tamanio,pagina*tamanio);
  const paginasSeguimiento=Math.max(1,Math.ceil(seguimiento.length/tamanio));
  const seguimientoVisible=seguimiento.slice((pagina-1)*tamanio,pagina*tamanio);
  const gruposEstudiante=useMemo(()=>{
    const grupos=new Map<string,{semana:number;curso:string;materiales:Material[]}>();
    for(const m of visibles){const clave=`${m.semana}-${m.cursoId}`;const actual=grupos.get(clave)??{semana:m.semana,curso:m.cursoNombre,materiales:[]};actual.materiales.push(m);grupos.set(clave,actual);}
    return [...grupos.values()];
  },[visibles]);
  function actualizar(clave:keyof Filtros,valor:string){setF(x=>({...x,[clave]:valor}));}
  function validarArchivo(file?:File){setArchivo(file);setError('');if(file&&file.size>20*1024*1024){setArchivo(undefined);setError('El archivo supera el máximo de 20 MB.');}}
  async function subir(e:FormEvent){e.preventDefault();if(!archivo||!temaId||!f.cicloId||!f.sedeId){setError('Completa sede, ciclo, semana, tema y archivo.');return;}
    const data=new FormData();data.append('archivo',archivo);data.append('sedeId',f.sedeId);data.append('cicloId',f.cicloId);data.append('semana',f.semana);data.append('temaId',temaId);
    try{setOcupado(true);setError('');await solicitar(base+'/materiales',{method:'POST',datos:data,mensajeValidacionSeguro:true,mensajeConflictoSeguro:true});setArchivo(undefined);if(archivoInput.current)archivoInput.current.value='';setTemaId('');setAviso('Material publicado para estudio.');cambiarRevision(x=>x+1);}
    catch(err){setError(nombreError(err));}finally{setOcupado(false);}
  }
  function validarArchivoDemo(file?:File){setArchivoDemo(undefined);setError('');if(file&&file.size>20*1024*1024){setError('El archivo supera el límite de 20 MB.');return;}if(file&&file.type!=='application/pdf'&&!file.name.toLowerCase().endsWith('.pdf')){setError('La carga administrativa DEMO acepta únicamente PDF.');return;}setArchivoDemo(file);}
  async function subirMaterialDemo(e:FormEvent){e.preventDefault();if(!archivoDemo||!temaDemoId||!f.cicloId||!sedeAsignada?.id){setError('Selecciona ciclo, curso, tema vigente y archivo PDF.');return;}
    const data=new FormData();data.append('archivo',archivoDemo);data.append('cicloId',f.cicloId);data.append('semana',semanaDemo);data.append('temaId',temaDemoId);
    try{setSubiendoDemo(true);setError('');await solicitar(base+'/materiales/demostracion',{method:'POST',datos:data,mensajeValidacionSeguro:true,mensajeConflictoSeguro:true});setArchivoDemo(undefined);setAviso('PDF de demostración recibido. El worker procesará las propuestas; revisa cada enunciado y confirma la clave antes de incorporarlo.');cambiarRevision(x=>x+1);}
    catch(err){setError(nombreError(err));}finally{setSubiendoDemo(false);}
  }
  async function obtener(m:Material,previsualizar=false){try{
    if(previsualizar&&m.mime==='application/vnd.openxmlformats-officedocument.wordprocessingml.document'){
      const t=await solicitar<{texto:string;limitado:boolean}>(`${base}/materiales/${encodeURIComponent(m.id)}/vista-texto`);
      setVistaTexto({nombre:m.nombreArchivo,...t});return;
    }
    const blob=await solicitar<Blob>(`${base}/materiales/${encodeURIComponent(m.id)}/archivo`,{formato:'archivo',mensajeNoEncontradoSeguro:true});
    if(previsualizar&&(m.mime==='application/pdf'||m.mime.startsWith('image/'))){if(vistaArchivo)URL.revokeObjectURL(vistaArchivo.url);setVistaArchivo({url:URL.createObjectURL(blob),mime:m.mime,nombre:m.nombreArchivo});}
    else descargar(blob,m.nombreArchivo);
  }catch(e){setError(nombreError(e));}}
  async function cambiarEstado(){if(!modal)return;try{const sufijo=modal.accion==='OCULTO'?'/ocultar':modal.accion==='PUBLICADO'?'/publicar':'';const ruta=`${base}/materiales/${encodeURIComponent(modal.id)}${sufijo}`;await solicitar(ruta,{method:modal.accion==='RETIRADO'?'DELETE':'POST',mensajeConflictoSeguro:true});setAviso(modal.accion==='OCULTO'?'Material ocultado para estudiantes.':modal.accion==='PUBLICADO'?'Material publicado para estudiantes.':'Material eliminado del listado vigente.');if(modal.accion==='RETIRADO')setFilas(x=>x.filter(m=>m.id!==modal.id));setModal(undefined);cambiarRevision(x=>x+1);}catch(e){setError(nombreError(e));}}
  async function reemplazar(m:Material,file?:File){if(!file)return; if(file.size>20*1024*1024){setError('El archivo supera el máximo de 20 MB.');return;}const data=new FormData();data.append('archivo',file);
    try{setOcupado(true);await solicitar(`${base}/materiales/${encodeURIComponent(m.id)}/reemplazo`,{method:'POST',datos:data,mensajeValidacionSeguro:true,mensajeConflictoSeguro:true});setAviso('Se publicó una nueva versión; la anterior permanece en el historial.');cambiarRevision(x=>x+1);}catch(e){setError(nombreError(e));}finally{setOcupado(false);}}
  async function consultarExtraccion(id:string){try{setDetalleExtraccion(await solicitar<DetalleExtraccion>(`${base}/materiales/${encodeURIComponent(id)}/extraccion`));}catch(e){setError(nombreError(e));}}
  async function incorporarCandidata(candidataId:string){
    if(!sede||!detalleExtraccion||promocionando)return;
    const clave=clavesConfirmadas[candidataId];if(!['A','B','C','D','E'].includes(clave??'')){setErroresPromocion(actual=>({...actual,[candidataId]:'Confirma explícitamente la clave correcta antes de incorporar.'}));return;}
    setPromocionando(candidataId);setErroresPromocion(actual=>({...actual,[candidataId]:''}));
    const materialId=detalleExtraccion.material.id;
    try{
      const resultado=await solicitar<{duplicada:boolean}>(`${base}/materiales/${encodeURIComponent(materialId)}/extraccion/candidatas/${encodeURIComponent(candidataId)}/incorporar`,{method:'POST',datos:{claveConfirmada:clave},mensajeConflictoSeguro:true,mensajeValidacionSeguro:true});
      setAviso(resultado.duplicada?'Esta candidata ya estaba incorporada; no se creó otra pregunta.':'Pregunta incorporada al banco con procedencia y clave confirmada.');
      setDetalleExtraccion(actual=>actual?{...actual,candidatas:actual.candidatas.map(c=>c.id===candidataId?{...c,incorporada:true}:c)}:actual);
      cambiarRevision(x=>x+1);
    }catch(e){setErroresPromocion(actual=>({...actual,[candidataId]:nombreError(e)}));}
    finally{setPromocionando(undefined);}
  }
  async function reintentarExtraccion(id:string){try{await solicitar(`${base}/materiales/${encodeURIComponent(id)}/extraccion/reintentar`,{method:'POST',mensajeConflictoSeguro:true});setAviso('La extracción quedó en cola para reintento.');cambiarRevision(x=>x+1);}catch(e){setError(nombreError(e));}}
  async function verOriginalExtraccion(pagina?:number){if(!detalleExtraccion)return;try{const m=detalleExtraccion.material;const blob=await solicitar<Blob>(`${base}/materiales/${encodeURIComponent(m.id)}/archivo`,{formato:'archivo',mensajeNoEncontradoSeguro:true});setDetalleExtraccion(undefined);if(m.mime==='application/pdf'||m.mime?.startsWith('image/')){if(vistaArchivo)URL.revokeObjectURL(vistaArchivo.url);setVistaArchivo({url:`${URL.createObjectURL(blob)}${m.mime==='application/pdf'&&pagina?`#page=${pagina}`:''}`,mime:m.mime??'application/pdf',nombre:m.nombreArchivo});}else descargar(blob,m.nombreArchivo);}catch(e){setError(nombreError(e));}}
  useEffect(()=>()=>{if(vistaArchivo)URL.revokeObjectURL(vistaArchivo.url);},[vistaArchivo]);
  const titulo=estudiante?'Materiales de estudio':docente?'Material semanal':vista==='seguimiento'?'Seguimiento semanal':'Material académico';
  const recursosVisuales=new Map<string,{mime:string;datos:string;textAlternativo:string}>();
  for(const candidata of detalleExtraccion?.candidatas??[])for(const recursos of Object.values(candidata.contenido.visuales??{}))
    for(const raw of recursos??[]){const v=raw as {id?:string;tipo?:string;mime?:string;datos?:string;textAlternativo?:string};
      if(v.id&&v.tipo==='imagen'&&v.datos)recursosVisuales.set(v.id,{mime:v.mime??'image/png',datos:v.datos,textAlternativo:v.textAlternativo??'Diagrama original compartido'});}
  return <section className="grid min-w-0 gap-5" aria-label={titulo}>
    <div className="flex flex-wrap items-end justify-between gap-3"><div><h2 className="text-xl font-bold text-marino">{titulo}</h2><p className="text-sm text-slate-600">{docente?'Consulta tu planificación y gestiona tus materiales académicos.':estudiante?'Consulta los materiales de estudio de tu sede y ciclo académico.':sede?'Gestiona los materiales académicos y supervisa las entregas de tu sede.':'Supervisa los materiales académicos y las entregas de todas las sedes.'}</p></div>
      {!estudiante&&<div className="flex flex-wrap gap-2"><label className="grid gap-1 text-sm font-semibold">Ciclo académico<select className="campo" value={f.cicloId} onChange={e=>actualizar('cicloId',e.target.value)}><option value="">Selecciona</option>{ciclos.map(c=><option key={c.id} value={c.id}>{c.nombre}{c.cerradoEn?' (cerrado)':''}</option>)}</select></label>
        {general&&<label className="grid gap-1 text-sm font-semibold">Sede<select className="campo" value={f.sedeId} onChange={e=>actualizar('sedeId',e.target.value)}><option value="">Todas las sedes</option>{sedes.map(s=><option key={s.id} value={s.id}>{s.nombre}</option>)}</select></label>}
        {docente&&<label className="grid gap-1 text-sm font-semibold">Sede<select className="campo" value={f.sedeId} onChange={e=>actualizar('sedeId',e.target.value)}><option value="">Selecciona sede</option>{sedes.map(s=><option key={s.id} value={s.id}>{s.nombre} · {nombreTipo(s.tipoAsignacion??'')}</option>)}</select></label>}
      </div>}
    </div>
    {sede&&<p className="text-sm font-semibold text-slate-700">Sede asignada: {sedeAsignada?.nombre??'No disponible'}</p>}
    {(general||sede)&&vista==='principal'&&<section aria-label="Supervisión de extracción" className="grid gap-3 rounded-lg border border-slate-200 bg-white p-4">
      <div className="flex flex-wrap items-end justify-between gap-3"><div><h3 className="font-semibold text-marino">Extracción de materiales</h3><p className="text-sm text-slate-600">Estado independiente de la publicación para estudiantes.</p></div>
        <label className="grid gap-1 text-sm font-semibold">Estado de extracción<select className="campo" value={estadoExtraccion} onChange={e=>setEstadoExtraccion(e.target.value)}><option value="">Todos</option>{['PENDIENTE','PROCESANDO','PROCESADO','CON_OBSERVACIONES','ERROR'].map(x=><option key={x}>{x}</option>)}</select></label></div>
      {cargandoExtracciones?<Estado tipo="carga">Consultando estados de extracción…</Estado>:extracciones.length===0?<Estado>No hay extracciones en este alcance.</Estado>:<div className="overflow-x-auto rounded-lg border border-slate-200"><table className="tabla-admin min-w-[760px] w-full"><thead><tr><th>Material</th><th>Curso / tema</th><th>Sede / semana</th><th>Estado</th><th>Candidatas</th><th>Acciones</th></tr></thead><tbody>{extracciones.map(x=><tr key={x.id}><td>{x.nombreArchivo}<br/><span className="text-xs text-slate-600">{x.docenteNombre}</span></td><td>{x.cursoNombre}<br/><span className="text-xs text-slate-600">{x.tema}</span></td><td>{x.sedeNombre??(sede?sedeAsignada?.nombre:'—')} · Semana {x.semana}</td><td><EtiquetaEstado estado={x.estadoExtraccion}/>{x.motivoExtraccion&&<p className="max-w-xs text-xs text-amber-800">{x.motivoExtraccion}</p>}</td><td>{x.cantidadCandidatas}</td><td><div className="flex gap-2"><Boton className="boton-secundario" onClick={()=>void consultarExtraccion(x.id)}>Ver detalle</Boton>{['ERROR','PROCESADO','CON_OBSERVACIONES'].includes(x.estadoExtraccion)&&<Boton className="boton-secundario" disabled={ocupado} onClick={()=>void reintentarExtraccion(x.id)}>{x.estadoExtraccion==='ERROR'?'Reintentar':'Reprocesar'}</Boton>}</div></td></tr>)}</tbody></table></div>}
      <p className="text-xs text-slate-600">Las propuestas son internas y no están disponibles para estudiantes. Revisa las advertencias y el original antes de cualquier uso académico.</p>
    </section>}
    {puedeSubir&&<form onSubmit={subir} className="grid gap-3 rounded-lg border border-slate-200 bg-white p-4">
      <h3 className="font-semibold">Publicar material semanal</h3><p className="text-sm text-slate-600">PDF, DOCX, JPG o PNG · máximo 20 MB. La hora se registra en el servidor; una carga posterior al límite queda marcada como tardía.</p>
      <div className="grid gap-3 sm:grid-cols-3">
        <label className="grid gap-1 text-sm font-semibold">Semana<select className="campo" value={f.semana} onChange={e=>{actualizar('semana',e.target.value);setTemaId('');}}><option value="">Selecciona</option>{Array.from({length:60},(_,i)=>i+1).map(n=><option key={n} value={n}>Semana {n}</option>)}</select></label>
        <label className="grid gap-1 text-sm font-semibold sm:col-span-2">Tema y versión<select className="campo" value={temaId} onChange={e=>setTemaId(e.target.value)}><option value="">Selecciona tema vigente</option>{temas.map(t=><option key={t.id} value={t.id}>{t.tema} · versión {t.version}</option>)}</select></label>
      </div>
      {f.semana&&<p role="status" className="text-sm text-slate-700">Fecha límite de entrega: {limiteEntrega?fechaLimite(limiteEntrega):'Sin fecha límite configurada para esta sede y semana.'}</p>}
      <label className="grid gap-2 text-sm font-semibold">Archivo PDF, DOCX, JPG o PNG<input ref={archivoInput} className="campo" type="file" accept=".pdf,.docx,.jpg,.jpeg,.png" onChange={e=>validarArchivo(e.currentTarget.files?.[0])}/></label>
      <div><Boton type="submit" className="boton-primario" disabled={ocupado||!temas.length}>{ocupado?'Publicando…':'Publicar material'}</Boton></div>
    </form>}
    {demoAcademicoHabilitado()&&sede&&vista==='principal'&&<form onSubmit={subirMaterialDemo} className="grid gap-3 rounded-lg border border-violet-200 bg-violet-50 p-4">
      <h3 className="font-semibold text-violet-950">Carga administrativa de material DEMO</h3>
      <p className="text-sm text-violet-900">Solo para datos de demostración, atribuidos al AS autenticado. No crea entregas docentes. Revisa y confirma cada clave antes de incorporar preguntas; máximo 20 MB por PDF.</p>
      <div className="grid gap-3 sm:grid-cols-3">
        <label className="grid gap-1 text-sm font-semibold">Curso<select aria-label="Curso para material DEMO" className="campo" value={cursoDemoId} onChange={e=>{setCursoDemoId(e.target.value);setTemaDemoId('');}}><option value="">Selecciona curso</option>{cursos.map(c=><option key={c.id} value={c.id}>{c.nombre}</option>)}</select></label>
        <label className="grid gap-1 text-sm font-semibold">Semana<select aria-label="Semana para material DEMO" className="campo" value={semanaDemo} onChange={e=>{setSemanaDemo(e.target.value);setTemaDemoId('');}}>{Array.from({length:60},(_,i)=>i+1).map(n=><option key={n} value={String(n)}>Semana {n}</option>)}</select></label>
        <label className="grid gap-1 text-sm font-semibold">Tema planificado<select className="campo" value={temaDemoId} onChange={e=>setTemaDemoId(e.target.value)} disabled={!temasDemo.length}><option value="">{temasDemo.length?'Selecciona tema':'No hay temas vigentes para este curso y semana'}</option>{temasDemo.map(t=><option key={t.id} value={t.id}>{t.tema} · versión {t.version}</option>)}</select></label>
      </div>
      <label className="grid gap-2 text-sm font-semibold">PDF de demostración<input className="campo" type="file" accept=".pdf,application/pdf" onChange={e=>validarArchivoDemo(e.currentTarget.files?.[0])}/></label>
      {archivoDemo&&<p className="text-sm">Seleccionado: {archivoDemo.name} · {(archivoDemo.size/1024).toFixed(1)} KB</p>}
      <div><Boton type="submit" className="boton-primario" disabled={subiendoDemo||!temaDemoId||!archivoDemo}>{subiendoDemo?'Enviando PDF…':'Subir PDF DEMO y procesar'}</Boton></div>
    </form>}
    {!docente&&<div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
      {(general||sede||estudiante)&&<label className="grid gap-1 text-sm font-semibold">Semana<select className="campo" value={f.semana} onChange={e=>actualizar('semana',e.target.value)}><option value="">Todas</option>{Array.from({length:60},(_,i)=>i+1).map(n=><option key={n} value={n}>{n}</option>)}</select></label>}
      {(general||sede||estudiante)&&<label className="grid gap-1 text-sm font-semibold">Curso<select className="campo" value={f.cursoId} onChange={e=>actualizar('cursoId',e.target.value)}><option value="">Todos</option>{cursos.map(c=><option key={c.id} value={c.id}>{c.nombre}</option>)}</select></label>}
      {(general||sede)&&<label className="grid gap-1 text-sm font-semibold">Tipo de asignación<select className="campo" value={f.tipo} onChange={e=>actualizar('tipo',e.target.value)}><option value="">Todos</option><option value="TITULAR_TEORIA">Titular de teoría</option><option value="SEMINARIO_REFUERZO">Reforzamiento</option></select></label>}
      {(general||sede)&&<label className="grid gap-1 text-sm font-semibold">Estado<select className="campo" value={f.estado} onChange={e=>actualizar('estado',e.target.value)}><option value="">Todos</option>{(vista==='seguimiento'?['PUBLICADO','OCULTO','A_TIEMPO','TARDIA','PENDIENTE','SIN_MATERIAL_RECIBIDO','FECHA_LIMITE_PENDIENTE','SIN_MATERIAL_REGISTRADO']:['PUBLICADO','OCULTO']).map(x=><option key={x}>{x}</option>)}</select></label>}
      {vista==='seguimiento'&&<><Campo id="material-desde" etiqueta="Desde" type="date" value={f.desde} onChange={e=>actualizar('desde',e.target.value)}/><Campo id="material-hasta" etiqueta="Hasta" type="date" value={f.hasta} onChange={e=>actualizar('hasta',e.target.value)}/></>}
      <Campo id="material-busqueda" etiqueta={vista==='seguimiento'?'Buscar docente, curso, sede o archivo':'Buscar material o docente'} type="search" value={f.q} onChange={e=>actualizar('q',e.target.value)} />
    </div>}
    {error&&<Estado tipo="error">{error}</Estado>}{aviso&&<Estado>{aviso}</Estado>}
    {cargando?<Estado tipo="carga">Consultando materiales…</Estado>:vista==='seguimiento'?(seguimiento.length===0?<Estado>No hay asignaciones docentes en el alcance seleccionado.</Estado>:
      <><div className="overflow-x-auto rounded-lg border border-slate-200"><table className="tabla-admin min-w-[760px] w-full"><thead><tr><th>Docente</th><th>Curso</th><th>Sede</th><th>Asignación</th><th>Semana</th><th>Estado observado</th><th>Materiales</th></tr></thead><tbody>{seguimientoVisible.map((x,i)=><tr key={`${x.docenteId}-${x.sedeId}-${x.cursoId}-${x.semana??'ciclo'}-${i}`}><td>{x.docenteNombre}</td><td>{x.cursoNombre}</td><td>{x.sedeNombre}</td><td>{nombreTipo(x.tipoAsignacion)}</td><td>{x.semana??'—'}</td><td><EtiquetaEstado estado={x.estado==='SIN_MATERIAL_REGISTRADO'?'Sin material registrado':x.estado==='SIN_MATERIAL_RECIBIDO'?'Sin material recibido':x.estado==='FECHA_LIMITE_PENDIENTE'?'Dentro del plazo':x.estado}/>{(x.cumplimiento==='TARDIA'||x.tardio)&&<span className="ml-2">Entrega tardía</span>}{(x.cumplimiento==='A_TIEMPO'||((x.estado==='PUBLICADO'||x.estado==='OCULTO')&&!x.tardio))&&<span className="ml-2">A tiempo</span>}{x.cumplimiento==='PENDIENTE'&&<span className="ml-2">Pendiente</span>}</td><td>{x.cantidadMateriales}</td></tr>)}</tbody></table></div>
      <div className="flex flex-wrap items-center justify-between gap-3 text-sm"><span>{seguimiento.length} registros · Página {pagina} de {paginasSeguimiento}</span><div className="flex items-center gap-2"><label>Registros <select aria-label="Registros por página" className="campo w-auto" value={tamanio} onChange={e=>{setTamanio(Number(e.target.value));setPagina(1);}}>{[10,15,25,50].map(n=><option key={n}>{n}</option>)}</select></label><Boton className="boton-secundario" disabled={pagina<=1} onClick={()=>setPagina(p=>p-1)}>Anterior</Boton><Boton className="boton-secundario" disabled={pagina>=paginasSeguimiento} onClick={()=>setPagina(p=>p+1)}>Siguiente</Boton></div></div></>)
      :filasVigentes.length===0?<Estado>No hay materiales vigentes para los filtros seleccionados.</Estado>:
      estudiante?<><div className="grid gap-4">{gruposEstudiante.map(g=><section key={`${g.semana}-${g.curso}`} className="overflow-hidden rounded-lg border border-slate-200 bg-white"><h3 className="bg-slate-50 px-4 py-3 font-semibold text-marino">Semana {g.semana} · {g.curso}</h3><ul className="divide-y divide-slate-100">{g.materiales.map(m=><li key={m.id} className="flex flex-wrap items-center justify-between gap-3 p-4"><div><p className="font-medium">{m.nombreArchivo}</p><p className="text-sm text-slate-600">{nombreTipo(m.tipoAsignacion)} · {m.tema} · {fecha(m.creadoEn)}{m.tardio?' · Entrega tardía':''}</p></div><div className="flex gap-2"><Boton className="boton-secundario" onClick={()=>void obtener(m,true)}>Ver</Boton><Boton className="boton-secundario" onClick={()=>void obtener(m)}>Descargar</Boton></div></li>)}</ul></section>)}</div>
      <div className="flex flex-wrap items-center justify-between gap-3 text-sm"><span>{filas.length} materiales · Página {pagina} de {paginas}</span><div className="flex items-center gap-2"><label>Registros <select aria-label="Registros por página" className="campo w-auto" value={tamanio} onChange={e=>{setTamanio(Number(e.target.value));setPagina(1);}}>{[10,15,25,50].map(n=><option key={n}>{n}</option>)}</select></label><Boton className="boton-secundario" disabled={pagina<=1} onClick={()=>setPagina(p=>p-1)}>Anterior</Boton><Boton className="boton-secundario" disabled={pagina>=paginas} onClick={()=>setPagina(p=>p+1)}>Siguiente</Boton></div></div></>
      :<><div className="overflow-x-auto rounded-lg border border-slate-200"><table className="tabla-admin min-w-[900px] w-full"><thead><tr><th>Material</th><th>Curso / tema</th><th>Tipo</th><th>Sede / docente</th><th>Fecha / semana</th><th>Estado</th><th>Acciones</th></tr></thead><tbody>{visibles.map(m=><tr key={m.id}>
        <td>{m.nombreArchivo}{m.version>1&&<span className="ml-2 text-xs">v{m.version}</span>}</td><td>{m.cursoNombre}<br/><span className="text-xs text-slate-600">{m.tema} · v{m.versionTema}</span></td><td>{nombreTipo(m.tipoAsignacion)}</td>
        <td>{m.sedeNombre}<br/><span className="text-xs text-slate-600">{m.docenteNombre}</span></td><td>{fecha(m.creadoEn)}<br/><span className="text-xs">Semana {m.semana}{m.tardio?' · Tardío':''}</span></td><td><EtiquetaEstado estado={m.estado}/></td>
        <td><div className="flex flex-wrap gap-1">{(!docente||m.estado==='PUBLICADO')&&<><Boton className="boton-secundario" onClick={()=>void obtener(m,true)}>Ver</Boton><Boton className="boton-secundario" onClick={()=>void obtener(m)}>Descargar</Boton></>}
          {docente&&m.docenteId===sesion?.id&&m.estado==='PUBLICADO'&&<><label className="boton boton-secundario cursor-pointer">Reemplazar<input aria-label={`Reemplazar ${m.nombreArchivo}`} className="sr-only" type="file" accept=".pdf,.docx,.jpg,.jpeg,.png" disabled={ocupado} onChange={e=>{void reemplazar(m,e.currentTarget.files?.[0]);e.currentTarget.value='';}}/></label><Boton className="boton-secundario" onClick={()=>setModal({id:m.id,accion:'RETIRADO'})}>Eliminar</Boton></>}
          {(sede||general)&&m.estado==='PUBLICADO'&&<Boton className="boton-secundario" onClick={()=>setModal({id:m.id,accion:'OCULTO'})}>Ocultar</Boton>}
          {(sede||general)&&m.estado==='OCULTO'&&<Boton className="boton-secundario" onClick={()=>setModal({id:m.id,accion:'PUBLICADO'})}>Volver a publicar</Boton>}
        </div></td></tr>)}</tbody></table></div>
        <div className="flex flex-wrap items-center justify-between gap-3 text-sm"><span>{filasVigentes.length} materiales vigentes · Página {pagina} de {paginas}</span><div className="flex items-center gap-2"><label>Registros <select className="campo w-auto" value={tamanio} onChange={e=>{setTamanio(Number(e.target.value));setPagina(1);}}>{[10,15,25,50].map(n=><option key={n}>{n}</option>)}</select></label><Boton className="boton-secundario" disabled={pagina<=1} onClick={()=>setPagina(p=>p-1)}>Anterior</Boton><Boton className="boton-secundario" disabled={pagina>=paginas} onClick={()=>setPagina(p=>p+1)}>Siguiente</Boton></div></div></>}
    <Ventana abierta={Boolean(modal)} titulo={modal?.accion==='OCULTO'?'Ocultar material':modal?.accion==='PUBLICADO'?'Volver a publicar material':'Eliminar material'} cerrar={()=>setModal(undefined)}>
      <p>{modal?.accion==='OCULTO'?'Los estudiantes dejarán de verlo. El archivo se conservará.':modal?.accion==='PUBLICADO'?'Los estudiantes volverán a ver el material y se conservará la fecha original.':'El material dejará de aparecer como vigente. Sus datos de auditoría se conservarán y su archivo se liberará si no tiene referencias vigentes.'}</p>
      <div className="flex justify-end gap-2"><Boton className="boton-secundario" onClick={()=>setModal(undefined)}>Cancelar</Boton><Boton className="boton-primario" onClick={()=>void cambiarEstado()}>Confirmar</Boton></div>
    </Ventana>
    <Ventana abierta={Boolean(vistaArchivo)} titulo={vistaArchivo?.nombre??'Vista de material'} cerrar={()=>{if(vistaArchivo)URL.revokeObjectURL(vistaArchivo.url);setVistaArchivo(undefined);}} cuerpoDesplazable>
      {vistaArchivo?.mime==='application/pdf'?<iframe title={`Vista de ${vistaArchivo.nombre}`} src={vistaArchivo.url} className="h-[70vh] w-full"/>:
        vistaArchivo?.mime.startsWith('image/')?<img alt={`Material ${vistaArchivo.nombre}`} src={vistaArchivo.url} className="mx-auto max-h-[70vh] max-w-full object-contain"/>:
          <p>Este formato se conserva como archivo original; usa Descargar para abrirlo en una aplicación compatible.</p>}
    </Ventana>
    <Ventana abierta={Boolean(vistaTexto)} titulo={vistaTexto?.nombre??'Vista textual DOCX'} cerrar={()=>setVistaTexto(undefined)} cuerpoDesplazable>
      <p className="mb-3 text-sm text-slate-600">Vista de texto extraído. El formato, imágenes, fórmulas y tablas deben consultarse en el documento original.</p>
      {vistaTexto?.limitado&&<Estado>La vista se limitó a los primeros 200 000 caracteres.</Estado>}
      <pre className="max-h-[65vh] overflow-auto whitespace-pre-wrap break-words text-sm">{vistaTexto?.texto}</pre>
    </Ventana>
    <Ventana abierta={Boolean(detalleExtraccion)} titulo={`Extracción · ${detalleExtraccion?.material.nombreArchivo??''}`} cerrar={()=>setDetalleExtraccion(undefined)} cuerpoDesplazable>
      <p className="mb-3 text-sm text-slate-600">{detalleExtraccion?.material.cursoNombre} · {detalleExtraccion?.material.tema} · Semana {detalleExtraccion?.material.semana} · {detalleExtraccion?.material.estadoExtraccion} · Extractor {detalleExtraccion?.material.versionExtractor??'desconocida'} · Último procesamiento exitoso: {detalleExtraccion?.material.procesadoExitosamenteEn?fecha(detalleExtraccion.material.procesadoExitosamenteEn):'sin registro'}</p>
      <Boton className="boton-secundario mb-3" onClick={()=>void verOriginalExtraccion()}>Consultar documento original</Boton>
      {detalleExtraccion?.material.motivoExtraccion&&<Estado tipo={detalleExtraccion.material.estadoExtraccion==='ERROR'?'error':undefined}>{detalleExtraccion.material.motivoExtraccion}</Estado>}
      {!detalleExtraccion?.candidatas.length?<Estado>No se identificaron preguntas con estructura suficiente. El archivo original se conserva.</Estado>:<ol className="grid gap-3">{detalleExtraccion.candidatas.map(c=><li key={c.id} className="rounded-md border border-slate-200 p-3"><h4 className="font-semibold">Pregunta {c.numero} · página {c.pagina??'sin identificar'} · {c.estado}</h4><p className="my-2 whitespace-pre-wrap">{c.contenido.enunciado}</p><ul className="grid gap-1">{['A','B','C','D','E'].map(k=><li key={k}><strong>{k}.</strong> {c.contenido.alternativas?.[k]??'Alternativa no detectada'}</li>)}</ul><p className="mt-2 text-sm">{c.claveExplicita?`Clave detectada: ${c.claveDetectada} (pendiente de validación).`:'No se detectó una clave explícita; no se infiere respuesta correcta.'}</p>{Object.entries(c.contenido.visuales??{}).flatMap(([seccion,elementos])=>(elementos??[]).map((raw,i)=>{const v=raw as {id?:string;tipo?:string;mime?:string;datos?:string;texto?:string;pagina?:number;tablas?:string[][][];filas?:string[][];imagenes?:number;tablasDetectadas?:number;textoAlternativo?:string};const recurso=v.id?recursosVisuales.get(v.id):undefined;const mime=v.mime??recurso?.mime;const datos=v.datos??recurso?.datos;return <div key={`${seccion}-${i}`} className="mt-2 rounded border border-slate-200 p-2 text-sm"><p className="font-medium">Contenido visual · {seccion}</p>{v.tipo==='pagina-original'?<><p>Referencia compartida a página {v.pagina}; confirma su asociación con esta pregunta. {v.imagenes?`${v.imagenes} imagen(es) incrustada(s). `:''}{v.tablasDetectadas?`${v.tablasDetectadas} tabla(s) detectada(s).`:''}</p>{v.tablas?.map((tabla,j)=><table key={j} className="my-2 border-collapse text-xs"><tbody>{tabla.map((fila,k)=><tr key={k}>{fila.map((celda,l)=><td key={l} className="border px-2 py-1">{celda}</td>)}</tr>)}</tbody></table>)}<Boton className="boton-secundario mt-2" onClick={()=>void verOriginalExtraccion(v.pagina)}>Ver página {v.pagina} del original</Boton></>:['imagen','referencia-compartida'].includes(v.tipo??'')&&datos?<img alt={v.textoAlternativo??recurso?.textAlternativo??`Imagen de ${seccion}`} src={`data:${mime??'image/png'};base64,${datos}`} className="my-2 max-h-64 max-w-full object-contain"/>:v.tipo==='formula'?<p>{v.texto}</p>:v.tipo==='tabla'&&v.filas?<table className="my-2 border-collapse text-xs"><tbody>{v.filas.map((fila,k)=><tr key={k}>{fila.map((celda,l)=><td key={l} className="border px-2 py-1">{celda}</td>)}</tr>)}</tbody></table>:<p>Elemento conservado; comparar con el documento original.</p>}</div>}))}{c.observaciones.length>0&&<ul className="mt-2 list-disc pl-5 text-sm text-amber-800">{c.observaciones.map((o,i)=><li key={i}>{o}</li>)}</ul>}
        {c.incorporada?<Estado>Ya incorporada al banco; no se volverá a crear.</Estado>:!sede?<Estado>El administrador general puede revisar la candidata, pero no incorporarla.</Estado>:!['COMPLETA','SIN_CLAVE'].includes(c.estado)?<Estado tipo="error">No se puede incorporar: {c.estado==='AMBIGUA'?'la extracción es ambigua.':'faltan datos o alternativas.'} {c.observaciones.join(' ')}</Estado>:<div className="mt-3 grid gap-2 rounded-lg bg-violet-50 p-3">
          <label className="grid gap-1 text-sm font-semibold">Confirma la clave correcta<select className="campo" value={clavesConfirmadas[c.id]??''} onChange={e=>setClavesConfirmadas(x=>({...x,[c.id]:e.target.value}))} disabled={promocionando===c.id}><option value="">Selecciona la respuesta correcta</option>{['A','B','C','D','E'].map(letra=><option key={letra} value={letra}>{letra}</option>)}</select></label>
          {erroresPromocion[c.id]&&<Estado tipo="error">{erroresPromocion[c.id]}</Estado>}
          <Boton type="button" className="boton-primario w-fit" disabled={!clavesConfirmadas[c.id]||Boolean(promocionando)} onClick={()=>void incorporarCandidata(c.id)}>{promocionando===c.id?'Incorporando…':'Confirmar clave e incorporar'}</Boton>
        </div>}</li>)}</ol>}
    </Ventana>
  </section>;
}
