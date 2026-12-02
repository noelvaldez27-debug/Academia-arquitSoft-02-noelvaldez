import { AlmacenArchivos } from '../../../compartido/aplicacion/almacen-archivos';
import { ErrorBancoPreguntas } from '../dominio/errores';
import { EntregaPreguntasRepository, PropuestaEntregaPregunta } from '../dominio/entrega-preguntas-repository';
import { ExtractorDeTextoPort } from './extractor-de-texto.port';

export function proponerPreguntasDesdeTextoLocal(texto: string, generarId: () => string): PropuestaEntregaPregunta[] {
  const resultado: PropuestaEntregaPregunta[] = [];
  let borrador: { enunciado: string[]; alternativas: Partial<Record<'A' | 'B' | 'C' | 'D' | 'E', string>>;
    alternativaActual?: 'A' | 'B' | 'C' | 'D' | 'E';
    visuales: import('../../../compartido/dominio/elementos-visuales').VisualesPregunta;
    avisosExtraccion: string[] } | null = null;
  const avisosPrevios: string[] = [];

  const guardar = () => {
    if (!borrador) return;
    const alternativas = Object.fromEntries(Object.entries(borrador.alternativas)
      .map(([clave, valor]) => [clave, valor?.trim()])) as Record<string, string | undefined>;
    resultado.push({
      id: generarId(), estado: 'PENDIENTE_VALIDACION', contenido: {
        enunciado: borrador.enunciado.join('\n').trim(), alternativas, correcta: null,
        ...(Object.keys(borrador.visuales).length ? { visuales: borrador.visuales } : {}),
        ...(borrador.avisosExtraccion.length ? { avisosExtraccion: borrador.avisosExtraccion } : {}),
      },
    });
  };

  for (const original of texto.replace(/\r\n?/g, '\n').split('\n')) {
    const linea = original.trim();
    const pregunta = /^(?:pregunta\s*)?(\d{1,3})\s*[.)-:]\s*(.*)$/i.exec(linea);
    if (pregunta) {
      guardar();
      borrador = { enunciado: pregunta[2] ? [pregunta[2]] : [], alternativas: {}, visuales: {},
        avisosExtraccion: avisosPrevios.splice(0) };
      continue;
    }
    const marcador = /^\[\[EVALUA-REVISION:([A-Za-z0-9+/=]+)\]\]$/.exec(linea);
    if (borrador && marcador) {
      try {
        const visual = JSON.parse(Buffer.from(marcador[1], 'base64').toString('utf8'));
        if (visual.tipo === 'aviso' && typeof visual.texto === 'string') {
          (borrador?.avisosExtraccion ?? avisosPrevios).push(visual.texto);
        } else if (visual.tipo === 'imagen' && ['image/png', 'image/jpeg'].includes(visual.mime) &&
            typeof visual.datos === 'string' && typeof visual.textoAlternativo === 'string') {
          const elemento = { tipo: 'imagen' as const, mime: visual.mime, datos: visual.datos,
            textoAlternativo: visual.textoAlternativo };
          if (visual.seccion !== 'enunciado' && borrador.alternativaActual) {
            const clave = borrador.alternativaActual;
            borrador.visuales.alternativas ??= {};
            borrador.visuales.alternativas[clave] = [...(borrador.visuales.alternativas[clave] ?? []), elemento];
          } else borrador.visuales.enunciado = [...(borrador.visuales.enunciado ?? []), elemento];
        } else if (visual.tipo === 'tabla' && Array.isArray(visual.filas)) {
          const elemento = { tipo: 'tabla' as const, filas: visual.filas };
          if (visual.seccion !== 'enunciado' && borrador.alternativaActual) {
            const clave = borrador.alternativaActual;
            borrador.visuales.alternativas ??= {};
            borrador.visuales.alternativas[clave] = [...(borrador.visuales.alternativas[clave] ?? []), elemento];
          } else borrador.visuales.enunciado = [...(borrador.visuales.enunciado ?? []), elemento];
        }
      } catch { /* Marcadores malformados no se convierten en contenido publicable. */ }
      continue;
    }
    if (!borrador || !linea || /^(?:clave|respuesta\s+correcta)\s*[:=-]/i.test(linea)) continue;
    const opcion = /^([A-E])\s*[).:-]\s*(.*)$/i.exec(linea);
    if (opcion) {
      const clave = opcion[1].toUpperCase() as 'A' | 'B' | 'C' | 'D' | 'E';
      borrador.alternativas[clave] = opcion[2].trim();
      borrador.alternativaActual = clave;
    } else if (borrador.alternativaActual) {
      const clave = borrador.alternativaActual;
      borrador.alternativas[clave] = [borrador.alternativas[clave], linea].filter(Boolean).join('\n');
    } else {
      borrador.enunciado.push(linea);
    }
  }
  guardar();
  return resultado;
}

export class ProcesarEntregaPreguntasUseCase {
  constructor(
    private readonly entregas: Pick<EntregaPreguntasRepository,
      'buscar' | 'reclamarParaProceso' | 'guardarPropuestas' | 'marcarError'>,
    private readonly archivos: Pick<AlmacenArchivos, 'obtener'>,
    private readonly extractores: Record<string, ExtractorDeTextoPort>,
    private readonly generarId: () => string,
  ) {}

  async ejecutar(id: string): Promise<void> {
    const entrega = await this.entregas.reclamarParaProceso(id);
    if (!entrega) return;
    const extractor = this.extractores[entrega.mime];
    if (!extractor) throw new ErrorBancoPreguntas('validacion', 'Formato documental no disponible.');
    const original = await this.archivos.obtener(entrega.archivo);
    const textoPreguntas = extractor.extraerParaPreguntas
      ? await extractor.extraerParaPreguntas(original) : await extractor.extraer(original);
    const textoPersistido = textoPreguntas.replace(/^\[\[EVALUA-REVISION:[A-Za-z0-9+/=]+\]\]$/gm, '').trim();
    const propuestas = proponerPreguntasDesdeTextoLocal(textoPreguntas, this.generarId);
    await this.entregas.guardarPropuestas(entrega.id, propuestas, textoPersistido);
  }

  async registrarFallo(id: string): Promise<void> {
    await this.entregas.marcarError(id, 'No se pudo procesar el documento; revisa el original o vuelve a enviarlo.');
  }
}
