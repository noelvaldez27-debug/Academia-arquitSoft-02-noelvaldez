import { useEffect, useMemo, useState } from 'react';
import { usarSesion } from '../../app/sesion';
import { Boton, Estado } from '../../compartido/controles';
import { ElementosVisuales, VisualesAlternativas, type VisualesPregunta } from './elementos-visuales';
import { banco, textoFallo } from './lecturas';

declare const __ENTREGAS_ADMINISTRATIVAS_PDF_HABILITADAS__: string;
export const importacionExamenHabilitada = () => typeof __ENTREGAS_ADMINISTRATIVAS_PDF_HABILITADAS__ !== 'undefined'
  && __ENTREGAS_ADMINISTRATIVAS_PDF_HABILITADAS__ === 'true';

const rf50 = [
  ['razonamiento-verbal','Razonamiento Verbal',1,6],['lenguaje','Lenguaje',7,12],['literatura','Literatura',13,18],
  ['razonamiento-matematico','Razonamiento Matemático',19,24],['aritmetica','Aritmética',25,30],['algebra','Álgebra',31,34],
  ['geometria','Geometría',35,38],['trigonometria','Trigonometría',39,42],['fisica','Física',43,48],['quimica','Química',49,54],
  ['biologia','Biología',55,60],['anatomia','Anatomía',61,66],['historia-universal','Historia Universal',67,72],
  ['historia-del-peru','Historia del Perú',73,78],['geografia','Geografía',79,84],['economia','Economía',85,90],['civica','Cívica',91,95],['actualidad','Actualidad',96,100],
] as const;
type Letra = 'A'|'B'|'C'|'D'|'E';
type Propuesta = { id:string; numero:number; paginaInicio?:number; estado:string; categoriaId?:string|null; orden?:number|null;
  claveDetectada?:Letra|null; claveConfirmadaBorrador?:Letra|null; revisionExplicita?:boolean; advertenciasResueltas?:boolean;
  contenido:{enunciado:string;alternativas:Partial<Record<Letra,string>>;correcta?:Letra;numeroDocumento?:number;avisosExtraccion?:string[];visuales?:VisualesPregunta} };
type Importacion = { id:string; simulacroId:string; estado:string; sha256:string; versionExtractor:string; procesadoExitosamenteEn?:string|null; canceladaPor?:string|null; canceladaEn?:string|null; propuestas:Propuesta[] };
type Revision = { propuestaId:string; orden:number; categoriaId:string; contenido:Propuesta['contenido']; claveConfirmada:Letra|''; revisionExplicita:boolean; advertenciasResueltas:boolean };

function categoriaDe(orden:number) { return rf50.find(c=>orden>=c[2]&&orden<=c[3]); }
function idempotencyKey() {
  if (typeof crypto.randomUUID === 'function') return crypto.randomUUID();
  const bytes=new Uint8Array(16);crypto.getRandomValues(bytes);bytes[6]=(bytes[6]&0x0f)|0x40;bytes[8]=(bytes[8]&0x3f)|0x80;
  const hex=[...bytes].map(x=>x.toString(16).padStart(2,'0')).join('');
  return `${hex.slice(0,8)}-${hex.slice(8,12)}-${hex.slice(12,16)}-${hex.slice(16,20)}-${hex.slice(20)}`;
}

