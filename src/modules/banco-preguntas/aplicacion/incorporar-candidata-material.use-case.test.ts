import { IncorporarCandidataMaterialUseCase } from './incorporar-candidata-material.use-case';
import type { IncorporarCandidataMaterialRepository } from './incorporar-candidata-material.port';
import type { ActorBanco } from './actor-banco';

const materialId='11111111-1111-4111-8111-111111111111';
const candidataId='22222222-2222-4222-8222-222222222222';
const contenido={enunciado:'Enunciado sintético',alternativas:{A:'uno',B:'dos',C:'tres',D:'cuatro',E:'cinco'},correcta:'B' as const};
const adminSede:ActorBanco={id:'10',permiso:'sede',sedeId:'2'};
function preparar(){
  const repo:jest.Mocked<IncorporarCandidataMaterialRepository>={incorporar:jest.fn(async e=>({
    candidataId:e.candidataId,materialId:e.materialId,preguntaId:e.preguntaId,numeroVersion:1 as const,pagina:2,
    contenido:{...contenido,correcta:e.claveConfirmada},duplicada:false,
  }))};
  return {repo,caso:new IncorporarCandidataMaterialUseCase(repo,()=> '33333333-3333-4333-8333-333333333333')};
}

it('CA-BP23 incorpora con clave confirmada y sede derivada del actor',async()=>{
  const {repo,caso}=preparar();
  await expect(caso.ejecutar(adminSede,materialId,candidataId,'E')).resolves.toMatchObject({contenido:{correcta:'E'},duplicada:false});
  expect(repo.incorporar).toHaveBeenCalledWith({materialId,candidataId,sedeId:'2',administradorId:'10',claveConfirmada:'E',preguntaId:'33333333-3333-4333-8333-333333333333'});
});

it.each<ActorBanco>([
  {id:'1',permiso:'general'}, {id:'20',permiso:'docente',sedeId:'2'}, {id:'30',permiso:'ninguno',sedeId:'2'},
])('CA-BP23 deniega la promoción al rol $permiso',async actor=>{
  const {repo,caso}=preparar();await expect(caso.ejecutar(actor,materialId,candidataId,'A')).rejects.toMatchObject({tipo:'acceso'});
  expect(repo.incorporar).not.toHaveBeenCalled();
});

it.each([['id material inválido','bad',candidataId,'A'],['id candidata inválido',materialId,'bad','A'],['clave no confirmada',materialId,candidataId,'']])(
  'CA-BP23 rechaza %s antes de persistir',async(_caso,m,c,k)=>{
    const {repo,caso}=preparar();await expect(caso.ejecutar(adminSede,m,c,k)).rejects.toBeDefined();
    expect(repo.incorporar).not.toHaveBeenCalled();
  });
