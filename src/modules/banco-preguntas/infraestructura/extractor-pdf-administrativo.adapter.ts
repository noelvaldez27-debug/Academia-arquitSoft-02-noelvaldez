import { createHash } from 'node:crypto';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { createCanvas, loadImage } from '@napi-rs/canvas';
import { PDFParse } from 'pdf-parse';
import { marcadorExtraccion } from './marcador-extraccion';
import type { OcrMaterialPort } from '../aplicacion/ocr-material.port';

const MAX_PAGINAS = 300;
const MAX_TIEMPO_MS = 300_000;
const MAX_BYTES_TEXTO = 10_000_000;
const MAX_BYTES_RECORTE = 500_000;
const ANCHO_CAPTURA = 1200;
const ANCHO_CAPTURA_OCR = 2600;
type ElementoTextoPdf={str:string;transform:number[];width:number;height:number};
type GrupoRotulos={elementos:ElementoTextoPdf[];numeros:number;letras:number};

async function cargarPdfJs():Promise<{pdfjs:any;standardFontDataPath:string}>{
  const archivo=require.resolve('pdfjs-dist/legacy/build/pdf.mjs');
  const importar=new Function('url','return import(url)') as (url:string)=>Promise<any>;
  // En Node PDF.js lee sus recursos estándar con fs.readFile, no con fetch.
  // Por eso standardFontDataUrl debe ser una ruta nativa con separador final,
  // no una URL file:// (que falla en Windows y Linux).
  const standardFontDataPath=`${path.resolve(path.dirname(archivo),'../../standard_fonts').split(path.sep).join('/')}/`;
  return {pdfjs:await importar(pathToFileURL(archivo).href),standardFontDataPath};
}
function gruposDeRotulos(elementos:ElementoTextoPdf[]):GrupoRotulos[]{
  const cortos=elementos.filter(x=>x.str.trim().length<=4&&/^(?:[A-Z]|\d{1,3}(?:[.,]\d+)?|∅)$/i.test(x.str.trim()))
    .sort((a,b)=>b.transform[5]-a.transform[5]||a.transform[4]-b.transform[4]);
  const grupos:GrupoRotulos[][]=[];
  for(const x of cortos){let destino:GrupoRotulos[]|undefined;
    for(const g of grupos){const ys=g.flatMap(v=>v.elementos.map(e=>e.transform[5]));const xs=g.flatMap(v=>v.elementos.map(e=>e.transform[4]));
      if(Math.min(...ys)-x.transform[5]<=65&&x.transform[5]-Math.max(...ys)<=65&&Math.max(...xs,x.transform[4])-Math.min(...xs,x.transform[4])<=300){destino=g;break;}}
    if(!destino){destino=[];grupos.push(destino);}destino.push({elementos:[x],numeros:/^\d/.test(x.str.trim())?1:0,letras:/^[A-Z]$/i.test(x.str.trim())?1:0});
  }
  return grupos.filter(g=>{const todos=g.flatMap(x=>x.elementos);return g.reduce((n,x)=>n+x.numeros,0)>=2&&g.reduce((n,x)=>n+x.letras,0)>=2&&
    Math.max(...todos.map(x=>x.transform[4]))-Math.min(...todos.map(x=>x.transform[4]))>=25;})
    .map(g=>({elementos:g.flatMap(x=>x.elementos),numeros:g.reduce((n,x)=>n+x.numeros,0),letras:g.reduce((n,x)=>n+x.letras,0)}));
}
function firmaRotulos(g:GrupoRotulos):Set<string>{
  const porLinea=new Map<number,ElementoTextoPdf[]>();for(const e of g.elementos){const y=Math.round(e.transform[5]);const a=porLinea.get(y)??[];a.push(e);porLinea.set(y,a);}
  return new Set([...porLinea.values()].map(a=>a.sort((x,y)=>x.transform[4]-y.transform[4]).map(x=>x.str.trim()).join(' ').replace(/\s+/g,' ').toLocaleUpperCase()));
}

/** Extrae texto por página, filtra rótulos repetidos y conserva recortes vectoriales con coordenadas. */
export class ExtractorPdfAdministrativoAdapter {
  constructor(private readonly ocr: OcrMaterialPort) {}

