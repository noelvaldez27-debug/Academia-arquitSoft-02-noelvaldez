import type { HuellaContenidoPort } from './subir-entrega-preguntas.use-case';
import type { AlmacenArchivos } from '../../../compartido/aplicacion/almacen-archivos';
import { ErrorBancoPreguntas } from '../dominio/errores';
import { EntregaAdministrativaPdf, type EntregaAdministrativaPdfRepository } from '../dominio/entrega-administrativa-pdf';
import type { ActorBanco } from './actor-banco';

export class SubirEntregaAdministrativaPdfUseCase {
  constructor(private readonly repo: EntregaAdministrativaPdfRepository, private readonly almacen: AlmacenArchivos,
    private readonly maxBytes: number, private readonly huella: HuellaContenidoPort, private readonly id: () => string) {}
  async ejecutar(actor: ActorBanco, input: { simulacroId:string; sedeSolicitada?:string; nombre:string; archivo:Buffer; clave:string }) {
    if (actor.permiso !== 'general' && actor.permiso !== 'sede') throw new ErrorBancoPreguntas('acceso','Solo administradores pueden registrar documentos de simulacro.');
    const sedeId=actor.permiso==='general'?input.sedeSolicitada:actor.sedeId;
    if(!sedeId || !/^[1-9]\d*$/.test(sedeId)) throw new ErrorBancoPreguntas('validacion','Selecciona una sede válida.');
    if(actor.permiso==='sede' && input.sedeSolicitada && input.sedeSolicitada!==actor.sedeId) throw new ErrorBancoPreguntas('acceso','No puedes registrar documentos para otra sede.');
    if(!/^.+\.pdf$/i.test(input.nombre) || !Buffer.isBuffer(input.archivo) || !input.archivo.length || input.archivo.length>this.maxBytes || input.archivo.subarray(0,5).toString()!=='%PDF-')
      throw new ErrorBancoPreguntas('validacion','Adjunta un PDF válido dentro del límite permitido.');
    if(!/^[A-Za-z0-9._:-]{8,100}$/.test(input.clave)) throw new ErrorBancoPreguntas('validacion','La clave de idempotencia no es válida.');
    const id=this.id(); const ruta=`entregas-administrativas/${sedeId}/${id}.pdf`;
    await this.almacen.guardar(ruta,input.archivo);
    try {
      const resultado = await this.repo.registrar(new EntregaAdministrativaPdf({id,sedeId,simulacroId:input.simulacroId,
        administradorId:actor.id,archivo:ruta,sha256:this.huella.sha256(input.archivo),claveIdempotencia:input.clave}));
      // La repetición crea una ruta temporal distinta; conservar solo el original ya persistido.
      if (resultado.duplicada && resultado.entrega.datos.archivo !== ruta) await this.almacen.eliminar?.(ruta);
      return resultado;
    } catch(e) { try { await this.almacen.eliminar?.(ruta); } catch {} throw e; }
  }
}
