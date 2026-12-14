import PDFDocument from 'pdfkit';
import { ExtractorPdfAdministrativoAdapter } from './extractor-pdf-administrativo.adapter';
import { proponerPreguntasDesdeTextoLocal } from '../aplicacion/procesar-entrega-preguntas.use-case';
import { analizarTextoMaterial } from '../aplicacion/procesar-extraccion-material.use-case';

function pdf(texto: string, imagen?: Buffer): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const documento = new PDFDocument({ margin: 40 }); const partes: Buffer[] = [];
    documento.on('data', parte => partes.push(Buffer.from(parte)));
    documento.on('end', () => resolve(Buffer.concat(partes))); documento.on('error', reject);
    if (texto) documento.text(texto);
    if (imagen) { if (texto) documento.addPage(); documento.image(imagen, 40, 80, { width: 240 }); }
    documento.end();
  });
}
function pdfDosColumnas():Promise<Buffer>{return new Promise((resolve,reject)=>{const documento=new PDFDocument({margin:30});const partes:Buffer[]=[];
  documento.on('data',p=>partes.push(Buffer.from(p)));documento.on('end',()=>resolve(Buffer.concat(partes)));documento.on('error',reject);
  documento.fontSize(8).text('1. ¿Columna izquierda?\nA) A\nB) B\nC) C\nD) D\nE) E',40,40,{width:220});
  documento.fontSize(8).text('2. ¿Columna derecha?\nA) F\nB) G\nC) H\nD) I\nE) J',320,40,{width:220});documento.end();});}
function pdfConEncabezadosYDiagramaCompartido():Promise<Buffer>{return new Promise((resolve,reject)=>{const d=new PDFDocument({size:'A4',margin:0});const partes:Buffer[]=[];
  d.on('data',p=>partes.push(Buffer.from(p)));d.on('end',()=>resolve(Buffer.concat(partes)));d.on('error',reject);
  const cabecera=()=>{d.fontSize(9).text('Material sintético 1',42,20).text('Curso común',48,52).text('Instrucciones de práctica',48,70).fontSize(8).text('Página de prueba',42,820);};
  cabecera();d.fontSize(10).text('10. Pregunta de referencia para un resultado fuera de los conjuntos?',48,240);
  for(const [i,s] of ['A) uno','B) dos','C) tres','D) cuatro','E) 6'].entries())d.text(s,48,270+i*20);
  d.save().lineWidth(1).circle(180,465,60).stroke().circle(235,465,60).stroke().restore();
  d.fontSize(11).text('A',145,395).text('B',245,395).text('8',145,440).text('5',190,440).text('6',245,440);
  d.fontSize(10).text('11. Observe el diagrama. ¿Cuántos hay en ambos?',48,555);
  for(const [i,s] of ['A) ocho','B) seis','C) cinco','D) diecinueve','E) once'].entries())d.text(s,48,580+i*18);
  d.text('12. Según el diagrama, ¿cuántos pertenecen solo a A?',48,690);
  for(const [i,s] of ['A) cinco','B) ocho','C) seis','D) trece','E) diecinueve'].entries())d.text(s,48,712+i*18);
  d.addPage();cabecera();d.fontSize(10).text('13. Según el diagrama anterior, ¿cuál es la unión?',48,240);
  for(const [i,s] of ['A) trece','B) once','C) catorce','D) diecinueve','E) seis'].entries())d.text(s,48,270+i*18);d.end();});}

const imagenSintetica = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/wioAAAAASUVORK5CYII=', 'base64');
const pregunta = '1. ¿Cuánto es 2 + 2?\nA) 1\nB) 2\nC) 3\nD) 4\nE) 5';

test('extrae PDF digital por páginas y crea una propuesta con referencia de página y clave nula', async () => {
  const ocr = { reconocer: jest.fn() };
  const texto = await new ExtractorPdfAdministrativoAdapter(ocr).extraer(await pdf(pregunta));
  const propuestas = proponerPreguntasDesdeTextoLocal(texto, () => 'pregunta-pdf-digital-sintetica');
  expect(ocr.reconocer).not.toHaveBeenCalled();
  expect(propuestas).toHaveLength(1);
  expect(propuestas[0].contenido).toMatchObject({ paginaInicio: 1, correcta: null,
    alternativas: { A: '1', B: '2', C: '3', D: '4', E: '5' } });
});

test('carga fuentes estándar desde la ruta nativa de Node sin advertencias de PDF.js', async () => {
  const advertir = jest.spyOn(console, 'warn').mockImplementation(() => undefined);
  let mensajes = '';
  try {
    await new ExtractorPdfAdministrativoAdapter({ reconocer: jest.fn() }).extraer(await pdf(pregunta));
    mensajes = advertir.mock.calls.flat().map(String).join('\n');
  } finally {
    advertir.mockRestore();
  }
  expect(mensajes).not.toMatch(/LiberationSans-Regular\.ttf|standardFontDataUrl|Unable to load font data/);
});

