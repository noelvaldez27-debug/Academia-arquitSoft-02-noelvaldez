import type { AlmacenArchivos } from '../../../compartido/aplicacion/almacen-archivos';
import type { ExtractorDeTextoPort } from './extractor-de-texto.port';
import type { MaterialExtraccionRepository, CandidataMaterial } from './extraccion-material.port';
import type { OcrMaterialPort } from './ocr-material.port';
import { marcadorExtraccion } from './marcador-extraccion';

const MAX_PREGUNTAS = 500;
const mimeDocx = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
export const VERSION_EXTRACTOR_MATERIAL = 'pdf-spatial-2';

function quitarEncabezadosRepetidos(texto:string):string {
  const paginas:{marcador:string;lineas:string[]}[]=[];let paginaActual:{marcador:string;lineas:string[]}|undefined;
  for(const linea of texto.replace(/\r\n?/g,'\n').split('\n')){
    const m=/^\[\[EVALUA-REVISION:([A-Za-z0-9+/=]+)\]\]$/.exec(linea.trim());
    if(m){try{const d=JSON.parse(Buffer.from(m[1],'base64').toString('utf8')) as Record<string,unknown>;
      if(d.tipo==='pagina'&&Number.isInteger(d.numero)){paginaActual={marcador:linea,lineas:[]};paginas.push(paginaActual);continue;}}catch{/* marcador inválido */}}
    if(paginaActual)paginaActual.lineas.push(linea);else if(paginas.length===0)paginas.push({marcador:'',lineas:[linea]});else paginas[paginas.length-1].lineas.push(linea);
  }
  if(paginas.length<2)return texto;
  const canon=(s:string)=>s.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/\d+/g,'#').replace(/\s+/g,' ').trim();
  const cabeceras=new Map<string,Set<number>>();
  paginas.forEach((p,i)=>p.lineas.map(x=>x.trim()).filter(Boolean).slice(0,6).forEach(l=>{
    if(/^\d{1,3}\s*[.)\-:]|^[A-E]\s*[).:\-]/i.test(l))return;
    const k=canon(l);if(k.length>3){const set=cabeceras.get(k)??new Set<number>();set.add(i);cabeceras.set(k,set);}}));
  const repetidas=new Set([...cabeceras].filter(([,v])=>v.size>=2).map(([k])=>k));
  return paginas.map(p=>{
    const significativas=p.lineas.map(x=>x.trim()).filter(Boolean);const posiciones=new Set<string>();
    for(const l of significativas.slice(0,2))if(/^\d{1,3}$/.test(l))posiciones.add(l);
    for(const l of significativas.slice(-2))if(/^\d{1,3}$/.test(l))posiciones.add(l);
    let visibles=0;
    const lineas=p.lineas.filter(l=>{const t=l.trim();if(!t)return true;const k=canon(t);
      if(repetidas.has(k)&&visibles<6){visibles++;return false;} if(posiciones.has(t))return false;visibles++;return true;});
    return [p.marcador,...lineas].filter(Boolean).join('\n');
  }).join('\n');
}

export class ErrorProcesamientoMaterial extends Error {
  constructor(readonly tokenExtraccion: string|null) { super('Falló la extracción local del material.'); }
}

