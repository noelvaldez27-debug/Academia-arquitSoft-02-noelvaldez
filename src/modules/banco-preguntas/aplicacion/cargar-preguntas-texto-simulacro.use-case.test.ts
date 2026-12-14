import { CargarPreguntasTextoSimulacroUseCase } from './cargar-preguntas-texto-simulacro.use-case';
import { DISTRIBUCION_SIMULACRO_INTEGRAL } from '../dominio/distribucion-simulacro-integral';
import type { PreguntaTextoSimulacro } from './carga-texto-simulacro.port';

function lote(): PreguntaTextoSimulacro[] {
  const claves = ['A','B','C','D','E'];
  return Array.from({length:100},(_,i)=>{
    const categoria = DISTRIBUCION_SIMULACRO_INTEGRAL.find(c=>i+1>=c.desde&&i+1<=c.hasta)!;
    const key = claves[i%5] as 'A'|'B'|'C'|'D'|'E';
    const alternativas = {A:`Alternativa A pregunta ${i+1}`,B:`Alternativa B pregunta ${i+1}`,C:`Alternativa C pregunta ${i+1}`,D:`Alternativa D pregunta ${i+1}`,E:`Alternativa E pregunta ${i+1}`};
    return {orden:i+1,categoriaId:categoria.codigo,revisionExplicita:true as const,
      contenido:{enunciado:`Enunciado único de práctica ${i+1}`,alternativas,correcta:key},
      ...(categoria.codigo==='actualidad'?{actualidad:{fuenteUrl:'https://example.org/fuente',publicadaEn:new Date('2026-01-01T00:00:00Z'),sustento:'Referencia sintética del caso de prueba.'}}:{})};
  });
}
const actor={id:'12',permiso:'sede' as const,sedeId:'3'};

test('CA-BP texto: acepta 100 preguntas revisadas en orden RF50 y entrega al repositorio',async()=>{
  const cargar=jest.fn().mockResolvedValue({total:100,duracionMinutos:1440,preguntaIds:Array.from({length:100},(_,i)=>String(i)),duplicada:false});
  const resultado=await new CargarPreguntasTextoSimulacroUseCase({cargar}).ejecutar(actor,'sim',lote());
  expect(resultado.total).toBe(100); expect(cargar).toHaveBeenCalledTimes(1);
  expect(cargar.mock.calls[0][0]).toMatchObject({simulacroId:'sim',sedeId:'3',actorId:'12'});
});

test('rechaza roles distintos a AS y no invoca persistencia',async()=>{
  const cargar=jest.fn(); const caso=new CargarPreguntasTextoSimulacroUseCase({cargar});
  await expect(caso.ejecutar({...actor,permiso:'general'},'sim',lote())).rejects.toThrow('Solo el administrador de sede');
  await expect(caso.ejecutar({...actor,permiso:'docente'},'sim',lote())).rejects.toThrow('Solo el administrador de sede');
  expect(cargar).not.toHaveBeenCalled();
});

test.each([
  ['cantidad', (items: any[])=>items.pop()],
  ['categoria fuera de RF50', (items: any[])=>{items[0].categoriaId='lenguaje';}],
  ['revisión no confirmada', (items: any[])=>{items[0].revisionExplicita=false;}],
  ['alternativas repetidas', (items: any[])=>{items[0].contenido.alternativas.B=items[0].contenido.alternativas.A;}],
  ['pregunta duplicada', (items: any[])=>{items[1].contenido.enunciado=items[0].contenido.enunciado;}],
  ['racha de claves', (items: any[])=>{for(let i=0;i<4;i++)items[i].contenido.correcta='A';}],
  ['fuente Actualidad inválida', (items: any[])=>{items[95].actualidad.fuenteUrl='http://invalid.test';}],
])('rechaza %s antes de persistir',async(_nombre,alterar)=>{
  const cargar=jest.fn(); const items=lote(); (alterar as any)(items);
  await expect(new CargarPreguntasTextoSimulacroUseCase({cargar}).ejecutar(actor,'sim',items)).rejects.toBeTruthy();
  expect(cargar).not.toHaveBeenCalled();
});