test('detecta página sin texto, solicita OCR local secuencial y advierte revisión humana', async () => {
  const ocr = { reconocer: jest.fn().mockResolvedValue(pregunta) };
  const texto = await new ExtractorPdfAdministrativoAdapter(ocr).extraer(await pdf('', imagenSintetica));
  const propuestas = proponerPreguntasDesdeTextoLocal(texto, () => 'pregunta-pdf-escaneado-sintetico');
  expect(ocr.reconocer).toHaveBeenCalledTimes(1);
  expect(ocr.reconocer.mock.calls[0][0]).toBeInstanceOf(Buffer);
  expect(propuestas).toHaveLength(1);
  expect(propuestas[0].contenido).toMatchObject({ paginaInicio: 1, correcta: null,
    avisosExtraccion: [expect.stringContaining('OCR de la página 1')] });
});

test('conserva advertencia para alternativas faltantes y no inventa contenido', () => {
  const propuestas = proponerPreguntasDesdeTextoLocal('1. Pregunta sintética incompleta\nA) uno\nB) dos', () => 'incompleta');
  expect(propuestas[0].contenido.alternativas).toEqual({ A: 'uno', B: 'dos' });
  expect(propuestas[0].contenido.avisosExtraccion).toEqual([expect.stringContaining('C, D, E')]);
  expect(propuestas[0].contenido).toMatchObject({ correcta: null });
});

test('omite las secciones sintéticas de claves y soluciones sin propagarlas a las propuestas', () => {
  const texto = `1. Pregunta ficticia
A) uno
B) dos
C) tres
D) cuatro
E) cinco
Clave correcta: C
Solución: explicación ficticia confidencial
2. Segunda pregunta ficticia
A) seis
B) siete
C) ocho
D) nueve
E) diez`;
  const propuestas = proponerPreguntasDesdeTextoLocal(texto, () => 'pregunta-segura');
  expect(propuestas).toHaveLength(2);
  expect(JSON.stringify(propuestas)).not.toContain('Clave correcta');
  expect(JSON.stringify(propuestas)).not.toContain('explicación ficticia');
  expect(propuestas.every(p => p.contenido.correcta === null)).toBe(true);
});

test('CA-BP22 procesa un PDF digital sintético representativo de 100 preguntas conservando numeración y cinco alternativas',async()=>{
  const cuerpo=Array.from({length:100},(_,i)=>`${i+1}. Pregunta sintética ${i+1}: calcula x²/2.\nA) A${i+1}\nB) B${i+1}\nC) C${i+1}\nD) D${i+1}\nE) E${i+1}`).join('\n');
  const texto=await new ExtractorPdfAdministrativoAdapter({reconocer:jest.fn()}).extraer(await pdf(cuerpo));
  let secuencia=0;const resultado=analizarTextoMaterial(texto,()=>`pdf-sintetico-${++secuencia}`);
  expect(resultado.candidatas).toHaveLength(100);
  expect(resultado.candidatas[0]).toMatchObject({numero:1,contenido:{alternativas:{A:'A1',B:'B1',C:'C1',D:'D1',E:'E1'}}});
  expect(resultado.candidatas[99]).toMatchObject({numero:100,contenido:{alternativas:{E:'E100'}},claveExplicita:false});
  expect(resultado.candidatas.every(c=>c.pagina!==null)).toBe(true);
});

test('CA-BP22 extrae preguntas sintéticas colocadas en dos columnas sin mezclar sus alternativas',async()=>{
  const texto=await new ExtractorPdfAdministrativoAdapter({reconocer:jest.fn()}).extraer(await pdfDosColumnas());
  const candidatas=analizarTextoMaterial(texto,()=> 'dos-columnas-sintetico').candidatas;
  expect(candidatas).toHaveLength(2);
  expect(candidatas[0]).toMatchObject({numero:1,contenido:{alternativas:{A:'A',E:'E'}}});
  expect(candidatas[1]).toMatchObject({numero:2,contenido:{alternativas:{A:'F',E:'J'}}});
});

test('CA-BP22 reproduce el PDF de referencia: filtra encabezados/pies, recorta el diagrama y lo comparte entre preguntas',async()=>{
  const buffer=await pdfConEncabezadosYDiagramaCompartido();
  const texto=await new ExtractorPdfAdministrativoAdapter({reconocer:jest.fn()}).extraer(buffer);
  let id=0;const r=analizarTextoMaterial(texto,()=>`vector-sintetico-${++id}`);
  expect(r.candidatas).toHaveLength(4);
  const diez=r.candidatas.find(c=>c.numero===10)!;
  expect((diez.contenido.alternativas as Record<string,string>).E).toBe('6');
  expect(JSON.stringify(r.candidatas)).not.toContain('Instrucciones de práctica');
  for(const numero of [11,12,13]){
    const c=r.candidatas.find(x=>x.numero===numero)!;expect(c.estado).toBe('AMBIGUA');
    const imagen=((c.contenido.visuales as Record<string,any[]>).enunciado??[]).find((v:any)=>['imagen','referencia-compartida'].includes(v.tipo)) as any;
    expect(imagen).toBeDefined();expect(imagen.id).toContain('diagrama-');
    if(numero===11){expect(imagen.datos).toBeTruthy();expect(Buffer.from(imagen.datos,'base64').subarray(0,8)).toEqual(Buffer.from([137,80,78,71,13,10,26,10]));}
    else expect(imagen.datos).toBeUndefined();
  }
});