export function analizarTextoMaterial(texto: string, generarId: () => string): {
  candidatas: CandidataMaterial[]; observaciones: string[];
} {
  type Borrador = { numero: number; pagina: number|null; enunciado: string[]; alternativas: Record<string,string>; clavesMarcadas:string[];
    visuales: Record<string, unknown[]>; observaciones: string[]; visualAmbiguo:boolean };
  texto=quitarEncabezadosRepetidos(texto);
  const borradores: Borrador[] = [];
  const answerKeys = new Map<number,string>();
  const globales: string[] = [];
  const visualesPendientes:{pagina:number;restantes:number;ref:Record<string,unknown>}[]=[];
  const visualesPorNumero=new Map<number,Record<string,unknown>[]>();
  let ultimoDiagrama:Record<string,unknown>|undefined, ultimoDiagramaPagina:number|undefined;
  let pagina: number|null = null, actual: Borrador|undefined, alternativa: string|undefined, enClave = false;
  for (const raw of texto.replace(/\r\n?/g,'\n').split('\n')) {
    const linea = raw.trim();
    const marcador = /^\[\[EVALUA-REVISION:([A-Za-z0-9+/=]+)\]\]$/.exec(linea);
    if (marcador) {
      try {
        const v = JSON.parse(Buffer.from(marcador[1],'base64').toString('utf8')) as Record<string,unknown>;
        if (v.tipo==='pagina' && Number.isInteger(v.numero)) { pagina=Number(v.numero); continue; }
        if (v.tipo==='aviso' && typeof v.texto==='string') { (actual?.observaciones??globales).push(v.texto.slice(0,240)); continue; }
        if (v.tipo==='visual-pagina' && Number.isInteger(v.numero)) {
          const numero=Number(v.numero);
          visualesPendientes.push({pagina:numero,restantes:v.vincularPagina===true?MAX_PREGUNTAS:2,ref:{id:`pagina-original-${numero}`,tipo:'pagina-original',pagina:numero,compartida:true,
            ...(Number.isInteger(v.imagenes)&&Number(v.imagenes)>0?{imagenes:v.imagenes}:{}),
            ...(Number.isInteger(v.tablasDetectadas)&&Number(v.tablasDetectadas)>0?{tablasDetectadas:v.tablasDetectadas}:{})}});
          globales.push(`Se conservó una referencia visual compartida a la página ${numero}; valida manualmente qué preguntas o alternativas usan ese elemento.`);
          continue;
        }
        if(v.tipo==='visual-compartido'&&typeof v.datos==='string'&&typeof v.mime==='string'&&Array.isArray(v.preguntas)){
          const ref:Record<string,unknown>={tipo:'imagen',mime:v.mime,datos:v.datos,pagina:Number(v.pagina),compartida:true,
            id:`diagrama-${String(v.id??v.pagina)}`,textoAlternativo:`Diagrama original recortado de la página ${v.pagina}; asociación pendiente de validación.`};
          ultimoDiagrama=ref;ultimoDiagramaPagina=Number(v.pagina);
          for(const n of v.preguntas)if(Number.isInteger(n)){const lista=visualesPorNumero.get(Number(n))??[];lista.push(ref);visualesPorNumero.set(Number(n),lista);}
          continue;
        }
        if (actual && ['imagen','tabla'].includes(String(v.tipo))) {
          const lista=actual.visuales[actual.alternativas[alternativa??''] ? (alternativa??'enunciado') : 'enunciado']??[];
          lista.push(v); actual.visuales[alternativa??'enunciado']=lista; continue;
        }
      } catch { /* un marcador malformado nunca se convierte en contenido */ }
      continue;
    }
    if (!linea) continue;
    const claveDirecta=/^(?:clave|respuesta\s+correcta)\s*[:=-]\s*([A-E])\s*$/i.exec(linea);
    if(claveDirecta&&actual){answerKeys.set(actual.numero,claveDirecta[1].toUpperCase());actual=undefined;alternativa=undefined;continue;}
    if (/^(?:claves?|respuestas?|solucionario)\b/i.test(linea)) { enClave=true; actual=undefined; alternativa=undefined; continue; }
    if (enClave) {
      const k=/^(\d{1,3})\s*[.)=:\-]?\s*([A-E])(?:\s|$)/i.exec(linea);
      if (k) answerKeys.set(Number(k[1]),k[2].toUpperCase());
      continue;
    }
    const pregunta=/^(?:pregunta\s*)?(\d{1,3})\s*[.)\-:]\s*(.*)$/i.exec(linea);
    if (pregunta) {
      actual={numero:Number(pregunta[1]),pagina,enunciado:pregunta[2]?[pregunta[2]]:[],alternativas:{},clavesMarcadas:[],visuales:{},observaciones:[],visualAmbiguo:false};
      const vinculados=[...(visualesPorNumero.get(actual.numero)??[])];
      if(!vinculados.length&&/\b(?:diagrama|figura|gr[aá]fico)\s+(?:anterior|previo|precedente)\b/i.test(pregunta[2]??'')&&ultimoDiagrama){
        vinculados.push(ultimoDiagrama);actual.observaciones.push(`Se vinculó un diagrama compartido de la página ${ultimoDiagramaPagina}; confirma que corresponde a esta pregunta.`);
      }
      if(vinculados.length){actual.visuales.enunciado=vinculados;actual.visualAmbiguo=true;actual.observaciones.push('El elemento visual se asocia como referencia original; valida su relación exacta con el enunciado y las alternativas.');}
      else if(/\b(?:diagrama|figura|gr[aá]fico|imagen)\b/i.test(pregunta[2]??'')){actual.visualAmbiguo=true;actual.observaciones.push('El enunciado requiere un elemento visual que no pudo asociarse automáticamente.');}
      for(const ref of visualesPendientes.filter(x=>x.pagina===pagina&&x.restantes>0)){
        const lista=actual.visuales.enunciado??=[];
        if(!lista.some(x=>typeof x==='object'&&x!==null&&(x as {tipo?:string;pagina?:number}).tipo==='pagina-original'&&(x as {pagina?:number}).pagina===ref.pagina))lista.push(ref.ref);
        actual.visualAmbiguo=true;
        actual.observaciones.push(`Referencia visual compartida de la página ${ref.pagina}; confirma su asociación con esta pregunta y sus alternativas.`);ref.restantes-=1;
      }
      borradores.push(actual); alternativa=undefined; continue;
    }
    const opcion=/^([A-E])\s*[).:\-]\s*(.*)$/i.exec(linea);
    if (opcion && actual) {
      const letra=opcion[1].toUpperCase();
      if (actual.alternativas[letra]!==undefined) actual.observaciones.push(`La alternativa ${letra} aparece repetida.`);
      const marcada=/\s*(?:\[(?:correcta|clave)\]|\((?:correcta|clave)\)|✓)\s*$/i.test(opcion[2]);
      actual.alternativas[letra]=opcion[2].replace(/\s*(?:\[(?:correcta|clave)\]|\((?:correcta|clave)\)|✓)\s*$/i,'');
      if(marcada)actual.clavesMarcadas.push(letra);alternativa=letra;continue;
    }
    // Los rótulos cortos (números/letras) de diagramas vectoriales se mezclaban
    // con la última alternativa. Se conserva la página fuente y se solicita
    // asociación humana, sin convertir los rótulos en texto de respuesta.
    const tokens=linea.replace(/[()[\],.;:]/g,' ').trim().split(/\s+/);
    const rotulosVectoriales=tokens.length>=2&&tokens.filter(x=>/^\d+(?:[.,]\d+)?$/.test(x)).length>=2&&
      tokens.every(x=>/^(?:\d+(?:[.,]\d+)?|[A-Z])$/i.test(x));
    if(rotulosVectoriales){
      if(pagina!==null){visualesPendientes.push({pagina,restantes:2,ref:{id:`pagina-original-${pagina}`,tipo:'pagina-original',pagina,compartida:true}});
        globales.push(`Se detectaron rótulos gráficos en la página ${pagina}; se excluyeron de las alternativas y la referencia queda pendiente de asociación humana.`);}
      alternativa=undefined;continue;
    }
    if (actual) {
      if (alternativa) actual.alternativas[alternativa]=[actual.alternativas[alternativa],linea].filter(Boolean).join('\n');
      else actual.enunciado.push(linea);
    }
  }
  const conteos=new Map<number,number>(); for(const b of borradores)conteos.set(b.numero,(conteos.get(b.numero)??0)+1);
  const candidatas:CandidataMaterial[]=[];
  const visualesCompartidosEmitidos=new Set<string>();
  for(const b of borradores.slice(0,MAX_PREGUNTAS)) {
    const letras=Object.keys(b.alternativas);
    // Evita clasificar encabezados teóricos numerados como preguntas; una pregunta
    // candidata debe tener al menos dos alternativas detectadas.
    if(letras.length<2 && !/[?¿]$/.test(b.enunciado.join(' ').trim())) continue;
    const repetida=(conteos.get(b.numero)??0)>1||b.clavesMarcadas.length>1;
    const faltan=['A','B','C','D','E'].filter(x=>!b.alternativas[x]?.trim());
    const clave=answerKeys.get(b.numero)??(b.clavesMarcadas.length===1?b.clavesMarcadas[0]:null);
    const estado:CandidataMaterial['estado']=repetida?'AMBIGUA':faltan.length?'INCOMPLETA':b.visualAmbiguo?'AMBIGUA':!clave?'SIN_CLAVE':'COMPLETA';
    const observaciones=[...b.observaciones];
    if(repetida)observaciones.push(`El número ${b.numero} aparece más de una vez en el documento.`);
    if(faltan.length)observaciones.push(`Faltan alternativas ${faltan.join(', ')}.`);
    if(!clave)observaciones.push('No se detectó una clave explícita; no se infiere respuesta correcta.');
    const visuales={...b.visuales};
    for(const [seccion,elementos] of Object.entries(visuales))visuales[seccion]=elementos.map(raw=>{
      if(!raw||typeof raw!=='object')return raw;const v=raw as Record<string,unknown>;
      if(v.tipo!=='imagen'||typeof v.id!=='string'||!v.id.startsWith('diagrama-')||typeof v.datos!=='string')return raw;
      if(!visualesCompartidosEmitidos.has(v.id)){visualesCompartidosEmitidos.add(v.id);return raw;}
      const {datos:_omitido,...referencia}=v;return {...referencia,tipo:'referencia-compartida'};
    });
    candidatas.push({id:generarId(),materialId:'',numero:b.numero,pagina:b.pagina,estado,
      contenido:{enunciado:b.enunciado.join('\n').trim(),alternativas:b.alternativas,visuales},
      claveDetectada:clave,claveExplicita:Boolean(clave),observaciones});
  }
  if(borradores.length>MAX_PREGUNTAS)globales.push(`Se alcanzó el límite de ${MAX_PREGUNTAS} preguntas por documento.`);
  if(!candidatas.length)globales.push('No se detectó una estructura inequívoca de pregunta con alternativas; el original se conserva para consulta.');
  if(borradores.some(b=>b.visuales.enunciado?.length||Object.keys(b.visuales).some(k=>k!=='enunciado'))) {
    globales.push('Verifica la asociación y legibilidad de las imágenes, fórmulas, tablas y diagramas contra el original.');
  }
  return {candidatas,observaciones:[...new Set(globales)]};
}

