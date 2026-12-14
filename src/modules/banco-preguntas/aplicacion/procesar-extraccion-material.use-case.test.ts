import { analizarTextoMaterial, ProcesarExtraccionMaterialUseCase } from './procesar-extraccion-material.use-case';
import { marcadorExtraccion } from '../infraestructura/marcador-extraccion';

const generar=(()=>{let n=0;return()=>`candidata-${++n}`})();
const preguntas=`1. ¿Cuál es una función cuadrática?\nA) x + 1\nB) x²\nC) 2x\nD) 0\nE) x/2\n2. Calcula x.\nA) 1\nB) 2\nC) 3\nD) 4\nE) 5\n\nCLAVE DE RESPUESTAS\n1. B\n2. D`;

test('CA-BP18 conserva preguntas, alternativas y solo una clave explícita; no inventa contenido',()=>{
  const r=analizarTextoMaterial(preguntas,generar);
  expect(r.candidatas).toHaveLength(2);
  expect(r.candidatas[0]).toMatchObject({numero:1,estado:'COMPLETA',claveDetectada:'B',claveExplicita:true,
    contenido:{enunciado:'¿Cuál es una función cuadrática?',alternativas:{A:'x + 1',B:'x²',C:'2x',D:'0',E:'x/2'}}});
});

test('CA-BP18 marca alternativas ausentes y claves no detectadas como observaciones',()=>{
  const r=analizarTextoMaterial('1. ¿Qué valor?\nA) Uno\nB) Dos',generar);
  expect(r.candidatas[0]).toMatchObject({estado:'INCOMPLETA',claveDetectada:null,claveExplicita:false});
  expect(r.candidatas[0].observaciones).toContain('Faltan alternativas C, D, E.');
});

test('CA-BP18 conserva una respuesta marcada en el documento sin inferirla',()=>{
  const r=analizarTextoMaterial('1. ¿Cuál es correcta?\nA) Uno\nB) Dos [CORRECTA]\nC) Tres\nD) Cuatro\nE) Cinco',generar);
  expect(r.candidatas[0]).toMatchObject({estado:'COMPLETA',claveDetectada:'B',claveExplicita:true,
    contenido:{alternativas:{B:'Dos'}}});
});

test('CA-BP22 excluye rótulos vectoriales de una alternativa y conserva referencias compartidas sin promoverlas automáticamente',()=>{
  const texto=[marcadorExtraccion({tipo:'pagina',numero:4}),
    '10. ¿Cuántos elementos?', 'A) 1','B) 2','C) 3','D) 4','E) 6',
    '6 8 5 6 A B',
    '11. ¿Qué muestra el diagrama?', 'A) uno','B) dos','C) tres','D) cuatro','E) cinco',
    '12. ¿Cuál es la unión?', 'A) seis','B) siete','C) ocho','D) nueve','E) diez',
    'CLAVE DE RESPUESTAS','10. E','11. A','12. B'].join('\n');
  const r=analizarTextoMaterial(texto,generar);
  expect(r.candidatas).toHaveLength(3);
  expect(r.candidatas[0]).toMatchObject({numero:10,estado:'COMPLETA',claveDetectada:'E',contenido:{alternativas:{E:'6'}}});
  for(const n of [11,12])expect(r.candidatas.find(c=>c.numero===n)).toMatchObject({estado:'AMBIGUA',
    contenido:{visuales:{enunciado:[expect.objectContaining({tipo:'pagina-original',pagina:4,compartida:true})]}}});
  expect(r.observaciones.join(' ')).toContain('se excluyeron de las alternativas');
});

test('CA-BP22 conserva como referencia compartida una página visual con tablas o imágenes y la marca pendiente de revisión',()=>{
  const texto=[marcadorExtraccion({tipo:'pagina',numero:2}),marcadorExtraccion({tipo:'visual-pagina',numero:2,vincularPagina:true,imagenes:1,tablasDetectadas:1}),
    '1. ¿Pregunta con figura?', 'A) a','B) b','C) c','D) d','E) e','Clave: A'].join('\n');
  const c=analizarTextoMaterial(texto,generar).candidatas[0];
  expect(c).toMatchObject({estado:'AMBIGUA',claveExplicita:true,contenido:{visuales:{enunciado:[{tipo:'pagina-original',pagina:2,compartida:true,imagenes:1}]}}});
  expect(c.observaciones.join(' ')).toContain('confirma su asociación');
});

