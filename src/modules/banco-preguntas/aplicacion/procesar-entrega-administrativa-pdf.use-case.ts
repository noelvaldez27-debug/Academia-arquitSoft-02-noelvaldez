import type { HuellaContenidoPort } from './subir-entrega-preguntas.use-case';
import type { AlmacenArchivos } from '../../../compartido/aplicacion/almacen-archivos';
import type { EntregaAdministrativaPdfRepository } from '../dominio/entrega-administrativa-pdf';
import { proponerPreguntasDesdeTextoLocal } from './procesar-entrega-preguntas.use-case';

export interface ExtractorPdfAdministrativo { extraer(contenido: Buffer): Promise<string> }

/** Recupera y verifica el original. La extracción se implementa en una etapa posterior. */
export class ProcesarEntregaAdministrativaPdfUseCase {
  constructor(private readonly repo: EntregaAdministrativaPdfRepository, private readonly almacen: Pick<AlmacenArchivos, 'obtener'>,
    private readonly extractor: ExtractorPdfAdministrativo | undefined, private readonly huella: HuellaContenidoPort,
    private readonly generarId: () => string) {}

  async ejecutar(id: string): Promise<void> {
    const documento = await this.repo.iniciarProceso(id);
    if (!documento) return; // Desconocido o ya terminal: ACK idempotente, sin reprocesar.
    if (documento.archivo !== `entregas-administrativas/${documento.sedeId}/${id}.pdf`) {
      throw new Error('La referencia del documento no corresponde a su sede.');
    }
    const contenido = await this.almacen.obtener(documento.archivo);
    const sha256 = this.huella.sha256(contenido);
    if (sha256 !== documento.sha256) throw new Error('La integridad del documento no coincide.');
    if (!this.extractor) throw new Error('El extractor PDF administrativo no está configurado.');
    const texto = await this.extractor.extraer(contenido);
    const propuestas = proponerPreguntasDesdeTextoLocal(texto, this.generarId);
    if (propuestas.length > 500) throw new Error('El documento supera el límite de 500 preguntas por entrega.');
    await this.repo.guardarPropuestasExtraccion(id, propuestas.map((propuesta, indice) => ({
      id: propuesta.id, numero: indice + 1,
      paginaInicio: typeof propuesta.contenido.paginaInicio === 'number' ? propuesta.contenido.paginaInicio : undefined,
      contenido: propuesta.contenido,
    })));
  }

  async registrarFallo(id: string): Promise<void> {
    await this.repo.registrarFalloProcesamiento(id);
  }
}