/** Carga independiente del banco; la incorporación requiere revisión explícita AS de las 100 preguntas RF50. */
export function ImportacionExamen({ simulacroId,soloLectura,publicado,borradorVacio }: { simulacroId:string; soloLectura:boolean; publicado:boolean;borradorVacio:boolean }) {
  const { solicitar } = usarSesion();
  const storageKey=`evalua-net:importacion-examen:${simulacroId}`;
  const [id,setId]=useState(()=>{try{return localStorage.getItem(storageKey)??''}catch{return ''}});
  const [data,setData]=useState<Importacion>(); const [drafts,setDrafts]=useState<Record<string,Revision>>({}); const [refresh,setRefresh]=useState(0);
  const [archivo,setArchivo]=useState<File>(); const [busy,setBusy]=useState(false); const [error,setError]=useState(''); const [mensaje,setMensaje]=useState('');
  const [pagina,setPagina]=useState(1); const [indices,setIndices]=useState<Record<string,number>>({}); const [indiceExtra,setIndiceExtra]=useState(0);
  const ruta=id?`${banco}/importaciones-examen-pdf/${encodeURIComponent(id)}`:undefined;
  const propuestas=data?.propuestas??[];
  useEffect(()=>{if(!ruta)return;let active=true;let timer:number|undefined;
    const load=async()=>{try{const value=await solicitar<Importacion>(ruta);if(!active)return;setData(value);
      setDrafts(current=>{const next={...current};for(const p of value.propuestas)if(!next[p.id]){const order=p.orden??p.numero;const category=p.categoriaId??categoriaDe(order)?.[0]??'';
        const {correcta:_detected,...content}=p.contenido;next[p.id]={propuestaId:p.id,orden:order,categoriaId:category,contenido:content,claveConfirmada:p.claveConfirmadaBorrador??'',revisionExplicita:p.revisionExplicita??false,advertenciasResueltas:p.advertenciasResueltas??false};}return next;});
      if(['RECIBIDA','EN_PROCESO','PENDIENTE_EXTRACCION'].includes(value.estado))timer=window.setTimeout(()=>void load(),1500);
    }catch(e){if(active)setError(textoFallo(e));}};void load();return()=>{active=false;if(timer)window.clearTimeout(timer)};
  },[solicitar,ruta,refresh]);
  const descartadas=propuestas.filter(p=>p.estado==='RECHAZADA');
  const activas=propuestas.filter(p=>p.estado!=='RECHAZADA');
  const duplicados=useMemo(()=>{const seen=new Set<string>(),dupes=new Set<string>();for(const p of activas){const d=drafts[p.id];if(!d)continue;const n=(s:string)=>s.normalize('NFKC').toLocaleLowerCase('es').replace(/[^\p{L}\p{N}]+/gu,' ').trim();const signature=[d.contenido.enunciado,...(['A','B','C','D','E'] as Letra[]).map(l=>d.contenido.alternativas[l]??'')].map(n).join('|');if(seen.has(signature))dupes.add(p.id);seen.add(signature)}return dupes;},[activas,drafts]);
  const preguntasConf=activas.map(p=>drafts[p.id]).filter(Boolean);
  const posiciones=new Set(preguntasConf.map(p=>p.orden));
  const completas=preguntasConf.length===100&&new Set(preguntasConf.map(p=>p.propuestaId)).size===100&&posiciones.size===100&&rf50.every(([cat,,from,to])=>preguntasConf.filter(p=>p.categoriaId===cat&&p.orden>=from&&p.orden<=to).length===to-from+1)
    &&preguntasConf.every(p=>p.revisionExplicita&&p.claveConfirmada&&(['A','B','C','D','E'] as Letra[]).every(l=>p.contenido.alternativas[l]?.trim())&&(!p.contenido.avisosExtraccion?.length||p.advertenciasResueltas))&&duplicados.size===0;
  const revisadas=preguntasConf.filter(p=>p.revisionExplicita&&Boolean(p.claveConfirmada)&&(['A','B','C','D','E'] as Letra[]).every(l=>p.contenido.alternativas[l]?.trim())&&(!p.contenido.avisosExtraccion?.length||p.advertenciasResueltas)).length;
  const enProceso=['RECIBIDA','EN_PROCESO','PENDIENTE_EXTRACCION'].includes(data?.estado??'');
  const numerosOrigen=[...new Set(propuestas.map(p=>p.contenido.numeroDocumento).filter((n):n is number=>
    typeof n==='number'&&Number.isInteger(n)&&n>=1&&n<=100))];
  const numeracionesNoDetectadas=Array.from({length:100},(_,i)=>i+1).filter(n=>!numerosOrigen.includes(n));
  const incompleta=data?.estado==='PENDIENTE_REVISION'&&(propuestas.length!==100||propuestas.some(p=>
    !(['A','B','C','D','E'] as Letra[]).every(l=>p.contenido.alternativas[l]?.trim())));
  const puedeDescartar=!soloLectura&&!publicado&&!busy&&data?.estado==='PENDIENTE_REVISION';

  async function upload(){if(!archivo||!archivo.name.toLowerCase().endsWith('.pdf')){setError('Selecciona un documento PDF.');return}if(!borradorVacio){setError('La importación requiere un borrador vacío.');return}setBusy(true);setError('');setMensaje('');try{
    const form=new FormData();form.append('archivo',archivo);const result=await solicitar<{id:string;estado:string;duplicada:boolean}>(`${banco}/simulacros/${encodeURIComponent(simulacroId)}/importaciones-examen-pdf`,{method:'POST',datos:form,headers:{'Idempotency-Key':idempotencyKey()},mensajeValidacionSeguro:true,mensajeConflictoSeguro:true});
    setId(result.id);try{localStorage.setItem(storageKey,result.id)}catch{}setData(undefined);setDrafts({});setArchivo(undefined);setMensaje(result.duplicada?'Se recuperó la importación existente.':'PDF recibido. El procesamiento local continúa en segundo plano.');
  }catch(e){setError(textoFallo(e))}finally{setBusy(false)}}
  function editar(propuestaId:string,cambio:Partial<Revision>){setDrafts(old=>({...old,[propuestaId]:{...old[propuestaId],...cambio}}));}
  async function guardar(){if(!id)return;setBusy(true);setError('');setMensaje('');try{const preguntas=preguntasConf.map(p=>({...p,claveConfirmada:p.claveConfirmada||null}));const result=await solicitar<{guardadas:number}>(`${banco}/importaciones-examen-pdf/${encodeURIComponent(id)}/revision`,{method:'PUT',datos:{preguntas},mensajeValidacionSeguro:true,mensajeConflictoSeguro:true});setMensaje(`Revisión guardada: ${result.guardadas} propuestas. Puedes continuar después.`);setRefresh(n=>n+1)}catch(e){setError(textoFallo(e))}finally{setBusy(false)}}
  async function confirmar(){if(!id||!completas)return;setBusy(true);setError('');setMensaje('');try{
    const preguntas=preguntasConf.map(p=>({...p,claveConfirmada:p.claveConfirmada||null}));
    await solicitar(`${banco}/importaciones-examen-pdf/${encodeURIComponent(id)}/revision`,{method:'PUT',datos:{preguntas},mensajeValidacionSeguro:true,mensajeConflictoSeguro:true});
    const seleccion=preguntasConf.map(({propuestaId,orden,categoriaId,claveConfirmada})=>({propuestaId,orden,categoriaId,claveConfirmada}));
    const result=await solicitar<{total:number;duplicada:boolean}>(`${banco}/importaciones-examen-pdf/${encodeURIComponent(id)}/confirmar`,{method:'POST',datos:{preguntas:seleccion},mensajeValidacionSeguro:true,mensajeConflictoSeguro:true});setMensaje(result.duplicada?'La confirmación ya estaba aplicada.':'Las 100 preguntas quedaron incorporadas y seleccionadas en el borrador.');setRefresh(n=>n+1)
  }catch(e){setError(textoFallo(e))}finally{setBusy(false)}}
  async function descartar(propuestaId:string){if(!id||!window.confirm('¿Descartar esta propuesta? Se conservará el PDF original y quedará registro de quién la descartó.'))return;setBusy(true);setError('');setMensaje('');try{
    const result=await solicitar<{descartadas:number}>(`${banco}/importaciones-examen-pdf/${encodeURIComponent(id)}/propuestas`,{method:'DELETE',datos:{propuestaIds:[propuestaId]},mensajeValidacionSeguro:true,mensajeConflictoSeguro:true});setMensaje(`${result.descartadas} propuesta descartada. La revisión pendiente se actualizó.`);setRefresh(n=>n+1);
  }catch(e){setError(textoFallo(e))}finally{setBusy(false)}}
  async function cancelar(){if(!id||!window.confirm('¿Cancelar esta importación? El PDF original y el historial se conservarán; podrás cargar otro documento en este borrador.'))return;setBusy(true);setError('');setMensaje('');try{
    await solicitar(`${banco}/importaciones-examen-pdf/${encodeURIComponent(id)}`,{method:'DELETE',mensajeValidacionSeguro:true,mensajeConflictoSeguro:true});try{localStorage.removeItem(storageKey)}catch{}setId('');setData(undefined);setDrafts({});setArchivo(undefined);setPagina(1);setIndices({});setMensaje('Importación cancelada. El original se conserva. Puedes seleccionar otro PDF.');
  }catch(e){setError(textoFallo(e))}finally{setBusy(false)}}
  async function reprocesar(){if(!id||!window.confirm('Se volverá a procesar el PDF original. La extracción pendiente actual quedará archivada para trazabilidad; el documento no se vuelve a cargar.'))return;setBusy(true);setError('');setMensaje('');try{
    const result=await solicitar<{generacion:number;estado:string}>(`${banco}/importaciones-examen-pdf/${encodeURIComponent(id)}/reprocesar`,{method:'POST',mensajeValidacionSeguro:true,mensajeConflictoSeguro:true});
    setData(undefined);setDrafts({});setMensaje(`Reprocesamiento ${result.generacion} iniciado con el extractor actualizado. El PDF original y la extracción anterior se conservan.`);setRefresh(n=>n+1);
  }catch(e){setError(textoFallo(e))}finally{setBusy(false)}}
  async function abrirOriginal(){if(!id)return;try{const blob=await solicitar<Blob>(`${banco}/importaciones-examen-pdf/${encodeURIComponent(id)}/archivo`,{formato:'archivo'});const url=URL.createObjectURL(blob);window.open(url,'_blank','noopener,noreferrer');window.setTimeout(()=>URL.revokeObjectURL(url),60_000)}catch(e){setError(textoFallo(e))}}

  if(!importacionExamenHabilitada())return null;
  const numeroPagina=propuestas.reduce((n,p)=>Math.max(n,p.paginaInicio??0),0);
  const adicionales=activas.filter(p=>!categoriaDe(drafts[p.id]?.orden??p.numero));
  return <section className="grid gap-3 rounded-lg border border-violet-200 bg-violet-50/40 p-3 sm:p-4" aria-label="Importar examen PDF">
    <header className="flex flex-wrap items-start justify-between gap-2"><div><h3 className="font-semibold text-slate-900">Importar examen PDF</h3>
      <p className="mt-1 max-w-3xl text-sm text-slate-700">Modalidad independiente de las separatas semanales y del banco. Extracción local con PDF.js/OCR local; no usa Gemini. La incorporación solo se habilita para 100 preguntas RF50 revisadas por el AS.</p></div>
      {id&&<button type="button" className="min-h-11 rounded px-2 text-sm font-semibold text-violet-900 underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-700" onClick={()=>void abrirOriginal()}>Consultar PDF original</button>}</header>
    {error&&<Estado tipo="error">{error}</Estado>}{mensaje&&<Estado>{mensaje}</Estado>}
    {!id&&!soloLectura&&!publicado&&<div className="flex flex-wrap items-end gap-3 border-t border-violet-200 pt-3">
      {!borradorVacio&&<Estado tipo="error">La importación requiere un borrador vacío para conservar selecciones y evitar reemplazos implícitos.</Estado>}
      <label className="grid min-w-0 gap-1 text-sm font-semibold">Examen integral PDF (máx. 20 MiB)
        <input className="campo max-w-full" type="file" accept="application/pdf,.pdf" onChange={e=>setArchivo(e.currentTarget.files?.[0])}/></label>
      <Boton type="button" disabled={busy||!archivo||!borradorVacio} onClick={()=>void upload()}>{busy?'Cargando…':'Cargar examen'}</Boton>
    </div>}
    {id&&<>
      <details className="rounded border border-slate-200 bg-white px-3"><summary className="min-h-11 cursor-pointer py-2 font-semibold focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-700">Detalles técnicos</summary>
        <div className="grid gap-1 border-t py-2 text-xs text-slate-700"><span>Importación: <span className="break-all">{id}</span></span><span>Estado: {data?.estado??'consultando'}</span><span>Extractor: {data?.versionExtractor??'—'}</span><span>Último procesamiento exitoso: {data?.procesadoExitosamenteEn?new Date(data.procesadoExitosamenteEn).toLocaleString():'sin procesamiento exitoso'}</span><span>SHA-256: <span className="break-all">{data?.sha256??'—'}</span></span>
          {data?.canceladaPor&&<span>Cancelada por el administrador {data.canceladaPor} · {data.canceladaEn??'fecha no disponible'}</span>}</div></details>
      {enProceso&&<Estado tipo="carga">Procesamiento local en curso. Esta pantalla consultará el estado automáticamente.</Estado>}
      {data?.estado==='ERROR'&&<Estado tipo="error">El procesamiento terminó con error. Puedes cancelar esta importación para conservar el original y seleccionar otro PDF.</Estado>}
      {incompleta&&<Estado tipo="error"><strong>La extracción terminó incompleta.</strong> Se detectaron {propuestas.length} propuestas y se requiere revisar el total de 100 preguntas RF50.
        {numeracionesNoDetectadas.length>0&&<> El OCR no identificó como encabezado los números: {numeracionesNoDetectadas.join(', ')}.</>}
        {' '}El sistema no completa ni confirma contenido automáticamente; coteja el PDF original antes de guardar la revisión.</Estado>}
      {data?.estado==='CANCELADA'&&<Estado>Esta importación fue cancelada y no admite cambios; el documento original se conserva.</Estado>}
      {data&&data.estado!=='CANCELADA'&&<>
        <section className="sticky top-0 z-10 grid gap-2 rounded-md border border-slate-200 bg-white p-3 shadow-sm" aria-label="Progreso de revisión">
          <div className="grid grid-cols-2 gap-1 text-sm sm:grid-cols-4"><span>Detectadas: <strong>{propuestas.length}</strong></span><span>Revisadas: <strong>{revisadas}</strong></span>
            <span>Pendientes: <strong>{Math.max(0,activas.length-revisadas)}</strong></span><span>Descartadas: <strong>{descartadas.length}</strong></span></div>
          <div className="h-2 overflow-hidden rounded bg-slate-200" role="progressbar" aria-label="Preguntas revisadas" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.min(100,revisadas)}>
            <div className="h-full bg-emerald-600 transition-[width]" style={{width:`${Math.min(100,revisadas)}%`}}/></div>
          <div className="flex flex-wrap items-center justify-between gap-2 text-sm"><span>{revisadas}/100 preguntas revisadas · {activas.length}/100 propuestas activas</span>
            <span className={completas?'font-semibold text-emerald-800':'font-semibold text-amber-800'}>{completas?'RF50 completo y validado':'RF50 pendiente de revisión'}</span></div>
          <p className="text-xs text-slate-600">Páginas del documento detectadas: {numeroPagina || 'sin metadato'} · claves extraídas son sugerencias y no quedan confirmadas automáticamente.</p>
        </section>
        {data.estado==='CONFIRMADA'&&<Estado>Confirmada e incorporada de forma agrupada; versión, clave y posición quedan sujetas al snapshot del simulacro.</Estado>}
        {!soloLectura&&!publicado&&data.estado!=='CONFIRMADA'&&<div className="sticky bottom-0 z-10 flex flex-wrap gap-2 border-t border-slate-200 bg-white/95 py-2 backdrop-blur">
          <Boton type="button" className="boton-secundario" disabled={busy||!activas.length||data.estado!=='PENDIENTE_REVISION'} onClick={()=>void guardar()}>{busy?'Guardando…':'Guardar revisión'}</Boton>
          <Boton type="button" disabled={busy||!completas||data.estado!=='PENDIENTE_REVISION'} onClick={()=>void confirmar()}>{busy?'Confirmando…':'Incorporar las 100 preguntas RF50'}</Boton>
          <Boton type="button" className="boton-secundario" disabled={busy||enProceso||!['PENDIENTE_REVISION','ERROR'].includes(data.estado)} onClick={()=>void cancelar()}>Cancelar importación y cargar otro PDF</Boton>
          {incompleta&&data.estado==='PENDIENTE_REVISION'&&<Boton type="button" className="boton-secundario" disabled={busy} onClick={()=>void reprocesar()}>Reprocesar PDF original</Boton>}
        </div>}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 pt-3"><p className="text-sm font-semibold">Revisión por categoría RF50</p>
          <div className="flex items-center gap-2"><button type="button" className="boton-secundario" disabled={pagina===1} onClick={()=>setPagina(pagina-1)}>Anterior</button><span className="text-sm">Página {pagina}/3</span><button type="button" className="boton-secundario" disabled={pagina===3} onClick={()=>setPagina(pagina+1)}>Siguiente</button></div></div>
        <div className="grid gap-2">{rf50.slice((pagina-1)*6,pagina*6).map(([cat,nombre,from,to])=>{
          const items=activas.filter(p=>drafts[p.id]?.categoriaId===cat||(!drafts[p.id]?.categoriaId&&p.numero>=from&&p.numero<=to));
          const ordenes=new Set(items.map(p=>drafts[p.id]?.orden).filter(n=>typeof n==='number'&&n>=from&&n<=to));
          const indice=Math.min(indices[cat]??0,Math.max(0,items.length-1));const proposal=items[indice];const state=proposal?drafts[proposal.id]:undefined;
          return <details key={cat} className="rounded-md border border-slate-200 bg-white p-2 sm:p-3">
            <summary className="flex min-h-11 cursor-pointer flex-wrap items-center justify-between gap-2 rounded bg-slate-50 px-2 py-2 font-semibold focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-700">
              <span>{nombre} · cuota {to-from+1}</span><span className="text-xs font-normal text-slate-700">Asignadas: {ordenes.size} · faltantes: {Math.max(0,to-from+1-ordenes.size)} · propuestas: {items.length}</span></summary>
            <div className="mt-2 border-t pt-3">{proposal&&state?<EditorPropuesta key={proposal.id} proposal={proposal} state={state} editar={c=>editar(proposal.id,c)} puedeDescartar={puedeDescartar} descartar={()=>void descartar(proposal.id)}/>
              :<p className="py-3 text-sm text-slate-600">No hay propuestas asignadas a esta categoría. Las propuestas adicionales pueden asignarse desde su sección.</p>}
              {items.length>1&&<div className="mt-2 flex items-center justify-between gap-2"><button type="button" className="boton-secundario" disabled={indice===0} onClick={()=>setIndices(x=>({...x,[cat]:indice-1}))}>Pregunta anterior</button>
                <span className="text-xs">Pregunta {items.length?indice+1:0} de {items.length}</span><button type="button" className="boton-secundario" disabled={indice>=items.length-1} onClick={()=>setIndices(x=>({...x,[cat]:indice+1}))}>Pregunta siguiente</button></div>}
            </div>
          </details>;
        })}</div>
        {adicionales.length>0&&<details className="rounded-md border border-amber-300 bg-amber-50 p-2 sm:p-3"><summary className="min-h-11 cursor-pointer py-2 font-semibold focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-700">Propuestas adicionales sin categoría · {adicionales.length}</summary>
          <div className="mt-2 border-t border-amber-200 pt-3">{adicionales[Math.min(indiceExtra,adicionales.length-1)]&&drafts[adicionales[Math.min(indiceExtra,adicionales.length-1)].id]&&<EditorPropuesta proposal={adicionales[Math.min(indiceExtra,adicionales.length-1)]} state={drafts[adicionales[Math.min(indiceExtra,adicionales.length-1)].id]} editar={c=>editar(adicionales[Math.min(indiceExtra,adicionales.length-1)].id,c)} puedeDescartar={puedeDescartar} descartar={()=>void descartar(adicionales[Math.min(indiceExtra,adicionales.length-1)].id)}/>}
            {adicionales.length>1&&<div className="mt-2 flex items-center justify-between gap-2"><button type="button" className="boton-secundario" disabled={indiceExtra===0} onClick={()=>setIndiceExtra(n=>n-1)}>Propuesta anterior</button><span className="text-xs">{indiceExtra+1} de {adicionales.length}</span><button type="button" className="boton-secundario" disabled={indiceExtra>=adicionales.length-1} onClick={()=>setIndiceExtra(n=>n+1)}>Propuesta siguiente</button></div>}
          </div></details>}
        {descartadas.length>0&&<details className="rounded border border-slate-200 bg-slate-50 px-3"><summary className="min-h-11 cursor-pointer py-2 text-sm font-semibold">Propuestas descartadas · {descartadas.length}</summary><ul className="grid gap-1 border-t py-2 text-sm">{descartadas.map(p=><li key={p.id}>Propuesta {p.numero} · página {p.paginaInicio??'—'} · revisión registrada</li>)}</ul></details>}
      </>}
      {soloLectura&&<Estado>Administrador General: consulta global de solo lectura. No puede revisar, descartar ni confirmar preguntas.</Estado>}
    </>}
  </section>;
}