test('CA-BP22 conserva una imagen ubicada en una alternativa y fórmulas/tablas como contenido revisable',()=>{
  const texto=['1. Evalúa x²/2 y la tabla.', 'A) opción con figura',marcadorExtraccion({tipo:'imagen',mime:'image/png',datos:'c2ludMOpdGljbw==',textoAlternativo:'Figura en alternativa A'}),
    'B) x²/2','C) 1/2','D) 2³','E) cinco',marcadorExtraccion({tipo:'tabla',filas:[['x','y'],['1','2']]})].join('\n');
  const c=analizarTextoMaterial(texto,generar).candidatas[0];
  expect(c.contenido.alternativas).toMatchObject({A:'opción con figura',B:'x²/2',C:'1/2',D:'2³'});
  expect(c.contenido.visuales).toHaveProperty('A', [expect.objectContaining({tipo:'imagen',textoAlternativo:'Figura en alternativa A'})]);
  expect(c.contenido.visuales).toHaveProperty('E', [expect.objectContaining({tipo:'tabla',filas:[['x','y'],['1','2']]})]);
});

test('CA-BP22 mantiene 100 preguntas sintéticas sin perder alternativas ni inventar claves',()=>{
  const texto=Array.from({length:100},(_,i)=>`${i+1}. Pregunta sintética ${i+1}?\nA) A${i+1}\nB) B${i+1}\nC) C${i+1}\nD) D${i+1}\nE) E${i+1}`).join('\n');
  const r=analizarTextoMaterial(texto,generar);
  expect(r.candidatas).toHaveLength(100);
  expect(r.candidatas[99]).toMatchObject({numero:100,estado:'SIN_CLAVE',contenido:{alternativas:{E:'E100'}},claveDetectada:null,claveExplicita:false});
});

test('CA-BP22 elimina encabezados repetidos de página sin anexarlos al enunciado o a una alternativa',()=>{
  const texto=[marcadorExtraccion({tipo:'pagina',numero:1}),'Encabezado académico 1','Tema común','Instrucciones generales repetidas',
    '1. Pregunta de la primera página?','A) uno','B) dos','C) tres','D) cuatro',
    marcadorExtraccion({tipo:'pagina',numero:2}),'Encabezado académico 2','Tema común','Instrucciones generales repetidas','E) cinco',
    '2. Pregunta de la segunda página?','A) seis','B) siete','C) ocho','D) nueve','E) diez'].join('\n');
  const r=analizarTextoMaterial(texto,generar);
  expect(r.candidatas).toHaveLength(2);
  expect((r.candidatas[0].contenido.alternativas as Record<string,string>).E).toBe('cinco');
  expect(r.candidatas[1].contenido.enunciado).toBe('Pregunta de la segunda página?');
  expect(JSON.stringify(r.candidatas)).not.toContain('Instrucciones generales');
});

