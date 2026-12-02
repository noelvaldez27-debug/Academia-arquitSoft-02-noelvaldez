import { AlmacenArchivos } from '../../../compartido/aplicacion/almacen-archivos';
import { ErrorBancoPreguntas } from '../dominio/errores';
import { EntregaPregunta, EntregaPreguntasRepository, MimeEntregaPregunta } from '../dominio/entrega-preguntas-repository';
import { ActorBanco } from './actor-banco';

export interface ConsultaDocenteBancoPort {
  consultarAlcanceDocente(id: string): Promise<{ activo: boolean; cursoPrincipalId: string | null } | null>;
  listarSedesActivasDocente(id: string): Promise<{ id: string; nombre: string; tipoAsignacion: string }[]>;
}

export interface HuellaContenidoPort {
  sha256(contenido: Uint8Array): string;
}

interface SolicitudEntrega {
  sedeId: string;
  cursoId: string;
  simulacroId: string;
  claveIdempotencia: string;
  nombreArchivo: string;
  contenido: Buffer;
}

function identificarFormato(nombre: string, contenido: Buffer): { mime: MimeEntregaPregunta; extension: 'docx' | 'pdf' } | null {
  const extension = /\.([a-z0-9]+)$/i.exec(nombre)?.[1]?.toLowerCase();
  if (extension === 'pdf' && contenido.subarray(0, 5).toString() === '%PDF-') {
    return { mime: 'application/pdf', extension };
  }
  if (extension === 'docx' && contenido.subarray(0, 4).equals(Buffer.from('504b0304', 'hex')) &&
      contenido.includes('[Content_Types].xml') && contenido.includes('word/document.xml')) {
    return { mime: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', extension };
  }
  return null;
}

export class SubirEntregaPreguntasUseCase {
  constructor(
    private readonly usuarios: ConsultaDocenteBancoPort,
    private readonly entregas: Pick<EntregaPreguntasRepository, 'permiteEntrega' | 'buscarPorClave' | 'registrar'>,
    private readonly archivos: AlmacenArchivos,
    private readonly huella: HuellaContenidoPort,
    private readonly generarId: () => string,
    private readonly maxBytes: number,
  ) {}

  async ejecutar(actor: ActorBanco, solicitud: SolicitudEntrega) {
    if (actor.permiso !== 'docente') throw new ErrorBancoPreguntas('acceso', 'Solo el docente titular puede entregar preguntas.');
    const sedeId = typeof solicitud?.sedeId === 'string' ? solicitud.sedeId.trim() : '';
    const cursoId = typeof solicitud?.cursoId === 'string' ? solicitud.cursoId.trim() : '';
    const simulacroId = typeof solicitud?.simulacroId === 'string' ? solicitud.simulacroId.trim() : '';
    const claveIdempotencia = typeof solicitud?.claveIdempotencia === 'string' ? solicitud.claveIdempotencia.trim() : '';
    if (!/^\d+$/.test(sedeId) || !cursoId || !simulacroId || !/^[A-Za-z0-9._:-]{8,100}$/.test(claveIdempotencia)) {
      throw new ErrorBancoPreguntas('validacion', 'Indica sede, curso, simulacro y una clave de solicitud válida.');
    }
    if (!Buffer.isBuffer(solicitud.contenido) || !solicitud.contenido.length || solicitud.contenido.length > this.maxBytes) {
      throw new ErrorBancoPreguntas('validacion', 'El documento está vacío o supera el tamaño máximo permitido.');
    }
    const formato = identificarFormato(solicitud.nombreArchivo, solicitud.contenido);
    if (!formato) throw new ErrorBancoPreguntas('validacion', 'Adjunta un documento DOCX o PDF válido.');

    const alcance = await this.usuarios.consultarAlcanceDocente(actor.id);
    const asignaciones = await this.usuarios.listarSedesActivasDocente(actor.id);
    const asignacion = asignaciones.find(vinculo => vinculo.id === sedeId);
    if (!alcance?.activo || alcance.cursoPrincipalId !== cursoId || !asignacion ||
        asignacion.tipoAsignacion !== 'TITULAR_TEORIA') {
      throw new ErrorBancoPreguntas('acceso', 'El docente no tiene una asignación titular vigente para ese curso y sede.');
    }
    const huellaSha256 = this.huella.sha256(solicitud.contenido);
    const existente = await this.entregas.buscarPorClave(sedeId, claveIdempotencia);
    if (existente) {
      return { id: comprobarReintento(existente, actor.id, cursoId, simulacroId, formato.mime, huellaSha256),
        estado: existente.estado, duplicada: true };
    }
    if (!await this.entregas.permiteEntrega(sedeId, cursoId, simulacroId)) {
      throw new ErrorBancoPreguntas('no-encontrado', 'No hay una entrega disponible para ese curso y sede.');
    }

    const id = this.generarId();
    const archivo = `entregas-preguntas/${sedeId}/${id}.${formato.extension}`;
    await this.archivos.guardar(archivo, solicitud.contenido);
    const entrega: EntregaPregunta = {
      id, sedeId, cursoId, simulacroId, docenteId: actor.id, archivo, mime: formato.mime,
      claveIdempotencia, huellaSha256, estado: 'RECIBIDA', motivoError: null,
    };
    try {
      const resultado = await this.entregas.registrar(entrega);
      if (resultado.duplicada && resultado.entrega.archivo !== archivo) await this.eliminarSilenciosamente(archivo);
      return { id: resultado.entrega.id, estado: resultado.entrega.estado, duplicada: resultado.duplicada };
    } catch (error) {
      await this.eliminarSilenciosamente(archivo);
      throw error;
    }
  }

  private async eliminarSilenciosamente(archivo: string) {
    try { await this.archivos.eliminar?.(archivo); } catch { /* Se preserva el error de negocio original. */ }
  }
}

function comprobarReintento(
  existente: EntregaPregunta, docenteId: string, cursoId: string, simulacroId: string,
  mime: MimeEntregaPregunta, huellaSha256: string,
): string {
  if (existente.docenteId !== docenteId || existente.cursoId !== cursoId || existente.simulacroId !== simulacroId ||
      existente.mime !== mime || existente.huellaSha256 !== huellaSha256) {
    throw new ErrorBancoPreguntas('conflicto', 'La clave de solicitud ya se utilizó con otra entrega.');
  }
  return existente.id;
}
