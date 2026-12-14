import type { ActorBanco } from './actor-banco';
import type { MaterialExtraccionRepository, ResumenExtraccionMaterial } from './extraccion-material.port';
import { ErrorBancoPreguntas } from '../dominio/errores';

export class GestionExtraccionMaterialUseCase {
  constructor(private readonly repo:MaterialExtraccionRepository){}
  async listar(actor:ActorBanco,filtros:{sedeId?:string;cicloId?:string;semana?:number;cursoId?:string;estado?:string}):Promise<ResumenExtraccionMaterial[]>{
    if(filtros.cicloId&&!/^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i.test(filtros.cicloId))throw new ErrorBancoPreguntas('validacion','El ciclo académico no es válido.');
    if(filtros.semana!==undefined&&(!Number.isInteger(filtros.semana)||filtros.semana<1||filtros.semana>60))throw new ErrorBancoPreguntas('validacion','La semana no es válida.');
    const alcance=this.ambito(actor,filtros.sedeId);
    return this.repo.listar({...filtros,...alcance});
  }
  async detalle(actor:ActorBanco,id:string){
    this.validarId(id);
    const alcance=this.ambito(actor);
    const resultado=await this.repo.detalle(id,alcance);
    if(!resultado)throw new ErrorBancoPreguntas('no-encontrado','La extracción no está disponible en tu ámbito.');
    return resultado;
  }
  async reintentar(actor:ActorBanco,id:string){
    this.validarId(id);
    const alcance=this.ambito(actor);
    if(!await this.repo.reintentar(id,alcance))throw new ErrorBancoPreguntas('conflicto','La extracción no admite reintento o el material está fuera de tu ámbito.');
    return {id,estado:'PENDIENTE'} as const;
  }
  private ambito(actor:ActorBanco,sedeSolicitada?:string):{rol:'general'|'sede';sedeId?:string}{
    if(actor.permiso==='general'){
      if(sedeSolicitada&&!/^[1-9]\d*$/.test(sedeSolicitada))throw new ErrorBancoPreguntas('validacion','La sede no es válida.');
      return {rol:'general',...(sedeSolicitada?{sedeId:sedeSolicitada}:{})};
    }
    if(actor.permiso==='sede'&&actor.sedeId&&(!sedeSolicitada||sedeSolicitada===actor.sedeId))return {rol:'sede',sedeId:actor.sedeId};
    throw new ErrorBancoPreguntas('acceso','Solo administración puede consultar extracciones dentro de su alcance.');
  }
  private validarId(id:string){if(!/^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i.test(id))throw new ErrorBancoPreguntas('validacion','El identificador del material no es válido.');}
}