test('CA-BP22 muestra el mismo diagrama recortado en preguntas referenciadas y en una referencia explícita a la página anterior',()=>{
  const recurso={tipo:'imagen',id:'sha256-sintetico',mime:'image/png',datos:'c2ludGV0aWNv',pagina:3,compartida:true,textoAlternativo:'Diagrama original'};
  const texto=[marcadorExtraccion({tipo:'pagina',numero:3}),
    '10. ¿Cuántos elementos quedan fuera?', 'A) 1','B) 2','C) 3','D) 4','E) 6',
    marcadorExtraccion({...recurso,tipo:'visual-compartido',preguntas:[11,12]}),
    '11. Observe el diagrama. ¿Cuántos hay en ambos?', 'A) 8','B) 6','C) 5','D) 19','E) 11',
    '12. Según el diagrama, ¿cuántos pertenecen solo a A?', 'A) 5','B) 8','C) 6','D) 13','E) 19',
    marcadorExtraccion({tipo:'pagina',numero:4}),
    '13. Según el diagrama anterior, ¿cuál es la unión?', 'A) 13','B) 11','C) 14','D) 19','E) 6'].join('\n');
  const r=analizarTextoMaterial(texto,generar);
  for(const n of [11,12,13]){const c=r.candidatas.find(x=>x.numero===n)!;expect(c.estado).toBe('AMBIGUA');
    expect((c.contenido.visuales as Record<string,unknown[]>).enunciado).toContainEqual(expect.objectContaining({id:'diagrama-sha256-sintetico',pagina:3}));}
  expect(((r.candidatas.find(x=>x.numero===11)?.contenido.visuales as any).enunciado[0]).tipo).toBe('imagen');
  for(const n of [12,13]){const visual=(r.candidatas.find(x=>x.numero===n)?.contenido.visuales as any).enunciado[0];expect(visual.tipo).toBe('referencia-compartida');expect(visual.datos).toBeUndefined();}
  expect(((r.candidatas.find(x=>x.numero===10)?.contenido.alternativas) as Record<string,string>).E).toBe('6');
});

test('CA-BP18 no transforma teoría sin estructura de preguntas y alternativas',()=>{
  expect(analizarTextoMaterial('1. La función lineal se representa con y = mx + b.\n2. El dominio describe los valores de entrada.',generar))
    .toMatchObject({candidatas:[],observaciones:[expect.stringContaining('No se detectó')]});
});

test('CA-BP18 marca numeración duplicada como ambigua y conserva visuales ligados a la pregunta',()=>{
  const r=analizarTextoMaterial(`1. ¿Pregunta?\n${marcadorExtraccion({tipo:'imagen',mime:'image/png',datos:'c2ludMOpdGljbw==',textoAlternativo:'Figura sintética'})}\nA) a\nB) b\nC) c\nD) d\nE) e\n1. ¿Pregunta duplicada?\nA) a\nB) b\nC) c\nD) d\nE) e`,generar);
  expect(r.candidatas).toHaveLength(2);expect(r.candidatas[0].estado).toBe('AMBIGUA');
  expect(r.candidatas[0].contenido.visuales).toHaveProperty('enunciado');
});

test('CA-BP18 procesa idempotentemente solo una versión vigente y persiste candidatas sin activar IA',async()=>{
  const token='11111111-1111-4111-8111-111111111111';
  const repo={reclamar:jest.fn().mockResolvedValueOnce({id:'m1',sedeId:'2',cicloId:'c1',semana:1,cursoId:'algebra',temaId:'t1',docenteId:'10',tipoAsignacion:'TITULAR_TEORIA',mime:'application/pdf',archivoRuta:'materiales-academicos/2/m1',estado:'PUBLICADO',tokenExtraccion:token}).mockResolvedValueOnce(null),
    guardar:jest.fn(async()=>undefined),fallar:jest.fn(async()=>undefined),reprogramar:jest.fn(async()=>undefined)};
  const archivos={obtener:jest.fn(async()=>Buffer.from('sintetico'))};
  const extractor={extraer:jest.fn(async()=>preguntas)};
  const caso=new ProcesarExtraccionMaterialUseCase(repo as never,archivos as never,{'application/pdf':extractor},
    {reconocer:jest.fn(async()=> '')} as never,generar);
  await caso.ejecutar('m1');await caso.ejecutar('m1');
  expect(repo.reclamar).toHaveBeenCalledTimes(2);expect(repo.guardar).toHaveBeenCalledTimes(1);
  expect(repo.guardar).toHaveBeenCalledWith('m1',token,expect.arrayContaining([expect.objectContaining({estado:'COMPLETA'})]),'PROCESADO',null,'pdf-spatial-2');
  expect(archivos.obtener).toHaveBeenCalledTimes(1);
});