function EditorPropuesta({proposal,state,editar,puedeDescartar,descartar}:{proposal:Propuesta;state:Revision;editar:(c:Partial<Revision>)=>void;puedeDescartar:boolean;descartar:()=>void}){
  const warn=state.contenido.avisosExtraccion??[];
  return <article className="grid gap-2 rounded border border-slate-200 p-2 sm:p-3" aria-label={`Propuesta ${proposal.numero}`}>
    <div className="flex flex-wrap items-center justify-between gap-2"><strong className="text-sm">Propuesta {proposal.numero}{proposal.contenido.numeroDocumento?` · número leído ${proposal.contenido.numeroDocumento}`:''} · página {proposal.paginaInicio??'—'}</strong>
      {puedeDescartar&&<Boton type="button" className="boton-secundario" onClick={descartar}>Descartar propuesta</Boton>}</div>
    {!!warn.length&&<Estado tipo="error"><strong>Advertencias sin resolver:</strong> {warn.join(' ')}</Estado>}
    <label className="grid gap-1 text-sm font-semibold">Posición RF50<select className="campo" value={state.orden>=1&&state.orden<=100?state.orden:''} onChange={e=>{const order=Number(e.currentTarget.value);editar({orden:order,categoriaId:categoriaDe(order)?.[0]??''})}}>
      <option value="">Sin asignar</option>{Array.from({length:100},(_,i)=>i+1).map(n=><option key={n} value={n}>{n} · {categoriaDe(n)?.[1]}</option>)}</select></label>
    <label className="grid gap-1 text-sm font-semibold">Enunciado<textarea rows={3} className="campo min-h-0 resize-y" value={state.contenido.enunciado} onChange={e=>editar({contenido:{...state.contenido,enunciado:e.currentTarget.value}})}/></label>
    {state.contenido.visuales?.enunciado&&<ElementosVisuales elementos={state.contenido.visuales.enunciado}/>}
    <fieldset className="grid gap-1.5"><legend className="mb-1 text-sm font-semibold">Alternativas y clave correcta confirmada por el AS</legend>
      {(['A','B','C','D','E'] as Letra[]).map(letter=>{const seleccionada=state.claveConfirmada===letter;return <div key={letter} className={`grid gap-1 rounded border p-2 sm:grid-cols-[minmax(0,1fr)_auto] ${seleccionada?'border-emerald-500 bg-emerald-50':'border-slate-200 bg-white'}`}>
        <label className="grid min-w-0 grid-cols-[1.75rem_minmax(0,1fr)] items-start gap-2 text-sm"><strong className="pt-2">{letter}.</strong><textarea rows={2} className="campo min-h-0 resize-y py-1.5" aria-label={`Alternativa ${letter}`} value={state.contenido.alternativas[letter]??''} onChange={e=>editar({contenido:{...state.contenido,alternativas:{...state.contenido.alternativas,[letter]:e.currentTarget.value}}})}/></label>
        <label className={`flex min-h-11 items-center gap-2 rounded px-2 text-xs font-semibold ${seleccionada?'text-emerald-900':'text-slate-700'}`}><input type="radio" name={`clave-confirmada-${proposal.id}`} value={letter} checked={seleccionada} onChange={()=>editar({claveConfirmada:letter})}/>{seleccionada?'Correcta confirmada':'Confirmar como correcta'}</label>
        <div className="sm:col-span-2"><VisualesAlternativas visuales={state.contenido.visuales} letra={letter}/></div>
      </div>})}
    </fieldset>
    <p className="text-xs text-slate-700">Clave detectada por el extractor: <strong>{proposal.claveDetectada??'no detectada'}</strong>. Es una sugerencia y no se considera validada hasta que el AS la confirme.</p>
    <label className="flex min-h-11 items-start gap-2 text-sm"><input type="checkbox" checked={state.revisionExplicita} onChange={e=>editar({revisionExplicita:e.currentTarget.checked})}/>Confirmo que revisé el enunciado y las cinco alternativas contra el PDF original.</label>
    {warn.length>0&&<label className="flex min-h-11 items-start gap-2 text-sm"><input type="checkbox" checked={state.advertenciasResueltas} onChange={e=>editar({advertenciasResueltas:e.currentTarget.checked})}/>Contrasté el original y resolví las advertencias para esta propuesta.</label>}
    {state.orden>0&&state.categoriaId&&<p className="text-xs text-slate-600">Categoría actual: {categoriaDe(state.orden)?.[1]??state.categoriaId} · posición {state.orden}</p>}
  </article>;
}