export class ProcesarExtraccionMaterialUseCase {
  constructor(private readonly repo: MaterialExtraccionRepository,
    private readonly archivos: Pick<AlmacenArchivos,'obtener'>,
    private readonly extractores: Record<string,ExtractorDeTextoPort>,
    private readonly ocr: OcrMaterialPort,
    private readonly generarId:()=>string) {}

  async ejecutar(id:string):Promise<void> {
    const fuente=await this.repo.reclamar(id); if(!fuente)return;
    try {
      const archivo=await this.archivos.obtener(fuente.archivoRuta);
      const extractor=this.extractores[fuente.mime];
      let texto='';
      if(fuente.mime==='image/jpeg'||fuente.mime==='image/png') {
        texto=[marcadorExtraccion({tipo:'pagina',numero:1}),await this.ocr.reconocer(archivo),
          marcadorExtraccion({tipo:'aviso',texto:'Texto OCR; verifica manualmente símbolos, columnas y alternativas contra la imagen original.'})].join('\n');
      } else if(fuente.mime==='application/pdf') {
        texto=extractor?.extraerParaPreguntas?await extractor.extraerParaPreguntas(archivo):await extractor?.extraer(archivo)??'';
      } else if(extractor) texto=extractor.extraerParaPreguntas?await extractor.extraerParaPreguntas(archivo):await extractor.extraer(archivo);
      else throw new Error('Formato de material no disponible.');
      const resultado=analizarTextoMaterial(texto,this.generarId);
      for(const c of resultado.candidatas)c.materialId=id;
      const observaciones=[...resultado.observaciones,...resultado.candidatas.flatMap(c=>c.observaciones)];
      const estado=resultado.candidatas.length&&resultado.candidatas.every(c=>c.estado==='COMPLETA')&&!observaciones.length?'PROCESADO':'CON_OBSERVACIONES';
      await this.repo.guardar(id,fuente.tokenExtraccion,resultado.candidatas,estado,observaciones.length?observaciones.slice(0,20).join(' '):null,VERSION_EXTRACTOR_MATERIAL);
    } catch {
      throw new ErrorProcesamientoMaterial(fuente.tokenExtraccion);
    }
  }
  reprogramar(id:string,token:string):Promise<void>{return this.repo.reprogramar(id,token);}
  fallar(id:string,token:string):Promise<void>{return this.repo.fallar(id,token,'No se pudo procesar el material tras los reintentos permitidos. El original se conserva.');}
}