  async extraer(contenido: Buffer): Promise<string> {
    const {pdfjs,standardFontDataPath}=await cargarPdfJs();
    const parser = new PDFParse({ data: new Uint8Array(contenido), isEvalSupported: false,
      standardFontDataUrl: standardFontDataPath });
    const inicio = Date.now();
    let documento:any;
    try {
      const info = await parser.getInfo();
      if (info.total < 1 || info.total > MAX_PAGINAS) throw new Error(`El PDF debe tener entre 1 y ${MAX_PAGINAS} páginas.`);
      documento=await pdfjs.getDocument({data:new Uint8Array(contenido),isEvalSupported:false,disableWorker:true,
        standardFontDataUrl:standardFontDataPath}).promise;
      const paginas: string[] = [];
      for (let numero = 1; numero <= info.total; numero += 1) {
        if (Date.now() - inicio > MAX_TIEMPO_MS) throw new Error('El procesamiento del PDF excedió cinco minutos.');
        const paginaPdf=await documento.getPage(numero);
        const textContent=await paginaPdf.getTextContent();
        const items:ElementoTextoPdf[]=(textContent.items as any[]).filter((x:any):x is ElementoTextoPdf=>'str' in x&&Boolean(x.str.trim()));
        const texto = (await parser.getText({ partial: [numero] })).pages[0]?.text.trim() ?? '';
        let reconocido = texto;
        if (texto.replace(/\s/g, '').length < 18) {
          const render = (await parser.getScreenshot({ partial: [numero], desiredWidth: ANCHO_CAPTURA_OCR, imageBuffer: true })).pages[0];
          if (!render || render.data.length > 2_000_000) reconocido += `\n${marcadorExtraccion({ tipo: 'aviso', texto: `La página ${numero} no pudo rasterizarse dentro del límite; conserva el original para revisión.` })}`;
          else {
            reconocido = await this.ocr.reconocer(Buffer.from(render.data));
            if (reconocido) reconocido += `\n${marcadorExtraccion({ tipo: 'aviso', texto: `Texto OCR de la página ${numero}; verifica manualmente preguntas, alternativas y símbolos contra el original.` })}`;
          }
        }
        const imagenes=await parser.getImage({partial:[numero],imageDataUrl:false,imageBuffer:false,imageThreshold:0});
        const tablas=await parser.getTable({partial:[numero]});
        const celdas=tablas.pages[0]?.tables??[];const hayImagenes=(imagenes.pages[0]?.images.length??0)>0;
        const visual=hayImagenes||celdas.length?marcadorExtraccion({tipo:'visual-pagina',numero,vincularPagina:true,
          imagenes:hayImagenes?(imagenes.pages[0]?.images.length??0):0,tablasDetectadas:celdas.length}):'';

        for(const grupo of gruposDeRotulos(items)){
          const ys=grupo.elementos.map(x=>x.transform[5]),xs=grupo.elementos.map(x=>x.transform[4]);
          const candidatos=items.flatMap(x=>{const m=/^\s*(\d{1,3})\s*[.)-:]\s*/.exec(x.str);return m&&x.transform[5]<Math.min(...ys)?[{numero:Number(m[1]),y:x.transform[5]}]:[];})
            .sort((a,b)=>b.y-a.y).slice(0,2).map(x=>x.numero);
          if(!candidatos.length)continue;
          const scale=ANCHO_CAPTURA/paginaPdf.view[2];
          const left=Math.max(0,Math.floor((Math.min(...xs)-50)*scale));
          // No incluir el renglón previo (que puede contener claves marcadas); el margen inferior
          // cubre las curvas del diagrama aunque sus etiquetas queden en su mitad superior.
          const top=Math.max(0,Math.floor((paginaPdf.view[3]-Math.max(...ys)-15)*scale));
          const right=Math.min(ANCHO_CAPTURA,Math.ceil((Math.max(...xs)+50)*scale));
          const heightPagina=paginaPdf.view[3]-paginaPdf.view[1];
          const screenHeight=Math.ceil(heightPagina*scale);
          const bottom=Math.min(screenHeight,Math.ceil((paginaPdf.view[3]-Math.min(...ys)+45)*scale));
          const screenshot=(await parser.getScreenshot({partial:[numero],desiredWidth:ANCHO_CAPTURA,imageBuffer:true})).pages[0];
          if(!screenshot||right<=left||bottom<=top||right-left>1200||bottom-top>800)continue;
          const original=await loadImage(Buffer.from(screenshot.data));const canvas=createCanvas(right-left,bottom-top);
          canvas.getContext('2d').drawImage(original,left,top,right-left,bottom-top,0,0,right-left,bottom-top);
          const recorte=canvas.toBuffer('image/png');if(recorte.length>MAX_BYTES_RECORTE)continue;
          const hash=createHash('sha256').update(recorte).digest('hex');const marker=marcadorExtraccion({tipo:'visual-compartido',id:hash,pagina:numero,
            preguntas:candidatos,mime:'image/png',datos:recorte.toString('base64')});
          const firmas=firmaRotulos(grupo);const lineas=reconocido.split('\n');const destino=lineas.findIndex(l=>{
            const m=/^\s*(\d{1,3})\s*[.)-:]\s*/.exec(l);return m&&Number(m[1])===candidatos[0];});
          const filtradas=lineas.filter(l=>!firmas.has(l.trim().replace(/\s+/g,' ').toLocaleUpperCase()));
          if(destino>=0){const i=filtradas.findIndex(l=>{const m=/^\s*(\d{1,3})\s*[.)-:]\s*/.exec(l);return m&&Number(m[1])===candidatos[0];});filtradas.splice(Math.max(i,0),0,marker);}
          else filtradas.unshift(marker);
          reconocido=filtradas.join('\n');
        }
        const paginaFinal=[marcadorExtraccion({tipo:'pagina',numero}),...(visual?[visual]:[]),reconocido];
        if(Buffer.byteLength([...paginas,paginaFinal.join('\n')].join('\n'),'utf8')>MAX_BYTES_TEXTO)throw new Error('La extracción PDF supera el límite de texto permitido.');
        paginas.push(...paginaFinal);
      }
      return paginas.filter(Boolean).join('\n');
    } finally { await documento?.destroy(); await parser.destroy(); }
  }
}
