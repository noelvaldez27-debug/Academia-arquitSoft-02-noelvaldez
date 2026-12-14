import type { ContenidoPregunta } from '../dominio/pregunta';

export interface PreguntaImportadaRevisada {
  propuestaId: string;
  orden: number;
  categoriaId: string;
  contenido: ContenidoPregunta & { avisosExtraccion?: string[] };
  revisionExplicita: boolean;
  advertenciasResueltas: boolean;
}

export interface ConfirmarImportacionExamenRepository {
  confirmar(input: {
    importacionId: string; simulacroId: string; sedeId: string; actorId: string;
    huella: string; preguntas: PreguntaImportadaRevisada[];
  }): Promise<{ total: 100; duplicada: boolean }>;
}

export interface ImportacionExamenPort extends ConfirmarImportacionExamenRepository {
  registrar(input: { entregaId:string; simulacroId:string; sedeId:string; administradorId:string; sha256:string; versionExtractor:string }): Promise<{id:string;duplicada:boolean}>;
  consultar(id:string,sedeIds:string[]|null): Promise<any>;
  guardarRevision(input:{importacionId:string;sedeId:string;actorId:string;preguntas:Array<{
    propuestaId:string;categoriaId:string;orden:number;claveConfirmada?:string|null;contenido:Record<string,unknown>;revisionExplicita:boolean;advertenciasResueltas:boolean;
  }>}): Promise<{guardadas:number}>;
  descartarPropuestas(input:{importacionId:string;sedeId:string;actorId:string;propuestaIds:string[]}):Promise<{descartadas:number}>;
  cancelar(input:{importacionId:string;sedeId:string;actorId:string}):Promise<{cancelada:true}>;
  reprocesar(input:{importacionId:string;sedeId:string;actorId:string;versionExtractor:string}):Promise<{generacion:number;estado:'RECIBIDA'}>;
}
